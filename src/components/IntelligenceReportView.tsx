import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import type { DisasterScenario, IntelligenceReport } from '../shared/types';
import { SeverityIndicator } from './SeverityBadge';

interface IntelligenceReportViewProps {
  scenario: DisasterScenario;
  onExportGeoJson: () => void;
  onExportCsv: () => void;
}

export function IntelligenceReportView({
  scenario,
  onExportGeoJson,
  onExportCsv,
}: IntelligenceReportViewProps) {
  const [report, setReport] = useState<IntelligenceReport | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generateReport = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/reports/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: scenario.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Report generation failed.');
      }
      setReport(data.report as IntelligenceReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate SitRep.');
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadJsonSitRep = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scenario.id}_sitrep.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Compute mini-map coordinates
  const allPts = scenario.zones.flatMap((z) => z.coordinates);
  const minLat = Math.min(...allPts.map((p) => p.lat));
  const maxLat = Math.max(...allPts.map((p) => p.lat));
  const minLng = Math.min(...allPts.map((p) => p.lng));
  const maxLng = Math.max(...allPts.map((p) => p.lng));
  const latSpan = Math.max(0.001, maxLat - minLat);
  const lngSpan = Math.max(0.001, maxLng - minLng);

  const toMiniSvg = (lat: number, lng: number) => ({
    x: 20 + ((lng - minLng) / lngSpan) * 280,
    y: 165 - ((lat - minLat) / latSpan) * 145,
  });

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            AI Disaster Intelligence Report (SitRep)
          </h1>
          <p className="text-xs text-slate-400">
            Comprehensive emergency briefing with damage classification, 10m georeferencing audit, vector map snapshot, and export bundles
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={generateReport}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileText className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isGenerating ? 'Synthesizing SitRep...' : 'Generate AI SitRep'}</span>
          </button>

          <button
            type="button"
            onClick={onExportGeoJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0D1526] text-slate-100 border border-slate-700 rounded hover:border-cyan-500/60 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>GeoJSON</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0D1526] text-slate-100 border border-slate-700 rounded hover:border-cyan-500/60 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>CSV</span>
          </button>

          {report && (
            <>
              <button
                type="button"
                onClick={downloadJsonSitRep}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0D1526] text-slate-100 border border-slate-700 rounded hover:border-cyan-500/60 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0D1526] text-slate-100 border border-slate-700 rounded hover:border-slate-500 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Print / PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-950/50 border border-red-700/60 rounded-lg text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {!report && !isGenerating && (
        <div className="bg-[#0B1221] border border-slate-800 rounded-lg p-8 text-center space-y-3">
          <FileText className="w-10 h-10 text-cyan-400 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Ready to Compile Executive SitRep
          </h2>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            Synthesizes multi-temporal satellite/UAV findings, damage classification counts, Ground Control Point accuracy against the 10-metre target, and prioritized response recommendations via Gemini.
          </p>
          <button
            type="button"
            onClick={generateReport}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 transition-colors cursor-pointer"
          >
            Generate Intelligence Report
          </button>
        </div>
      )}

      {report && (
        <article className="bg-[#0B1221] border border-slate-800 rounded-lg p-6 md:p-8 space-y-8">
          {/* Document Header */}
          <header className="border-b border-slate-800 pb-5 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-mono text-cyan-400 mb-1">
                OFFICIAL SITUATION REPORT · {report.scenarioId.toUpperCase()}
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-100">
                {report.scenarioTitle}
              </h2>
              <div className="text-xs font-mono text-slate-400 mt-1">
                Generated {new Date(report.generatedAt).toUTCString()} · Model {report.modelUsed}
              </div>
            </div>

            <div className="text-right font-mono text-xs">
              <div className="text-slate-400">10m Georeferencing Target</div>
              {report.georeferenceSummary.passed ? (
                <div className="inline-flex items-center gap-1.5 text-cyan-400 font-semibold mt-1">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    PASS ({report.georeferenceSummary.rmseMeters}m RMSE)
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-red-400 font-semibold mt-1">
                  <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                  <span>
                    EXCEEDS ({report.georeferenceSummary.rmseMeters}m RMSE)
                  </span>
                </div>
              )}
            </div>
          </header>

          {/* Executive Summary + Embedded Vector Map */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-100">
                01. Executive Assessment Summary
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                {report.executiveSummary}
              </p>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-800 text-xs font-mono">
                <div>
                  <span className="text-slate-400 block">GSD Resolution</span>
                  <span className="text-slate-100 font-semibold">
                    {report.georeferenceSummary.gsdCmPerPx} cm/px
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">GCP Sample</span>
                  <span className="text-slate-100 font-semibold">
                    {report.georeferenceSummary.gcpCount} points
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Exposed Pop.</span>
                  <span className="text-slate-100 font-semibold">
                    {scenario.metrics.estimatedPopulationExposed.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#060A14] border border-slate-800 rounded p-3">
              <div className="text-xs font-mono text-slate-400 mb-2">
                Tactical Footprint Snapshot (EPSG:4326)
              </div>
              <svg
                viewBox="0 0 320 185"
                className="w-full h-auto"
                role="img"
                aria-label="Situation report vector map snapshot"
              >
                {scenario.zones.map((z) => {
                  const pts = z.coordinates
                    .map((c) => {
                      const p = toMiniSvg(c.lat, c.lng);
                      return `${p.x},${p.y}`;
                    })
                    .join(' ');
                  const stroke =
                    z.riskLevel === 'CRITICAL'
                      ? '#EF4444'
                      : z.riskLevel === 'HIGH'
                        ? '#F97316'
                        : '#22D3EE';
                  return (
                    <polygon
                      key={z.id}
                      points={pts}
                      fill={stroke}
                      fillOpacity={0.22}
                      stroke={stroke}
                      strokeWidth={1.5}
                    />
                  );
                })}
                {scenario.routes.map((r) => (
                  <polyline
                    key={r.id}
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    points={r.waypoints
                      .map((w) => {
                        const p = toMiniSvg(w.lat, w.lng);
                        return `${p.x},${p.y}`;
                      })
                      .join(' ')}
                  />
                ))}
              </svg>
            </div>
          </div>

          {/* Damage Classification */}
          <section className="space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-100">
              02. Damage Classification Breakdown
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.damageClassification.map((item) => (
                <div
                  key={item.category}
                  className="p-3 bg-[#080D1A] border border-slate-800 rounded space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-100 capitalize">
                      {item.category}
                    </span>
                    <SeverityIndicator level={item.severity} />
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                    <span>{item.count} instances</span>
                    <span>{item.percentOfTotal}% of detections</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-cyan-400"
                      style={{ width: `${item.percentOfTotal}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Prioritized Action Matrix */}
          <section className="space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-100">
              03. Prioritized Emergency Response Actions
            </h3>
            <div className="overflow-x-auto border border-slate-800 rounded">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#080D1A] text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Priority</th>
                    <th className="py-2.5 px-4 font-medium">Sector</th>
                    <th className="py-2.5 px-4 font-medium">Assigned Resource</th>
                    <th className="py-2.5 px-4 font-medium text-right">ETA</th>
                    <th className="py-2.5 px-4 font-medium">Operational Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {report.prioritizedActions.map((act) => (
                    <tr key={`${act.priority}-${act.sector}`}>
                      <td className="py-2.5 px-4 font-mono text-cyan-300 font-semibold">
                        P{act.priority}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-100">
                        {act.sector}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-200">
                        {act.resource}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-cyan-300">
                        {act.etaMinutes} min
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">{act.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Strategic Recommendations */}
          <section className="space-y-2.5">
            <h3 className="font-display text-base font-semibold text-slate-100">
              04. Command Recommendations
            </h3>
            <ul className="space-y-2 text-sm text-slate-300 list-disc pl-5">
              {report.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </section>
        </article>
      )}
    </div>
  );
}
