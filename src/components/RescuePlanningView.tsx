import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Route, Truck } from 'lucide-react';
import type {
  DisasterScenario,
  RescueAllocation,
  RescueResource,
  RescueRoute,
} from '../shared/types';
import { SeverityIndicator } from './SeverityBadge';

interface RescuePlanningViewProps {
  scenario: DisasterScenario;
  allocations: RescueAllocation[];
  onUpdateAllocations: (allocations: RescueAllocation[]) => void;
}

export function RescuePlanningView({
  scenario,
  allocations,
  onUpdateAllocations,
}: RescuePlanningViewProps) {
  const [resources, setResources] = useState<RescueResource[]>(scenario.resources);
  const [routes, setRoutes] = useState<RescueRoute[]>(scenario.routes);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResources(scenario.resources);
    setRoutes(scenario.routes);
  }, [scenario.id]);

  const handleOptimize = async () => {
    setIsOptimizing(true);
    setError(null);
    try {
      const res = await fetch('/api/rescue/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: scenario.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Optimization failed.');
      }
      onUpdateAllocations(data.allocations || []);
      if (data.routes) setRoutes(data.routes);

      // Update local resource dispatch status
      const assignedMap = new Map<string, string>();
      for (const a of (data.allocations || []) as RescueAllocation[]) {
        assignedMap.set(a.resourceCallsign, a.sectorId);
      }
      setResources((prev) =>
        prev.map((r) => ({
          ...r,
          assignedSectorId: assignedMap.get(r.callsign) ?? null,
          status: assignedMap.has(r.callsign) ? 'DISPATCHED' : 'READY',
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to optimize rescue plan.');
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleManualAssign = (resourceId: string, sectorId: string) => {
    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? {
              ...r,
              assignedSectorId: sectorId || null,
              status: sectorId ? 'DISPATCHED' : 'READY',
            }
          : r,
      ),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            Smart Rescue Planning & Resource Dispatch
          </h1>
          <p className="text-xs text-slate-400">
            Match heavy SAR, swift-water, medical, and shelter assets to prioritized sectors along hazard-avoiding corridors
          </p>
        </div>

        <button
          type="button"
          onClick={handleOptimize}
          disabled={isOptimizing}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 disabled:opacity-60 transition-colors cursor-pointer"
        >
          {isOptimizing ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Route className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{isOptimizing ? 'Optimizing Corridors...' : 'Optimize Allocation & Routes'}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-950/50 border border-red-700/60 rounded-lg text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {/* Priority Sectors + Recommended Response Locations */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Emergency Resource Inventory & Sector Assignment
            </h2>
            <Truck className="w-4 h-4 text-cyan-400" aria-hidden="true" />
          </div>

          <div className="divide-y divide-slate-800/80">
            {resources.map((res) => (
              <div
                key={res.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      {res.callsign}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      {res.quantityAvailable} × {res.unitLabel}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Staging Base: {res.baseLocation} · Status:{' '}
                    <span
                      className={
                        res.status === 'DISPATCHED' ? 'text-cyan-400 font-medium' : 'text-slate-300'
                      }
                    >
                      {res.status}
                    </span>
                  </div>
                </div>

                <div className="sm:w-56">
                  <label className="sr-only" htmlFor={`assign-${res.id}`}>
                    Assign {res.callsign} to sector
                  </label>
                  <select
                    id={`assign-${res.id}`}
                    value={res.assignedSectorId ?? ''}
                    onChange={(e) => handleManualAssign(res.id, e.target.value)}
                    className="w-full bg-[#080D1A] border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="">Unassigned (Standby)</option>
                    {scenario.zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.sectorCode} — {z.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Shelters, Hospitals & Staging Capacity */}
        <section className="xl:col-span-5 bg-[#0B1221] border border-slate-800 rounded-lg p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-100 border-b border-slate-800 pb-2.5">
            Hospitals, Shelters & Staging Capacity
          </h2>

          <div className="space-y-4">
            {scenario.infrastructure.map((node) => {
              const pctOpen = Math.round((node.available / Math.max(1, node.capacity)) * 100);
              return (
                <div key={node.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-100">{node.name}</span>
                    <span className="font-mono text-cyan-300 tabular-nums">
                      {node.available} / {node.capacity} open
                    </span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-cyan-400"
                      style={{ width: `${pctOpen}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                    <span>
                      {node.type.toUpperCase()} · {node.contactSector}
                    </span>
                    <span>{node.status}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Optimized Rescue Corridors & Dispatch Plan */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Hazard-Avoiding Rescue Routes
            </h2>
          </div>
          <div className="divide-y divide-slate-800/80">
            {routes.map((rte) => (
              <div key={rte.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-100">{rte.name}</span>
                  <SeverityIndicator level={rte.priority} />
                </div>
                <div className="text-xs text-slate-300">
                  {rte.originName} &rarr; {rte.destinationName}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-400">
                  <span>
                    Distance: <strong className="text-slate-200">{rte.distanceKm} km</strong>
                  </span>
                  <span>
                    ETA: <strong className="text-cyan-300">{rte.etaMinutes} min</strong>
                  </span>
                  <span>
                    Status: <strong className="text-orange-300">{rte.status}</strong>
                  </span>
                </div>
                {rte.avoidsHazards.length > 0 && (
                  <div className="text-xs text-slate-400">
                    Bypassed hazards: {rte.avoidsHazards.join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Recommended Dispatch Queue
            </h2>
            {allocations.length > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-cyan-400">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{allocations.length} plans active</span>
              </span>
            )}
          </div>

          {allocations.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">
              Click &ldquo;Optimize Allocation &amp; Routes&rdquo; to generate ranked sector dispatch orders based on hazard severity and resource availability.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {allocations.map((alloc) => (
                <div key={`${alloc.sectorId}-${alloc.resourceCallsign}`} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-cyan-300 font-semibold">
                      P{alloc.priorityRank} · {alloc.resourceCallsign}
                    </span>
                    <span className="text-slate-300 tabular-nums">
                      ETA {alloc.etaMinutes} min
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-100">
                    {alloc.sectorName}
                  </div>
                  <p className="text-xs text-slate-400">{alloc.rationale}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
