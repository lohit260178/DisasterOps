import { useState } from 'react';
import type { AffectedZone, DisasterScenario, SeverityLevel } from '../shared/types';
import { SeverityIndicator } from './SeverityBadge';

interface RiskHeatmapViewProps {
  scenario: DisasterScenario;
}

const HEATMAP_FILL: Record<SeverityLevel, string> = {
  CRITICAL: 'rgba(239, 68, 68, 0.42)',
  HIGH: 'rgba(249, 115, 22, 0.36)',
  MODERATE: 'rgba(250, 204, 21, 0.28)',
  LOW: 'rgba(34, 211, 238, 0.22)',
};

const HEATMAP_STROKE: Record<SeverityLevel, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F97316',
  MODERATE: '#FACC15',
  LOW: '#22D3EE',
};

export function RiskHeatmapView({ scenario }: RiskHeatmapViewProps) {
  const [filterLevel, setFilterLevel] = useState<'ALL' | SeverityLevel>('ALL');
  const [selectedZone, setSelectedZone] = useState<AffectedZone | null>(
    scenario.zones[0] ?? null,
  );

  const visibleZones =
    filterLevel === 'ALL'
      ? scenario.zones
      : scenario.zones.filter((z) => z.riskLevel === filterLevel);

  // Normalize zone coordinates to SVG [40..560] x [30..330]
  const allPts = scenario.zones.flatMap((z) => z.coordinates);
  const minLat = Math.min(...allPts.map((p) => p.lat));
  const maxLat = Math.max(...allPts.map((p) => p.lat));
  const minLng = Math.min(...allPts.map((p) => p.lng));
  const maxLng = Math.max(...allPts.map((p) => p.lng));
  const latSpan = Math.max(0.001, maxLat - minLat);
  const lngSpan = Math.max(0.001, maxLng - minLng);

  const toSvg = (lat: number, lng: number) => ({
    x: 50 + ((lng - minLng) / lngSpan) * 500,
    y: 320 - ((lat - minLat) / latSpan) * 270,
  });

  // Temporal Risk Chart scales
  const maxArea = Math.max(
    1,
    ...scenario.temporalRiskSeries.map((pt) => pt.highRiskAreaKm2),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            Disaster Risk Heatmap & Temporal Progression
          </h1>
          <p className="text-xs text-slate-400">
            Spatial risk density contours, sector vulnerability scores, and multi-temporal escalation trends
          </p>
        </div>

        {/* Interactive Severity Filter */}
        <div
          role="group"
          aria-label="Filter sectors by risk level"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#0B1221] border border-slate-800 rounded-lg"
        >
          {(['ALL', 'CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setFilterLevel(lvl)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                filterLevel === lvl
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {lvl === 'ALL' ? 'All Tiers' : lvl.charAt(0) + lvl.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Heatmap Canvas + Temporal Progression Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Geospatial Risk Heatmap Canvas */}
        <section
          aria-label="Sector spatial risk heatmap"
          className="xl:col-span-7 bg-[#0B1221] border border-slate-800 rounded-lg p-5 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Geospatial Risk Intensity Grid
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
              <span className="text-red-400">Critical (80–100)</span>
              <span className="text-orange-400">High (60–79)</span>
              <span className="text-yellow-400">Moderate (30–59)</span>
              <span className="text-cyan-400">Low (0–29)</span>
            </div>
          </div>

          <div className="bg-[#060A14] border border-slate-800 rounded overflow-hidden">
            <svg
              viewBox="0 0 600 360"
              className="w-full h-auto"
              role="img"
              aria-label="Disaster sector heatmap showing risk levels across coordinates"
            >
              <defs>
                <radialGradient id="critGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#EF4444" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="highGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F97316" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#F97316" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Coordinate Graticule */}
              {[0, 1, 2, 3, 4].map((i) => (
                <g key={i}>
                  <line
                    x1={50}
                    y1={50 + i * 67.5}
                    x2={550}
                    y2={50 + i * 67.5}
                    stroke="#1E293B"
                    strokeWidth={1}
                  />
                  <line
                    x1={50 + i * 125}
                    y1={40}
                    x2={50 + i * 125}
                    y2={330}
                    stroke="#1E293B"
                    strokeWidth={1}
                  />
                </g>
              ))}

              {/* Sector Polygons + Thermal/Risk Contours */}
              {visibleZones.map((zone) => {
                const polyPts = zone.coordinates
                  .map((c) => {
                    const p = toSvg(c.lat, c.lng);
                    return `${p.x},${p.y}`;
                  })
                  .join(' ');
                const centerPt = toSvg(zone.center.lat, zone.center.lng);
                const isSelected = selectedZone?.id === zone.id;

                return (
                  <g
                    key={zone.id}
                    onClick={() => setSelectedZone(zone)}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`Select sector ${zone.sectorCode} ${zone.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedZone(zone);
                      }
                    }}
                  >
                    {(zone.riskLevel === 'CRITICAL' || zone.riskLevel === 'HIGH') && (
                      <circle
                        cx={centerPt.x}
                        cy={centerPt.y}
                        r={88}
                        fill={
                          zone.riskLevel === 'CRITICAL'
                            ? 'url(#critGlow)'
                            : 'url(#highGlow)'
                        }
                      />
                    )}
                    <polygon
                      points={polyPts}
                      fill={HEATMAP_FILL[zone.riskLevel]}
                      stroke={isSelected ? '#FFFFFF' : HEATMAP_STROKE[zone.riskLevel]}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <circle
                      cx={centerPt.x}
                      cy={centerPt.y}
                      r={6}
                      fill={HEATMAP_STROKE[zone.riskLevel]}
                      stroke="#060A14"
                      strokeWidth={2}
                    />
                    <text
                      x={centerPt.x}
                      y={centerPt.y - 12}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="11"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {zone.sectorCode} ({zone.riskScore})
                    </text>
                  </g>
                );
              })}

              {/* Detection Hazard Pings */}
              {scenario.detections.map((det) => {
                const pt = toSvg(det.worldCoords.lat, det.worldCoords.lng);
                return (
                  <rect
                    key={det.id}
                    x={Math.max(52, Math.min(544, pt.x - 3))}
                    y={Math.max(46, Math.min(320, pt.y - 3))}
                    width={6}
                    height={6}
                    fill="#FFFFFF"
                    stroke={HEATMAP_STROKE[det.severity]}
                    strokeWidth={1.5}
                  />
                );
              })}
            </svg>
          </div>
        </section>

        {/* Right: Temporal Risk Escalation SVG Chart + Selected Sector Breakdown */}
        <div className="xl:col-span-5 flex flex-col gap-6">
          <section className="bg-[#0B1221] border border-slate-800 rounded-lg p-5">
            <h2 className="font-display text-base font-semibold text-slate-100 mb-1">
              Multi-Temporal Risk & Mobility Trend
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              High-risk footprint (km²) vs passable rescue corridor availability (%)
            </p>

            <svg
              viewBox="0 0 420 190"
              className="w-full h-auto"
              role="img"
              aria-label="Chart of high risk area and passable rescue routes over time"
            >
              {/* Grid lines */}
              {[0, 1, 2, 3].map((i) => (
                <line
                  key={i}
                  x1={42}
                  y1={20 + i * 40}
                  x2={396}
                  y2={20 + i * 40}
                  stroke="#1E293B"
                  strokeWidth={1}
                />
              ))}

              {/* Area Curve (Orange) */}
              <polyline
                fill="none"
                stroke="#F97316"
                strokeWidth={2.5}
                points={scenario.temporalRiskSeries
                  .map((pt, idx) => {
                    const x = 60 + idx * 105;
                    const y = 140 - (pt.highRiskAreaKm2 / maxArea) * 110;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />

              {/* Passable Routes Curve (Cyan Dashed) */}
              <polyline
                fill="none"
                stroke="#22D3EE"
                strokeWidth={2}
                strokeDasharray="5 4"
                points={scenario.temporalRiskSeries
                  .map((pt, idx) => {
                    const x = 60 + idx * 105;
                    const y = 140 - (pt.passableRoutesPct / 100) * 110;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />

              {scenario.temporalRiskSeries.map((pt, idx) => {
                const x = 60 + idx * 105;
                const yArea = 140 - (pt.highRiskAreaKm2 / maxArea) * 110;
                const yRoute = 140 - (pt.passableRoutesPct / 100) * 110;
                return (
                  <g key={pt.timeLabel}>
                    <circle cx={x} cy={yArea} r={4} fill="#F97316" />
                    <circle cx={x} cy={yRoute} r={4} fill="#22D3EE" />
                    <text
                      x={x}
                      y={166}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {pt.timeLabel}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="flex items-center justify-between text-xs font-mono pt-2 border-t border-slate-800">
              <span className="text-orange-400">― High-Risk Area (km²)</span>
              <span className="text-cyan-400">-- Passable Routes (%)</span>
            </div>
          </section>

          {/* Selected Zone Inspection */}
          {selectedZone && (
            <section className="bg-[#0B1221] border border-slate-800 rounded-lg p-5 space-y-3 flex-1">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  {selectedZone.sectorCode} — {selectedZone.name}
                </h3>
                <SeverityIndicator level={selectedZone.riskLevel} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-800">
                <div>
                  <div className="text-slate-400">Composite Risk Score</div>
                  <div className="font-mono text-lg font-bold text-slate-100 tabular-nums">
                    {selectedZone.riskScore} / 100
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Multi-Temporal Delta</div>
                  <div className="font-mono text-lg font-bold text-orange-400 tabular-nums">
                    +{selectedZone.multiTemporalDeltaPct}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Structural Damage</div>
                  <div className="font-mono text-sm font-semibold text-slate-200 tabular-nums">
                    {selectedZone.structuralDamagePct}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Flood / Obstruction</div>
                  <div className="font-mono text-sm font-semibold text-slate-200 tabular-nums">
                    {selectedZone.floodDepthM.toFixed(1)}m · {selectedZone.roadObstructionPct}%
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
