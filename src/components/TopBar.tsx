import { Download } from 'lucide-react';
import type { ModuleId } from '../shared/types';

interface TopBarProps {
  activeModule: ModuleId;
  onSelectModule: (module: ModuleId) => void;
  onExportGeoJson: () => void;
}

const TOP_NAV_ITEMS: Array<{ id: ModuleId; label: string }> = [
  { id: 'mission', label: 'Command' },
  { id: 'map', label: 'Geospatial' },
  { id: 'detection', label: 'Detection Lab' },
  { id: 'report', label: 'SitRep' },
];

export function TopBar({
  activeModule,
  onSelectModule,
  onExportGeoJson,
}: TopBarProps) {
  return (
    <header className="no-print h-14 px-6 border-b border-slate-800 bg-[#060A14] flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single-element Brand Wordmark */}
      <button
        type="button"
        onClick={() => onSelectModule('mission')}
        className="font-display text-lg font-bold tracking-wide text-slate-100 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 text-left"
      >
        Vanguard EO
      </button>

      {/* Zone 2: 4 concise single-line navigation links */}
      <nav
        aria-label="Primary sections"
        className="hidden md:flex items-center gap-6 text-sm font-medium"
      >
        {TOP_NAV_ITEMS.map((item) => {
          const isActive = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectModule(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-cyan-400 text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-slate-100 hover:border-slate-700'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action button */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportGeoJson}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Export GeoJSON</span>
        </button>
      </div>
    </header>
  );
}
