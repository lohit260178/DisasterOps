import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import type {
  DetectedObject,
  DisasterScenario,
  ModuleId,
  RescueAllocation,
} from './shared/types';
import { TopBar } from './components/TopBar';
import { CommandSidebar } from './components/CommandSidebar';
import { MissionControlView } from './components/MissionControlView';
import { IntelligenceMapView } from './components/IntelligenceMapView';
import { AgentNetworkView } from './components/AgentNetworkView';
import { RiskHeatmapView } from './components/RiskHeatmapView';
import { DetectionLabView } from './components/DetectionLabView';
import { RescuePlanningView } from './components/RescuePlanningView';
import { IntelligenceReportView } from './components/IntelligenceReportView';

export default function App() {
  const [scenarios, setScenarios] = useState<DisasterScenario[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('sector-7-cyclone');
  const [activeModule, setActiveModule] = useState<ModuleId>('mission');
  const [allocationsByScenario, setAllocationsByScenario] = useState<
    Record<string, RescueAllocation[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchScenarios() {
      try {
        const res = await fetch('/api/scenarios');
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load disaster scenarios.');
        }
        if (!cancelled) {
          const list = (data.scenarios || []) as DisasterScenario[];
          setScenarios(list);
          if (list.length > 0) {
            setActiveScenarioId(list[0].id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to connect to command API.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchScenarios();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeScenario =
    scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];

  const handleExportGeoJson = () => {
    if (!activeScenario) return;
    window.location.href = `/api/export/geojson?scenarioId=${encodeURIComponent(
      activeScenario.id,
    )}`;
  };

  const handleExportCsv = () => {
    if (!activeScenario) return;
    window.location.href = `/api/export/csv?scenarioId=${encodeURIComponent(
      activeScenario.id,
    )}`;
  };

  const handleSyncDetections = (newDetections: DetectedObject[]) => {
    if (!activeScenario) return;
    setScenarios((prev) =>
      prev.map((sc) =>
        sc.id === activeScenario.id
          ? {
              ...sc,
              detections: [...newDetections, ...sc.detections].slice(0, 24),
            }
          : sc,
      ),
    );
  };

  const handleUpdateAllocations = (allocations: RescueAllocation[]) => {
    if (!activeScenario) return;
    setAllocationsByScenario((prev) => ({
      ...prev,
      [activeScenario.id]: allocations,
    }));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060A14] text-slate-200 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-mono">
          <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" aria-hidden="true" />
          <span>Initializing Vanguard EO Command Centre...</span>
        </div>
      </div>
    );
  }

  if (loadError || !activeScenario) {
    return (
      <div className="min-h-screen bg-[#060A14] text-slate-200 flex items-center justify-center p-6">
        <div
          role="alert"
          className="max-w-md w-full bg-[#0B1221] border border-red-700/60 rounded-lg p-6 space-y-3"
        >
          <h1 className="font-display text-lg font-bold text-red-300">
            Command Feed Unavailable
          </h1>
          <p className="text-sm text-slate-300">
            {loadError || 'No operational disaster scenarios could be loaded.'}
          </p>
        </div>
      </div>
    );
  }

  const currentAllocations = allocationsByScenario[activeScenario.id] ?? [];

  return (
    <div className="min-h-screen bg-[#060A14] text-slate-100 flex flex-col">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-cyan-500 focus:text-slate-950 focus:rounded focus:font-semibold"
      >
        Skip to main workspace
      </a>

      <TopBar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onExportGeoJson={handleExportGeoJson}
      />

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <CommandSidebar
          scenarios={scenarios}
          activeScenarioId={activeScenario.id}
          onSelectScenario={setActiveScenarioId}
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          onExportGeoJson={handleExportGeoJson}
          onExportCsv={handleExportCsv}
        />

        <main
          id="main-workspace"
          className="flex-1 min-w-0 p-5 md:p-7 lg:p-8 overflow-y-auto"
        >
          <div className="max-w-[1360px] mx-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${activeModule}-${activeScenario.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeModule === 'mission' && (
                  <MissionControlView
                    scenario={activeScenario}
                    onNavigate={setActiveModule}
                  />
                )}
                {activeModule === 'map' && (
                  <IntelligenceMapView
                    scenario={activeScenario}
                    onExportGeoJson={handleExportGeoJson}
                    onExportCsv={handleExportCsv}
                  />
                )}
                {activeModule === 'agents' && (
                  <AgentNetworkView
                    scenario={activeScenario}
                    onAllocationsUpdated={handleUpdateAllocations}
                  />
                )}
                {activeModule === 'heatmap' && (
                  <RiskHeatmapView scenario={activeScenario} />
                )}
                {activeModule === 'detection' && (
                  <DetectionLabView
                    scenario={activeScenario}
                    onSyncDetectionsToScenario={handleSyncDetections}
                  />
                )}
                {activeModule === 'rescue' && (
                  <RescuePlanningView
                    scenario={activeScenario}
                    allocations={currentAllocations}
                    onUpdateAllocations={handleUpdateAllocations}
                  />
                )}
                {activeModule === 'report' && (
                  <IntelligenceReportView
                    scenario={activeScenario}
                    onExportGeoJson={handleExportGeoJson}
                    onExportCsv={handleExportCsv}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>
    </div>
  );
}
