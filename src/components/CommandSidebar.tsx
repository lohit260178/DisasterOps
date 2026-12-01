import {
  Activity,
  Download,
  FileText,
  Flame,
  Map as MapIcon,
  Network,
  Radar,
  Route,
  ScanSearch,
} from 'lucide-react';
import type { DisasterScenario, ModuleId } from '../shared/types';

interface CommandSidebarProps {
  scenarios: DisasterScenario[];
  activeScenarioId: string;
  onSelectScenario: (id: string) => void;
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onExportGeoJson: () => void;
  onExportCsv: () => void;
}

const MODULES: Array<{
  id: ModuleId;
  label: string;
  Icon: typeof Radar;
}> = [
  { id: 'mission', label: 'Mission Control', Icon: Radar },
  { id: 'map', label: 'Intelligence Map', Icon: MapIcon },
  { id: 'agents', label: 'Agent Network', Icon: Network },
  { id: 'heatmap', label: 'Risk Heatmap', Icon: Flame },
  { id: 'detection', label: 'Detection Lab', Icon: ScanSearch },
  { id: 'rescue', label: 'Rescue Planning', Icon: Route },
  { id: 'report', label: 'Intelligence Report', Icon: FileText },
];

export function CommandSidebar({
  scenarios,
  activeScenarioId,
  onSelectScenario,
  activeModule,
  onSelectModule,
  onExportGeoJson,
  onExportCsv,
}: CommandSidebarProps) {
  return (
    <aside
      aria-label="Operations Modules"
      className="no-print w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#080D1A] flex flex-col justify-between"
    >
      <div className="p-4 space-y-6">
        {/* Active Incident Selector */}
        <div>
          <label
            htmlFor="scenario-select"
            className="block text-xs font-medium text-slate-400 mb-2"
          >
            Active Operational Theatre
          </label>
          <select
            id="scenario-select"
            value={activeScenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            className="w-full bg-[#0D1526] border border-slate-700 rounded px-3 py-2 text-xs font-medium text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.region} ({sc.disasterType === 'CYCLONE_FLOOD' ? 'Cyclone' : 'Seismic'})
              </option>
            ))}
          </select>
        </div>

        {/* 7 Command Modules */}
        <nav aria-label="Command Centre Views">
          <div className="text-xs font-medium text-slate-400 mb-2">
            Command Modules
          </div>
          <ul className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {MODULES.map(({ id, label, Icon }) => {
              const active = activeModule === id;
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectModule(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      {/* Geospatial Export Actions */}
      <div className="hidden lg:block p-4 border-t border-slate-800 space-y-2">
        <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
          <Activity className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
          <span>GIS Data Exports (EPSG:4326)</span>
        </div>
        <button
          type="button"
          onClick={onExportGeoJson}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-200 bg-[#0D1526] border border-slate-800 rounded hover:border-cyan-500/50 transition-colors cursor-pointer"
        >
          <span>Download GeoJSON</span>
          <Download className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-200 bg-[#0D1526] border border-slate-800 rounded hover:border-cyan-500/50 transition-colors cursor-pointer"
        >
          <span>Download CSV Table</span>
          <Download className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
