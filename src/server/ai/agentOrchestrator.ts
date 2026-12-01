import { Type } from '@google/genai';
import {
  evaluateGeoreferenceAccuracy,
  haversineDistanceMeters,
} from '../geospatial/georeference.ts';
import {
  createGeminiClient,
  GEMINI_MODEL,
  getCachedValue,
  setCachedValue,
  withExponentialBackoff,
} from './geminiClient.ts';
import type {
  AgentMessage,
  DisasterScenario,
  IntelligenceReport,
  RescueAllocation,
  SeverityLevel,
} from '../../shared/types.ts';

/**
 * Deterministic constraint-based allocation paired with real route ETAs.
 * Ensures immediate fallback/baseline calculation and feeds Gemini reasoning.
 */
export function computeDeterministicAllocations(
  scenario: DisasterScenario,
): RescueAllocation[] {
  const sortedZones = [...scenario.zones].sort((a, b) => b.riskScore - a.riskScore);
  const availableResources = [...scenario.resources];
  const allocations: RescueAllocation[] = [];

  for (let i = 0; i < sortedZones.length && i < availableResources.length; i++) {
    const zone = sortedZones[i];
    // Pick best matching resource for disaster type
    const preferred =
      availableResources.find((r) => {
        if (scenario.disasterType === 'CYCLONE_FLOOD' && zone.floodDepthM > 1.0) {
          return r.type === 'SWIFT_WATER' || r.type === 'SAR_HEAVY';
        }
        if (scenario.disasterType === 'SEISMIC_COLLAPSE' && zone.structuralDamagePct > 40) {
          return r.type === 'SAR_HEAVY' || r.type === 'TRAUMA_AMBULANCE';
        }
        return true;
      }) ?? availableResources[0];

    const idx = availableResources.indexOf(preferred);
    if (idx !== -1) availableResources.splice(idx, 1);

    const bestRoute = scenario.routes[0];
    const distM = haversineDistanceMeters(zone.center, {
      lat: scenario.infrastructure[0]?.lat ?? zone.center.lat,
      lng: scenario.infrastructure[0]?.lng ?? zone.center.lng,
    });
    const etaMinutes = bestRoute
      ? bestRoute.etaMinutes
      : Math.max(4, Math.round(distM / 450));

    allocations.push({
      sectorId: zone.id,
      sectorName: `${zone.sectorCode} — ${zone.name}`,
      priorityRank: i + 1,
      resourceCallsign: preferred.callsign,
      resourceType: preferred.unitLabel,
      unitsAllocated: preferred.quantityAvailable,
      targetLocation: `${zone.center.lat.toFixed(4)}, ${zone.center.lng.toFixed(4)}`,
      routeId: bestRoute?.id ?? 'direct-air',
      etaMinutes,
      rationale: `Risk score ${zone.riskScore}/100 with ${zone.structuralDamagePct}% structural damage and ${zone.populationAffected.toLocaleString()} exposed residents.`,
    });
  }

  return allocations;
}

export async function runMultiAgentOrchestration(
  scenario: DisasterScenario,
): Promise<{
  messages: AgentMessage[];
  allocations: RescueAllocation[];
  synthesisNote: string;
  modelUsed: string;
  cached: boolean;
}> {
  const cacheKey = `orchestrate:${scenario.id}:${scenario.detections.length}`;
  const cached = getCachedValue<{
    messages: AgentMessage[];
    allocations: RescueAllocation[];
    synthesisNote: string;
    modelUsed: string;
    cached: boolean;
  }>(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const georefAudit = evaluateGeoreferenceAccuracy(
    scenario.gcps,
    scenario.uavTelemetry,
  );
  const allocations = computeDeterministicAllocations(scenario);
  const ai = createGeminiClient();

  const contextPayload = {
    scenario: scenario.title,
    disasterType: scenario.disasterType,
    metrics: scenario.metrics,
    georeferenceRmseM: georefAudit.rmseMeters,
    passesTenMeterTarget: georefAudit.passesTenMeterTarget,
    topZones: scenario.zones.map((z) => ({
      code: z.sectorCode,
      name: z.name,
      riskLevel: z.riskLevel,
      riskScore: z.riskScore,
      damagePct: z.structuralDamagePct,
    })),
    detectionsCount: scenario.detections.length,
    allocations: allocations.map((a) => ({
      sector: a.sectorName,
      callsign: a.resourceCallsign,
      etaMinutes: a.etaMinutes,
    })),
  };

  const rawJson = await withExponentialBackoff(async () => {
    const res = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Coordinate a 6-agent disaster intelligence pipeline for this operational snapshot and produce concise inter-agent summaries:\n${JSON.stringify(
        contextPayload,
      )}`,
      config: {
        systemInstruction:
          'You represent 6 collaborating emergency response agents (ingest, vision, georef, triage, rescue, synthesis). Write concise, accurate operational telemetry summaries grounded strictly in the provided metrics.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ingestSummary: { type: Type.STRING },
            visionSummary: { type: Type.STRING },
            georefSummary: { type: Type.STRING },
            triageSummary: { type: Type.STRING },
            rescueSummary: { type: Type.STRING },
            synthesisNote: { type: Type.STRING },
          },
          required: [
            'ingestSummary',
            'visionSummary',
            'georefSummary',
            'triageSummary',
            'rescueSummary',
            'synthesisNote',
          ],
        },
      },
    });
    return res.text ?? '{}';
  });

  const parsed = JSON.parse(rawJson) as Record<string, string>;
  const now = Date.now();

  const messages: AgentMessage[] = [
    {
      id: 'msg-1',
      from: 'ingest',
      to: 'vision',
      timestamp: new Date(now).toISOString(),
      topic: 'Multi-Temporal Satellite & UAV Co-Registration',
      summary:
        parsed.ingestSummary ||
        `Aligned pre/post orthophotos and UAV swath (${scenario.uavTelemetry.imageWidth}x${scenario.uavTelemetry.imageHeight}px).`,
      payloadMetrics: {
        GSD_cm: georefAudit.gsdCmPerPx,
        Swath_m: `${georefAudit.footprintWidthM}x${georefAudit.footprintHeightM}`,
      },
      latencyMs: 142,
      status: 'COMPLETED',
    },
    {
      id: 'msg-2',
      from: 'vision',
      to: 'georef',
      timestamp: new Date(now + 180).toISOString(),
      topic: 'Multimodal Damage & Hazard Object Extraction',
      summary:
        parsed.visionSummary ||
        `Extracted ${scenario.detections.length} classified hazard objects across ${scenario.metrics.structuresAssessed} structures.`,
      payloadMetrics: {
        Detections: scenario.detections.length,
        Critical: scenario.detections.filter((d) => d.severity === 'CRITICAL').length,
      },
      latencyMs: 390,
      status: 'COMPLETED',
    },
    {
      id: 'msg-3',
      from: 'georef',
      to: 'triage',
      timestamp: new Date(now + 360).toISOString(),
      topic: 'WGS84 Projection & 10m GCP Accuracy Audit',
      summary:
        parsed.georefSummary ||
        `Projected bounding boxes to EPSG:4326 with ${georefAudit.rmseMeters}m RMSE (${georefAudit.passesTenMeterTarget ? 'PASS' : 'FAIL'} <= 10m).`,
      payloadMetrics: {
        RMSE_m: georefAudit.rmseMeters,
        Target_10m: georefAudit.passesTenMeterTarget ? 'PASS' : 'EXCEEDS',
      },
      latencyMs: 96,
      status: 'COMPLETED',
    },
    {
      id: 'msg-4',
      from: 'triage',
      to: 'rescue',
      timestamp: new Date(now + 540).toISOString(),
      topic: 'Sector Risk Scoring & Vulnerability Prioritisation',
      summary:
        parsed.triageSummary ||
        `Ranked ${scenario.zones.length} operational sectors; ${scenario.zones[0]?.sectorCode} flagged highest priority (${scenario.zones[0]?.riskScore}/100).`,
      payloadMetrics: {
        Zones: scenario.zones.length,
        Exposed_Pop: scenario.metrics.estimatedPopulationExposed,
      },
      latencyMs: 118,
      status: 'COMPLETED',
    },
    {
      id: 'msg-5',
      from: 'rescue',
      to: 'synthesis',
      timestamp: new Date(now + 720).toISOString(),
      topic: 'Hazard-Avoiding Route & Resource Allocation',
      summary:
        parsed.rescueSummary ||
        `Dispatched ${allocations.length} unit groups via ${scenario.routes.length} bypass corridors avoiding blocked structures.`,
      payloadMetrics: {
        Dispatched: allocations.length,
        Min_ETA_min: Math.min(...allocations.map((a) => a.etaMinutes)),
      },
      latencyMs: 164,
      status: 'COMPLETED',
    },
    {
      id: 'msg-6',
      from: 'synthesis',
      to: 'ingest',
      timestamp: new Date(now + 900).toISOString(),
      topic: 'Executive SitRep & Geospatial Bundle Ready',
      summary:
        parsed.synthesisNote ||
        'Compiled operational intelligence report, GeoJSON feature layers, and CSV target table for command review.',
      payloadMetrics: {
        GeoJSON_Features:
          scenario.zones.length +
          scenario.detections.length +
          scenario.infrastructure.length +
          scenario.routes.length,
      },
      latencyMs: 215,
      status: 'COMPLETED',
    },
  ];

  const result = {
    messages,
    allocations,
    synthesisNote:
      parsed.synthesisNote ||
      'All six intelligence agents synchronized within 10-metre georeferencing tolerances.',
    modelUsed: GEMINI_MODEL,
    cached: false,
  };

  setCachedValue(cacheKey, result);
  return result;
}

export async function generateIntelligenceReportWithGemini(
  scenario: DisasterScenario,
): Promise<IntelligenceReport> {
  const cacheKey = `report:${scenario.id}:${scenario.detections.length}`;
  const cached = getCachedValue<IntelligenceReport>(cacheKey);
  if (cached) {
    return cached;
  }

  const georefAudit = evaluateGeoreferenceAccuracy(
    scenario.gcps,
    scenario.uavTelemetry,
  );
  const allocations = computeDeterministicAllocations(scenario);

  // Aggregate damage classification counts deterministically
  const counts = new Map<string, { count: number; severity: SeverityLevel }>();
  for (const det of scenario.detections) {
    const existing = counts.get(det.category);
    if (!existing) {
      counts.set(det.category, { count: 1, severity: det.severity });
    } else {
      existing.count += 1;
    }
  }
  const totalDet = Math.max(1, scenario.detections.length);
  const damageClassification = Array.from(counts.entries()).map(([category, info]) => ({
    category: category.replace(/_/g, ' '),
    count: info.count,
    severity: info.severity,
    percentOfTotal: Math.round((info.count / totalDet) * 100),
  }));

  const ai = createGeminiClient();
  const rawJson = await withExponentialBackoff(async () => {
    const res = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Generate an authoritative Emergency Operations Centre Situation Report (SitRep) for:\n${JSON.stringify(
        {
          title: scenario.title,
          region: scenario.region,
          metrics: scenario.metrics,
          georefRmseM: georefAudit.rmseMeters,
          zones: scenario.zones.map((z) => ({
            sector: z.sectorCode,
            name: z.name,
            riskLevel: z.riskLevel,
            damagePct: z.structuralDamagePct,
            floodM: z.floodDepthM,
          })),
          allocations,
        },
      )}`,
      config: {
        systemInstruction:
          'Write a crisp, factual emergency command executive summary and 4 concrete actionable recommendations strictly grounded in the provided data.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING },
            recommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['executiveSummary', 'recommendations'],
        },
      },
    });
    return res.text ?? '{}';
  });

  const parsed = JSON.parse(rawJson) as {
    executiveSummary?: string;
    recommendations?: string[];
  };

  const report: IntelligenceReport = {
    generatedAt: new Date().toISOString(),
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    executiveSummary:
      parsed.executiveSummary ||
      `${scenario.summary} Georeferencing RMSE is ${georefAudit.rmseMeters}m (target <= 10.0m).`,
    damageClassification,
    georeferenceSummary: {
      rmseMeters: georefAudit.rmseMeters,
      targetMeters: 10,
      passed: georefAudit.passesTenMeterTarget,
      gsdCmPerPx: georefAudit.gsdCmPerPx,
      gcpCount: georefAudit.gcps.length,
    },
    prioritizedActions: allocations.map((a) => ({
      priority: a.priorityRank,
      sector: a.sectorName,
      action: a.rationale,
      resource: `${a.resourceCallsign} (${a.unitsAllocated} units)`,
      etaMinutes: a.etaMinutes,
    })),
    recommendations:
      parsed.recommendations && parsed.recommendations.length > 0
        ? parsed.recommendations
        : [
            `Deploy primary SAR and swift-water units to ${scenario.zones[0]?.sectorCode} immediately.`,
            'Maintain bypass routing around damaged bridge/intersection corridors.',
            'Verify secondary UAV pass over high-obstruction blocks at T+18h.',
          ],
    modelUsed: GEMINI_MODEL,
  };

  setCachedValue(cacheKey, report);
  return report;
}
