export interface LatLng {
  lat: number;
  lng: number;
}

export interface BoundingBox {
  north: number;
  south: number;
  east: number;
  west: number;
}

export type WorkflowPage = 'landing' | 'explorer' | 'configure' | 'results' | 'impact';

export type MapLayerMode = 'hybrid' | 'satellite' | 'roadmap' | 'terrain';

export type DrawToolMode = 'click' | 'polygon' | 'rectangle';

export type SelectionMode = 'click' | 'search' | 'polygon' | 'rectangle';

export interface AoiSelection {
  name: string;
  country: string;
  region: string;
  center: LatLng;
  bounds: BoundingBox;
  polygon: LatLng[];
  areaKm2: number;
  mode: SelectionMode;
  spanKm?: number;
}

export interface GeocodeSearchCandidate {
  name: string;
  displayName: string;
  country: string;
  region: string;
  lat: number;
  lng: number;
  bounds?: BoundingBox;
}

export interface SatelliteArchiveInfo {
  dataStatus: 'READY' | 'LIMITED';
  latestObservationDate: string;
  cloudCoverPct: number;
  elevationMinM: number;
  elevationMaxM: number;
  annualRainfallMm: number;
  availableBaselineYears: number[];
  dataSources: string[];
  biomeHint: string;
}

export type PredictionCategoryId =
  | 'deforestation_vegetation'
  | 'flood_risk'
  | 'water_body'
  | 'land_transformation'
  | 'urban_expansion'
  | 'agricultural_land';

export type LandCoverCode = 0 | 1 | 2 | 3 | 4;

export type DifferenceCode = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface LandCoverStat {
  code: LandCoverCode;
  label: string;
  short: string;
  color: string;
  cellCount: number;
  areaKm2: number;
  percentage: number;
}

export interface ChangeStat {
  code: DifferenceCode;
  label: string;
  color: string;
  cellCount: number;
  areaKm2: number;
  percentage: number;
}

export interface TransitionRow {
  fromCode: LandCoverCode;
  fromLabel: string;
  toCode: LandCoverCode;
  toLabel: string;
  areaKm2: number;
  percentageOfAoi: number;
  dominantQuadrant: string;
}

export interface QuadrantHotspot {
  quadrant: string;
  changedAreaKm2: number;
  changeRatePct: number;
  meanElevationM: number;
  primaryDriver: string;
}

export interface FloodMetrics {
  enabled: boolean;
  lowLyingAreaKm2: number;
  lowLyingPct: number;
  highSusceptibilityKm2: number;
  highSusceptibilityPct: number;
  annualRainfallMm: number;
  meanElevationM: number;
  scenarioNote: string;
}

export interface ImpactFactor {
  title: string;
  severity: 'High' | 'Moderate' | 'Low';
  detail: string;
}

export interface AttentionZone {
  zone: string;
  metric: string;
  issue: string;
}

export interface AiImpactReport {
  status: 'ok' | 'error';
  errorMessage?: string;
  locationAlertBullets: string[];
  environmentalImpactSummary: string;
  impactFactors: ImpactFactor[];
  areasRequiringAttention: AttentionZone[];
  sustainablePlanningActions: string[];
  environmentalProtectionRecommendations: string[];
}

export interface EpochGridSnapshot {
  grid: number[];
  stats: LandCoverStat[];
}

export interface PredictionResult {
  aoi: AoiSelection;
  baselineYear: number;
  latestObservationDate: string;
  targetYear: number;
  categories: PredictionCategoryId[];
  gridSize: number;
  modelMethod: string;
  baseline: EpochGridSnapshot;
  current: EpochGridSnapshot;
  future: EpochGridSnapshot;
  differenceGrid: number[];
  changeStats: ChangeStat[];
  transitions: TransitionRow[];
  quadrantHotspots: QuadrantHotspot[];
  floodMetrics: FloodMetrics;
  aiReport: AiImpactReport;
}

export interface WaybackPairInfo {
  baselineReleaseId: string;
  latestReleaseId: string;
  baselineYearLabel: string;
  latestYearLabel: string;
  baselineDate: string;
  latestDate: string;
  attribution: string;
  z: number;
  originX: number;
  originY: number;
  gridCols: number;
  gridRows: number;
  cropFrac: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export interface PixelShiftMetrics {
  targetYear: number;
  builtUp2011Pct: number;
  builtUp2022Pct: number;
  builtUpFuturePct: number;
  agricultureOpen2011Pct: number;
  agricultureOpen2022Pct: number;
  agricultureOpenFuturePct: number;
  vegetation2011Pct: number;
  vegetation2022Pct: number;
  vegetationFuturePct: number;
  observedChangePct: number;
  projectedAdditionalChangePct: number;
  quadrantExpansion: Array<{
    label: string;
    observedPct: number;
    projectedPct: number;
  }>;
  gridCols: number;
  gridRows: number;
  gridCodes: number[];
}

export interface ImageryForecastReport {
  status: 'ok' | 'error';
  errorMessage?: string;
  targetYear: number;
  observed2011To2022Summary: string;
  predictedFutureSummary: string;
  keyDrivers: string[];
  hotspotZones: string[];
  recommendations: string[];
}
