import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Crosshair,
  Layers,
  ScanSearch,
  ShieldAlert,
} from 'lucide-react';
import type { DisasterScenario, ModuleId } from '../shared/types';
import { SeverityIndicator } from './SeverityBadge';

interface MissionControlViewProps {
  scenario: DisasterScenario;
  onNavigate: (module: ModuleId) => void;
}

export function MissionControlView({
  scenario,
  onNavigate,
}: MissionControlViewProps) {
  const [compareSplit, setCompareSplit] = useState(52);
  const [imgErrorPre, setImgErrorPre] = useState(false);
  const [imgErrorPost, setImgErrorPost] = useState(false);

  const passes10m = scenario.metrics.passAccuracyRmseM <= 10.0;
  const criticalZones = scenario.zones.filter((z) => z.riskLevel === 'CRITICAL').length;

  return (
    <div className="space-y-6">
      {/* Operational Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono mb-1.5">
            <span>{scenario.region}</span>
            <span aria-hidden="true">·</span>
            <span>{scenario.timestampUtc}</span>
            <span aria-hidden="true">·</span>
            <span>{scenario.uavTelemetry.sensorName}</span>
          </div>
          <h1
            className="font-display text-2xl md:text-3xl font-bold text-slate-100 tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            {scenario.title}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('detection')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <ScanSearch className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Open Detection Lab</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0D1526] text-slate-100 border border-slate-700 rounded hover:border-cyan-500/60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-4 h-4 shrink-0 text-cyan-400" aria-hidden="true" />
            <span>Inspect Map</span>
          </button>
        </div>
      </div>

      {/* Dominant Focal Anchor: Multi-Temporal Comparison + Georeference & Command Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section
          aria-label="Multi-temporal satellite and UAV comparison"
          className="xl:col-span-8 bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden flex flex-col"
        >
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Multi-Temporal Change Analysis
              </h2>
              <p className="text-xs text-slate-400">
                Pre-event satellite baseline vs post-event assessment imagery
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono text-slate-300">
              <span>Split: {compareSplit}%</span>
              <input
                type="range"
                min={5}
                max={95}
                value={compareSplit}
                aria-label="Pre and post disaster imagery comparison slider"
                onChange={(e) => setCompareSplit(Number(e.target.value))}
                className="w-32 accent-cyan-400 cursor-pointer"
              />
            </div>
          </div>

          <div className="relative flex-1 min-h-[340px] md:min-h-[400px] bg-[#060A14] select-none overflow-hidden">
            {/* Post-disaster base layer */}
            {!imgErrorPost ? (
              <img
                src={scenario.postImageryUrl}
                alt={`Post-disaster assessment imagery for ${scenario.region}`}
                referrerPolicy="no-referrer"
                onError={() => setImgErrorPost(true)}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-900 text-slate-400 text-sm">
                Post-disaster aerial orthophoto unavailable
              </div>
            )}

            {/* Pre-disaster clipped overlay */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
            >
              {!imgErrorPre ? (
                <img
                  src={scenario.preImageryUrl}
                  alt={`Pre-disaster baseline satellite imagery for ${scenario.region}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgErrorPre(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-400 text-sm">
                  Pre-disaster baseline imagery unavailable
                </div>
              )}
            </div>

            {/* Split Divider Line */}
            <div
              aria-hidden="true"
              className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 pointer-events-none"
              style={{ left: `${compareSplit}%` }}
            />

            {/* Bottom Scrim & Coordinate Labels */}
            <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-between text-xs font-mono">
              <div className="text-slate-200">
                <span className="text-cyan-300 font-semibold">PRE-EVENT BASELINE</span>
                <span className="mx-2 text-slate-500">·</span>
                <span>
                  {scenario.uavTelemetry.centerLat.toFixed(4)}°,{' '}
                  {scenario.uavTelemetry.centerLng.toFixed(4)}°
                </span>
              </div>
              <div className="text-slate-200 text-right">
                <span className="text-orange-300 font-semibold">POST-EVENT PASS</span>
                <span className="mx-2 text-slate-500">·</span>
                <span>{scenario.detections.length} objects flagged</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Column: Assessment Briefing & 10m Georeferencing Gauge */}
        <aside className="xl:col-span-4 bg-[#0B1221] border border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Situation Assessment
              </h2>
              <SeverityIndicator level={criticalZones > 0 ? 'CRITICAL' : 'HIGH'} />
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              {scenario.summary}
            </p>

            {/* 10m Target Georeferencing Evaluation */}
            <div className="pt-4 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  Georeferencing Accuracy (10m Target)
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${
                    passes10m ? 'text-cyan-400' : 'text-red-400'
                  }`}
                >
                  {passes10m ? (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{passes10m ? 'WITHIN TARGET' : 'EXCEEDS 10M'}</span>
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-slate-100 tabular-nums">
                  {scenario.metrics.passAccuracyRmseM.toFixed(2)}
                </span>
                <span className="font-mono text-xs text-slate-400">
                  m RMSE · Target &le; 10.00 m
                </span>
              </div>

              {/* Visual Progress Bar against 10m Limit */}
              <div className="h-2 bg-slate-800 rounded overflow-hidden">
                <div
                  className={`h-full ${passes10m ? 'bg-cyan-400' : 'bg-red-500'}`}
                  style={{
                    width: `${Math.min(100, (scenario.metrics.passAccuracyRmseM / 12) * 100)}%`,
                  }}
                />
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Evaluated across {scenario.gcps.length} Ground Control Points · EPSG:4326
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold bg-[#111B33] text-cyan-300 border border-cyan-500/30 rounded hover:border-cyan-400 transition-colors cursor-pointer"
            >
              <span>Inspect 6-Agent Collaboration</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-medium bg-[#0D1526] text-slate-200 border border-slate-800 rounded hover:border-slate-600 transition-colors cursor-pointer"
            >
              <span>Generate Executive SitRep</span>
              <ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>

      {/* 4-Column KPI Strip */}
      <section
        aria-label="Key disaster metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-[#0B1221] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 mb-1">Affected Footprint</div>
          <div className="flex items-baseline">
            <span className="font-mono text-2xl font-bold text-slate-100 tabular-nums">
              {scenario.metrics.affectedAreaKm2.toFixed(1)}
            </span>
            <span className="font-mono text-xs text-slate-400 ml-1.5">km²</span>
          </div>
          <div className="text-xs font-mono text-orange-400 mt-1">
            {scenario.zones.length} active sectors mapped
          </div>
        </div>

        <div className="bg-[#0B1221] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 mb-1">Critical / Severe Structures</div>
          <div className="flex items-baseline">
            <span className="font-mono text-2xl font-bold text-slate-100 tabular-nums">
              {scenario.metrics.criticalStructures}
            </span>
            <span className="font-mono text-xs text-slate-400 ml-1.5">
              / {scenario.metrics.structuresAssessed} assessed
            </span>
          </div>
          <div className="text-xs font-mono text-red-400 mt-1">
            {((scenario.metrics.criticalStructures / scenario.metrics.structuresAssessed) * 100).toFixed(1)}% severe failure rate
          </div>
        </div>

        <div className="bg-[#0B1221] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 mb-1">Estimated Population Exposed</div>
          <div className="flex items-baseline">
            <span className="font-mono text-2xl font-bold text-slate-100 tabular-nums">
              {scenario.metrics.estimatedPopulationExposed.toLocaleString()}
            </span>
            <span className="font-mono text-xs text-slate-400 ml-1.5">residents</span>
          </div>
          <div className="text-xs font-mono text-yellow-400 mt-1">
            {scenario.infrastructure.filter((i) => i.type === 'shelter').reduce((s, i) => s + i.available, 0)} shelter beds open
          </div>
        </div>

        <div className="bg-[#0B1221] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 mb-1">UAV Ground Sample Distance</div>
          <div className="flex items-baseline">
            <span className="font-mono text-2xl font-bold text-slate-100 tabular-nums">
              {(
                ((2 *
                  scenario.uavTelemetry.altitudeM *
                  Math.tan(((scenario.uavTelemetry.fovDeg / 2) * Math.PI) / 180)) /
                  scenario.uavTelemetry.imageWidth) *
                100
              ).toFixed(1)}
            </span>
            <span className="font-mono text-xs text-slate-400 ml-1.5">cm/px</span>
          </div>
          <div className="text-xs font-mono text-cyan-400 mt-1 inline-flex items-center gap-1">
            <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Alt {scenario.uavTelemetry.altitudeM}m · FOV {scenario.uavTelemetry.fovDeg}°</span>
          </div>
        </div>
      </section>

      {/* Sector Prioritisation Table */}
      <section className="bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Affected Sector Triage Matrix
            </h2>
            <p className="text-xs text-slate-400">
              Ranked by composite structural damage, inundation depth, and access obstruction
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rescue')}
            className="px-3 py-1.5 text-xs font-medium text-cyan-300 border border-cyan-500/40 rounded hover:bg-cyan-500/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            Open Rescue Planner
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#080D1A]">
                <th className="py-3 px-4 font-medium">Sector</th>
                <th className="py-3 px-4 font-medium">Severity</th>
                <th className="py-3 px-4 font-medium text-right">Risk Score</th>
                <th className="py-3 px-4 font-medium text-right">Structural Damage</th>
                <th className="py-3 px-4 font-medium text-right">Road Obstruction</th>
                <th className="py-3 px-4 font-medium text-right">Exposed Pop.</th>
                <th className="py-3 px-4 font-medium text-right">Change Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {scenario.zones.map((zone) => (
                <tr key={zone.id} className="hover:bg-slate-800/35 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-100">{zone.name}</div>
                    <div className="text-xs font-mono text-slate-400">{zone.sectorCode}</div>
                  </td>
                  <td className="py-3 px-4">
                    <SeverityIndicator level={zone.riskLevel} />
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100">
                    {zone.riskScore}/100
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                    {zone.structuralDamagePct}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                    {zone.roadObstructionPct}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200">
                    {zone.populationAffected.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-orange-400">
                    +{zone.multiTemporalDeltaPct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
