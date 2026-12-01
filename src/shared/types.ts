export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export type DisasterType = 'CYCLONE_FLOOD' | 'SEISMIC_COLLAPSE' | 'WILDFIRE';

export type ModuleId =
  | 'mission'
  | 'map'
  | 'agents'
  | 'heatmap'
  | 'detection'
  | 'rescue'
  | 'report';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface BoundingBoxNormalized {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export type DetectionCategory =
  | 'collapsed_structure'
  | 'flooded_road'
  | 'damaged_bridge'
  | 'stranded_vehicle'
  | 'debris_blockage'
  | 'emergency_staging'
  | 'intact_shelter';

export interface DetectedObject {
  id: string;
  label: string;
  category: DetectionCategory;
  severity: SeverityLevel;
  confidence: number;
  bbox: BoundingBoxNormalized;
  worldCoords: GeoPoint;
  estimatedErrorMeters: number;
  withinTenMeterTarget: boolean;
  description: string;
  frameIndex?: number;
}

export interface UavTelemetry {
  centerLat: number;
  centerLng: number;
  altitudeM: number;
  fovDeg: number;
  headingDeg: number;
  pitchDeg: number;
  imageWidth: number;
  imageHeight: number;
  sensorName: string;
}

export interface GroundControlPoint {
  id: string;
  name: string;
  pixelX: number;
  pixelY: number;
  trueLat: number;
  trueLng: number;
  projectedLat?: number;
  projectedLng?: number;
  errorMeters?: number;
  withinTarget?: boolean;
}

export interface GeoreferenceAudit {
  gsdCmPerPx: number;
  footprintWidthM: number;
  footprintHeightM: number;
  rmseMeters: number;
  maxErrorMeters: number;
  targetMeters: number;
  passesTenMeterTarget: boolean;
  gcps: GroundControlPoint[];
}

export interface InfrastructureNode {
  id: string;
  name: string;
  type: 'hospital' | 'shelter' | 'helipad' | 'depot';
  lat: number;
  lng: number;
  capacity: number;
  available: number;
  status: 'OPERATIONAL' | 'CONSTRAINED' | 'OFFLINE';
  contactSector: string;
}

export interface AffectedZone {
  id: string;
  name: string;
  sectorCode: string;
  riskLevel: SeverityLevel;
  riskScore: number;
  populationAffected: number;
  structuralDamagePct: number;
  floodDepthM: number;
  roadObstructionPct: number;
  multiTemporalDeltaPct: number;
  coordinates: GeoPoint[];
  center: GeoPoint;
}

export interface RescueRoute {
  id: string;
  name: string;
  originName: string;
  destinationName: string;
  priority: SeverityLevel;
  status: 'CLEAR' | 'REROUTED' | 'BLOCKED';
  waypoints: GeoPoint[];
  distanceKm: number;
  etaMinutes: number;
  avoidsHazards: string[];
}

export interface RescueResource {
  id: string;
  callsign: string;
  type: 'SAR_HEAVY' | 'SWIFT_WATER' | 'TRAUMA_AMBULANCE' | 'MEDEVAC_HELI' | 'POWER_COMMS';
  quantityAvailable: number;
  unitLabel: string;
  baseLocation: string;
  assignedSectorId: string | null;
  status: 'READY' | 'DISPATCHED' | 'EN_ROUTE';
}

export interface RescueAllocation {
  sectorId: string;
  sectorName: string;
  priorityRank: number;
  resourceCallsign: string;
  resourceType: string;
  unitsAllocated: number;
  targetLocation: string;
  routeId: string;
  etaMinutes: number;
  rationale: string;
}

export type AgentNodeId =
  | 'ingest'
  | 'vision'
  | 'georef'
  | 'triage'
  | 'rescue'
  | 'synthesis';

export interface AgentMessage {
  id: string;
  from: AgentNodeId;
  to: AgentNodeId;
  timestamp: string;
  topic: string;
  summary: string;
  payloadMetrics: Record<string, string | number>;
  latencyMs: number;
  status: 'COMPLETED' | 'ACTIVE' | 'QUEUED';
}

export interface TemporalRiskPoint {
  timeLabel: string;
  criticalSectors: number;
  highRiskAreaKm2: number;
  passableRoutesPct: number;
}

export interface DisasterScenario {
  id: string;
  title: string;
  disasterType: DisasterType;
  region: string;
  timestampUtc: string;
  preImageryUrl: string;
  postImageryUrl: string;
  sampleUavUrl: string;
  uavTelemetry: UavTelemetry;
  summary: string;
  metrics: {
    affectedAreaKm2: number;
    structuresAssessed: number;
    criticalStructures: number;
    estimatedPopulationExposed: number;
    passAccuracyRmseM: number;
  };
  zones: AffectedZone[];
  detections: DetectedObject[];
  infrastructure: InfrastructureNode[];
  routes: RescueRoute[];
  gcps: GroundControlPoint[];
  resources: RescueResource[];
  temporalRiskSeries: TemporalRiskPoint[];
}

export interface IntelligenceReport {
  generatedAt: string;
  scenarioId: string;
  scenarioTitle: string;
  executiveSummary: string;
  damageClassification: Array<{
    category: string;
    count: number;
    severity: SeverityLevel;
    percentOfTotal: number;
  }>;
  georeferenceSummary: {
    rmseMeters: number;
    targetMeters: number;
    passed: boolean;
    gsdCmPerPx: number;
    gcpCount: number;
  };
  prioritizedActions: Array<{
    priority: number;
    sector: string;
    action: string;
    resource: string;
    etaMinutes: number;
  }>;
  recommendations: string[];
  modelUsed: string;
}

export interface DetectionAnalysisResponse {
  detections: DetectedObject[];
  georeferenceAudit: GeoreferenceAudit;
  summary: string;
  cached: boolean;
  processingMs: number;
  modelUsed: string;
}
