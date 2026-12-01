import { describe, expect, it } from 'vitest';
import {
  buildDetectionsCsv,
  buildGeoJsonFeatureCollection,
  computeFootprintAndGsd,
  evaluateGeoreferenceAccuracy,
  GEOREF_TARGET_METERS,
  haversineDistanceMeters,
  planOptimalRescueRoute,
  projectBboxCenterToWorld,
  projectPixelToWorld,
} from '../src/server/geospatial/georeference.ts';
import { DISASTER_SCENARIOS } from '../src/server/data/missionStore.ts';
import { computeDeterministicAllocations } from '../src/server/ai/agentOrchestrator.ts';
import { getCachedValue, setCachedValue } from '../src/server/ai/geminiClient.ts';
import type { UavTelemetry } from '../src/shared/types.ts';

const SAMPLE_TELEMETRY: UavTelemetry = {
  centerLat: 29.7355,
  centerLng: -95.015,
  altitudeM: 400,
  fovDeg: 76,
  headingDeg: 0,
  pitchDeg: 0,
  imageWidth: 1408,
  imageHeight: 768,
  sensorName: 'Test UAV EO',
};

describe('Geospatial Photogrammetry & 10-Metre Georeferencing Engine', () => {
  it('computes accurate Haversine distances in meters', () => {
    const a = { lat: 29.7355, lng: -95.015 };
    const b = { lat: 29.7364, lng: -95.015 }; // ~0.0009 deg lat ≈ 100m
    const dist = haversineDistanceMeters(a, b);
    expect(dist).toBeGreaterThan(95);
    expect(dist).toBeLessThan(105);
  });

  it('computes Ground Sample Distance (GSD) and ground swath width', () => {
    const { footprintWidthM, footprintHeightM, gsdCmPerPx } =
      computeFootprintAndGsd(SAMPLE_TELEMETRY);
    expect(footprintWidthM).toBeGreaterThan(600);
    expect(footprintHeightM).toBeGreaterThan(300);
    expect(gsdCmPerPx).toBeGreaterThan(30);
    expect(gsdCmPerPx).toBeLessThan(70);
  });

  it('projects nadir center pixel directly to UAV center WGS84 coordinate', () => {
    const world = projectPixelToWorld(
      SAMPLE_TELEMETRY.imageWidth / 2,
      SAMPLE_TELEMETRY.imageHeight / 2,
      SAMPLE_TELEMETRY,
    );
    expect(world.lat).toBeCloseTo(SAMPLE_TELEMETRY.centerLat, 5);
    expect(world.lng).toBeCloseTo(SAMPLE_TELEMETRY.centerLng, 5);
  });

  it('projects normalized bounding box center to shifted WGS84 coordinate', () => {
    const northWest = projectBboxCenterToWorld(
      { ymin: 100, xmin: 100, ymax: 300, xmax: 300 },
      SAMPLE_TELEMETRY,
    );
    expect(northWest.lat).toBeGreaterThan(SAMPLE_TELEMETRY.centerLat);
    expect(northWest.lng).toBeLessThan(SAMPLE_TELEMETRY.centerLng);
  });

  it('validates scenario GCP RMSE against the 10-metre target', () => {
    for (const scenario of DISASTER_SCENARIOS) {
      const audit = evaluateGeoreferenceAccuracy(
        scenario.gcps,
        scenario.uavTelemetry,
      );
      expect(audit.targetMeters).toBe(GEOREF_TARGET_METERS);
      expect(audit.rmseMeters).toBeLessThanOrEqual(GEOREF_TARGET_METERS);
      expect(audit.passesTenMeterTarget).toBe(true);
      expect(audit.gcps.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('flags georeference failure when GCP residuals exceed 10 meters', () => {
    const badGcps = [
      {
        id: 'BAD-1',
        name: 'Drifted Point',
        pixelX: 704,
        pixelY: 384,
        trueLat: 29.7358, // ~33m off center
        trueLng: -95.015,
      },
    ];
    const audit = evaluateGeoreferenceAccuracy(badGcps, SAMPLE_TELEMETRY);
    expect(audit.rmseMeters).toBeGreaterThan(10);
    expect(audit.passesTenMeterTarget).toBe(false);
  });

  it('plans hazard-avoiding rescue routes around critical blockages', () => {
    const start = { lat: 29.74, lng: -95.015 };
    const end = { lat: 29.73, lng: -95.015 };
    const midHazard = {
      name: 'Blocked Arterial Bridge',
      point: { lat: 29.735, lng: -95.015 },
    };
    const route = planOptimalRescueRoute(start, end, [midHazard], 250);
    expect(route.avoided).toContain('Blocked Arterial Bridge');
    expect(route.waypoints.length).toBe(3); // start -> bypass -> end
    expect(route.distanceKm).toBeGreaterThan(1.0);
    expect(route.etaMinutes).toBeGreaterThanOrEqual(2);
  });

  it('exports valid RFC 7946 GeoJSON and RFC 4180 CSV', () => {
    const sc = DISASTER_SCENARIOS[0];
    const geojson = buildGeoJsonFeatureCollection({
      scenarioId: sc.id,
      scenarioTitle: sc.title,
      zones: sc.zones,
      detections: sc.detections,
      infrastructure: sc.infrastructure,
      routes: sc.routes,
    });
    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features.length).toBe(
      sc.zones.length + sc.detections.length + sc.infrastructure.length + sc.routes.length,
    );

    const csv = buildDetectionsCsv(sc.detections, sc.id);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('within_10m_target');
    expect(lines.length).toBe(sc.detections.length + 1);
  });

  it('computes deterministic rescue allocations and caches AI payloads', () => {
    const allocations = computeDeterministicAllocations(DISASTER_SCENARIOS[0]);
    expect(allocations.length).toBeGreaterThan(0);
    expect(allocations[0].priorityRank).toBe(1);

    setCachedValue('test-key', { ok: true });
    expect(getCachedValue<{ ok: boolean }>('test-key')).toEqual({ ok: true });
  });
});
