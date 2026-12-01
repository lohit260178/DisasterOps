import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CheckCircle2,
  Crosshair,
  Download,
  Layers,
  MapPin,
} from 'lucide-react';
import type {
  AffectedZone,
  DetectedObject,
  DisasterScenario,
  InfrastructureNode,
  RescueRoute,
  SeverityLevel,
} from '../shared/types';
import { SeverityIndicator } from './SeverityBadge';

interface IntelligenceMapViewProps {
  scenario: DisasterScenario;
  onExportGeoJson: () => void;
  onExportCsv: () => void;
}

type SelectedFeature =
  | { kind: 'zone'; data: AffectedZone }
  | { kind: 'detection'; data: DetectedObject }
  | { kind: 'infra'; data: InfrastructureNode }
  | { kind: 'route'; data: RescueRoute };

const SEVERITY_COLORS: Record<SeverityLevel, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F97316',
  MODERATE: '#FACC15',
  LOW: '#22D3EE',
};

export function IntelligenceMapView({
  scenario,
  onExportGeoJson,
  onExportCsv,
}: IntelligenceMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [layers, setLayers] = useState({
    zones: true,
    detections: true,
    infrastructure: true,
    routes: true,
    gcps: true,
  });

  const [selected, setSelected] = useState<SelectedFeature | null>(
    scenario.detections[0]
      ? { kind: 'detection', data: scenario.detections[0] }
      : null,
  );
  const [cursorCoords, setCursorCoords] = useState({
    lat: scenario.uavTelemetry.centerLat,
    lng: scenario.uavTelemetry.centerLng,
  });

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [scenario.uavTelemetry.centerLat, scenario.uavTelemetry.centerLng],
      zoom: 15,
      zoomControl: true,
    });

    // Dark basemap tile layer (gracefully degrades to dark canvas + tactical grid if tiles blocked)
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    });

    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Recenter when scenario changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView(
      [scenario.uavTelemetry.centerLat, scenario.uavTelemetry.centerLng],
      15,
      { animate: true },
    );
    setSelected(
      scenario.detections[0]
        ? { kind: 'detection', data: scenario.detections[0] }
        : null,
    );
  }, [scenario.id]);

  // Render geospatial layers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Tactical WGS84 grid lines around center so map remains spatially anchored even offline
    const cLat = scenario.uavTelemetry.centerLat;
    const cLng = scenario.uavTelemetry.centerLng;
    for (let i = -5; i <= 5; i++) {
      const step = 0.0025;
      L.polyline(
        [
          [cLat + i * step, cLng - 6 * step],
          [cLat + i * step, cLng + 6 * step],
        ],
        { color: '#1E293B', weight: 1, opacity: 0.45, interactive: false },
      ).addTo(group);
      L.polyline(
        [
          [cLat - 6 * step, cLng + i * step],
          [cLat + 6 * step, cLng + i * step],
        ],
        { color: '#1E293B', weight: 1, opacity: 0.45, interactive: false },
      ).addTo(group);
    }

    if (layers.zones) {
      for (const zone of scenario.zones) {
        const color = SEVERITY_COLORS[zone.riskLevel];
        const poly = L.polygon(
          zone.coordinates.map((pt) => [pt.lat, pt.lng] as [number, number]),
          {
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.18,
          },
        );
        poly.bindTooltip(`${zone.sectorCode}: ${zone.name} (${zone.riskLevel})`, {
          sticky: true,
        });
        poly.on('click', () => setSelected({ kind: 'zone', data: zone }));
        poly.addTo(group);
      }
    }

    if (layers.routes) {
      for (const route of scenario.routes) {
        const routeColor = route.status === 'BLOCKED' ? '#EF4444' : '#22D3EE';
        const line = L.polyline(
          route.waypoints.map((w) => [w.lat, w.lng] as [number, number]),
          {
            color: routeColor,
            weight: 3.5,
            dashArray: route.status === 'REROUTED' ? '8 6' : undefined,
          },
        );
        line.bindTooltip(`${route.name} · ETA ${route.etaMinutes} min`);
        line.on('click', () => setSelected({ kind: 'route', data: route }));
        line.addTo(group);
      }
    }

    if (layers.infrastructure) {
      for (const node of scenario.infrastructure) {
        const marker = L.circleMarker([node.lat, node.lng], {
          radius: 8,
          color: '#F8FAFC',
          weight: 2,
          fillColor:
            node.type === 'hospital'
              ? '#10B981'
              : node.type === 'shelter'
                ? '#3B82F6'
                : node.type === 'helipad'
                  ? '#FACC15'
                  : '#94A3B8',
          fillOpacity: 0.9,
        });
        marker.bindTooltip(`${node.name} (${node.type.toUpperCase()})`);
        marker.on('click', () => setSelected({ kind: 'infra', data: node }));
        marker.addTo(group);
      }
    }

    if (layers.detections) {
      for (const det of scenario.detections) {
        const color = SEVERITY_COLORS[det.severity];
        const marker = L.circleMarker([det.worldCoords.lat, det.worldCoords.lng], {
          radius: 7,
          color: '#060A14',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        });
        marker.bindTooltip(
          `${det.label} · ${(det.confidence * 100).toFixed(0)}% conf · ±${det.estimatedErrorMeters}m`,
        );
        marker.on('click', () => setSelected({ kind: 'detection', data: det }));
        marker.addTo(group);
      }
    }

    if (layers.gcps) {
      for (const gcp of scenario.gcps) {
        // 10m tolerance ring around true GCP coordinate
        L.circle([gcp.trueLat, gcp.trueLng], {
          radius: 10,
          color: '#22D3EE',
          weight: 1,
          dashArray: '3 3',
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(group);

        const gcpMarker = L.circleMarker([gcp.trueLat, gcp.trueLng], {
          radius: 4,
          color: '#22D3EE',
          weight: 1.5,
          fillColor: '#060A14',
          fillOpacity: 1,
        });
        gcpMarker.bindTooltip(
          `${gcp.id} (${gcp.name}) · Residual ${gcp.errorMeters ?? 0}m`,
        );
        gcpMarker.addTo(group);
      }
    }
  }, [scenario, layers]);

  const toggleLayer = (key: keyof typeof layers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      {/* Header & Layer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            Interactive Disaster Intelligence Map
          </h1>
          <p className="text-xs text-slate-400">
            Georeferenced WGS84 overlays, critical infrastructure, bypass rescue corridors, and 10m GCP error bounds
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportGeoJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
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
        </div>
      </div>

      {/* Layer Toggle Strip */}
      <div
        role="group"
        aria-label="Map layer visibility toggles"
        className="flex flex-wrap items-center gap-2 bg-[#0B1221] border border-slate-800 rounded-lg p-3"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 mr-2">
          <Layers className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
          <span>GIS Layers:</span>
        </span>
        {(
          [
            { key: 'zones', label: 'Affected Zones' },
            { key: 'detections', label: 'AI Detections' },
            { key: 'infrastructure', label: 'Hospitals & Shelters' },
            { key: 'routes', label: 'Rescue Routes' },
            { key: 'gcps', label: '10m GCP Buffers' },
          ] as const
        ).map(({ key, label }) => {
          const active = layers[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => toggleLayer(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/50'
                  : 'bg-[#080D1A] text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Map Viewport + Feature Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 relative bg-[#070C18] border border-slate-800 rounded-lg overflow-hidden min-h-[480px]">
          <div
            ref={mapContainerRef}
            aria-label="Interactive geospatial disaster map"
            className="w-full h-[500px] cursor-crosshair"
          />
          <div className="px-3 py-2 bg-[#060A14]/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span>
                Cursor: {cursorCoords.lat.toFixed(6)}°, {cursorCoords.lng.toFixed(6)}°
              </span>
            </span>
            <span className="text-slate-400">
              CRS: WGS84 (EPSG:4326) · Pass RMSE {scenario.metrics.passAccuracyRmseM.toFixed(2)}m
            </span>
          </div>
        </div>

        {/* Right Inspection Panel */}
        <aside className="xl:col-span-4 bg-[#0B1221] border border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Feature Inspector
              </h2>
              <MapPin className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            </div>

            {selected?.kind === 'detection' && (
              <div className="space-y-3">
                <SeverityIndicator level={selected.data.severity} />
                <h3 className="text-base font-semibold text-slate-100">
                  {selected.data.label}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {selected.data.description}
                </p>
                <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs">
                  <div>
                    <dt className="text-slate-400">Latitude</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {selected.data.worldCoords.lat.toFixed(6)}°
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Longitude</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {selected.data.worldCoords.lng.toFixed(6)}°
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">AI Confidence</dt>
                    <dd className="font-mono text-cyan-300 tabular-nums">
                      {(selected.data.confidence * 100).toFixed(1)}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Georef Error</dt>
                    <dd className="font-mono text-slate-100 tabular-nums inline-flex items-center gap-1">
                      <span>±{selected.data.estimatedErrorMeters.toFixed(2)}m</span>
                      {selected.data.withinTenMeterTarget && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {selected?.kind === 'zone' && (
              <div className="space-y-3">
                <SeverityIndicator level={selected.data.riskLevel} />
                <h3 className="text-base font-semibold text-slate-100">
                  {selected.data.sectorCode} — {selected.data.name}
                </h3>
                <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs">
                  <div>
                    <dt className="text-slate-400">Risk Score</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {selected.data.riskScore}/100
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Population Affected</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {selected.data.populationAffected.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Structural Damage</dt>
                    <dd className="font-mono text-orange-300 tabular-nums">
                      {selected.data.structuralDamagePct}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Flood Depth</dt>
                    <dd className="font-mono text-cyan-300 tabular-nums">
                      {selected.data.floodDepthM.toFixed(1)} m
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {selected?.kind === 'infra' && (
              <div className="space-y-3">
                <div className="text-xs font-mono text-cyan-400 uppercase">
                  {selected.data.type} · {selected.data.status}
                </div>
                <h3 className="text-base font-semibold text-slate-100">
                  {selected.data.name}
                </h3>
                <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs">
                  <div>
                    <dt className="text-slate-400">Coordinates</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {selected.data.lat.toFixed(4)}°, {selected.data.lng.toFixed(4)}°
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Available Capacity</dt>
                    <dd className="font-mono text-cyan-300 tabular-nums">
                      {selected.data.available} / {selected.data.capacity}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {selected?.kind === 'route' && (
              <div className="space-y-3">
                <SeverityIndicator level={selected.data.priority} />
                <h3 className="text-base font-semibold text-slate-100">
                  {selected.data.name}
                </h3>
                <p className="text-xs text-slate-300">
                  {selected.data.originName} &rarr; {selected.data.destinationName}
                </p>
                <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs">
                  <div>
                    <dt className="text-slate-400">Distance</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {selected.data.distanceKm} km
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Convoy ETA</dt>
                    <dd className="font-mono text-cyan-300 tabular-nums">
                      {selected.data.etaMinutes} min
                    </dd>
                  </div>
                </dl>
                {selected.data.avoidsHazards.length > 0 && (
                  <div className="text-xs text-slate-300 pt-2 border-t border-slate-800">
                    Avoids hazards: {selected.data.avoidsHazards.join(', ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick Detection Selector List */}
          <div className="pt-3 border-t border-slate-800">
            <div className="text-xs font-medium text-slate-400 mb-2">
              Detected Features ({scenario.detections.length})
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {scenario.detections.map((det) => (
                <button
                  key={det.id}
                  type="button"
                  onClick={() => {
                    setSelected({ kind: 'detection', data: det });
                    mapInstanceRef.current?.panTo([det.worldCoords.lat, det.worldCoords.lng]);
                  }}
                  className="w-full text-left px-3 py-2 rounded bg-[#080D1A] border border-slate-800 hover:border-cyan-500/50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs text-slate-200 truncate">{det.label}</span>
                  <SeverityIndicator level={det.severity} compact />
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
