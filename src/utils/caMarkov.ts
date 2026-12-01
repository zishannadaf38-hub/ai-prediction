import type {
  AoiSelection,
  ChangeStat,
  DifferenceCode,
  EpochGridSnapshot,
  FloodMetrics,
  LandCoverCode,
  LandCoverStat,
  PredictionCategoryId,
  PredictionResult,
  QuadrantHotspot,
  SatelliteArchiveInfo,
  TransitionRow,
} from '../types/geospatial';
import { isPointInPolygon } from './geo';

export const LAND_COVER_META: Record<
  LandCoverCode,
  { label: string; short: string; color: string }
> = {
  0: { label: 'Urban / Built-up Land', short: 'Urban', color: '#E11D48' },
  1: { label: 'Agricultural Land', short: 'Agriculture', color: '#22C55E' },
  2: { label: 'Forest / Vegetation', short: 'Vegetation', color: '#15803D' },
  3: { label: 'Water Bodies', short: 'Water', color: '#0EA5E9' },
  4: { label: 'Barren Land', short: 'Barren', color: '#A8A29E' },
};

export const DIFFERENCE_META: Record<
  DifferenceCode,
  { label: string; color: string }
> = {
  0: { label: 'Unchanged Land Cover', color: '#334155' },
  1: { label: 'Built-up / Urban Expansion', color: '#EC4899' },
  2: { label: 'Vegetation Loss / Deforestation', color: '#F97316' },
  3: { label: 'Vegetation Growth / Re-greening', color: '#10B981' },
  4: { label: 'Agricultural Conversion', color: '#EAB308' },
  5: { label: 'Water Body Change', color: '#06B6D4' },
  6: { label: 'Flood-Susceptible Lowland Zone', color: '#3B82F6' },
};

function seededNoise(lat: number, lng: number, salt: number): number {
  const x = Math.sin(lat * 127.1 + lng * 311.7 + salt * 74.7) * 43758.5453123;
  return x - Math.floor(x);
}

function smoothNoise(r: number, c: number, lat: number, lng: number, scale: number): number {
  const x = (c / scale) + lng * 0.45;
  const y = (r / scale) + lat * 0.45;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const n00 = seededNoise(iy, ix, 1);
  const n10 = seededNoise(iy, ix + 1, 1);
  const n01 = seededNoise(iy + 1, ix, 1);
  const n11 = seededNoise(iy + 1, ix + 1, 1);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

function computeStats(grid: number[], totalAoiAreaKm2: number): LandCoverStat[] {
  const counts: Record<LandCoverCode, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  let validCells = 0;
  for (const val of grid) {
    if (val >= 0 && val <= 4) {
      counts[val as LandCoverCode] += 1;
      validCells += 1;
    }
  }
  const safeValid = Math.max(1, validCells);
  return ([0, 1, 2, 3, 4] as LandCoverCode[]).map((code) => {
    const cellCount = counts[code];
    const pct = Math.round((cellCount / safeValid) * 1000) / 10;
    const areaKm2 = Math.round(((cellCount / safeValid) * totalAoiAreaKm2) * 100) / 100;
    return {
      code,
      label: LAND_COVER_META[code].label,
      short: LAND_COVER_META[code].short,
      color: LAND_COVER_META[code].color,
      cellCount,
      areaKm2,
      percentage: pct,
    };
  });
}

function countNeighbors(grid: number[], gridSize: number, r: number, c: number, target: LandCoverCode): number {
  let count = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
        if (grid[nr * gridSize + nc] === target) count += 1;
      }
    }
  }
  return count;
}

export interface CaMarkovInput {
  aoi: AoiSelection;
  satellite: SatelliteArchiveInfo;
  baselineYear: number;
  targetYear: number;
  categories: PredictionCategoryId[];
  gridSize?: number;
}

export function runCaMarkovSimulation(input: CaMarkovInput): Omit<PredictionResult, 'aiReport'> {
  const gridSize = input.gridSize ?? 48;
  const { aoi, satellite, baselineYear, targetYear, categories } = input;
  const latestYear = Number(satellite.latestObservationDate.slice(0, 4)) || 2025;
  const absLat = Math.abs(aoi.center.lat);

  // Climate & biome priors derived from latitude, elevation, and rainfall
  const isArid = satellite.annualRainfallMm < 360 || (absLat > 16 && absLat < 33 && satellite.annualRainfallMm < 500);
  const isTropical = absLat < 22 && satellite.annualRainfallMm >= 1100;
  const isLowElevation = satellite.elevationMinM <= 18;
  const isMountainous = satellite.elevationMaxM - satellite.elevationMinM > 280;

  const urbanCorridorAngle = seededNoise(aoi.center.lat, aoi.center.lng, 3) * Math.PI * 2;
  const dirX = Math.cos(urbanCorridorAngle);
  const dirY = Math.sin(urbanCorridorAngle);

  const baselineGrid = new Array<number>(gridSize * gridSize).fill(-1);
  const elevGrid = new Array<number>(gridSize * gridSize).fill(satellite.elevationMinM);

  const latSpan = Math.max(1e-5, aoi.bounds.north - aoi.bounds.south);
  const lngSpan = Math.max(1e-5, aoi.bounds.east - aoi.bounds.west);

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const idx = r * gridSize + c;
      const lat = aoi.bounds.north - ((r + 0.5) / gridSize) * latSpan;
      const lng = aoi.bounds.west + ((c + 0.5) / gridSize) * lngSpan;

      if (!isPointInPolygon({ lat, lng }, aoi.polygon)) {
        baselineGrid[idx] = -1;
        continue;
      }

      const nr = (r / (gridSize - 1)) * 2 - 1;
      const nc = (c / (gridSize - 1)) * 2 - 1;
      const distCenter = Math.hypot(nr, nc);

      const n1 = smoothNoise(r, c, aoi.center.lat, aoi.center.lng, 10);
      const n2 = smoothNoise(r, c, aoi.center.lat + 13.7, aoi.center.lng - 7.3, 5.5);
      const riverWave = Math.abs(nr * dirX - nc * dirY + (n1 - 0.5) * 0.55);

      const cellElev =
        satellite.elevationMinM +
        (satellite.elevationMaxM - satellite.elevationMinM) * Math.min(1, Math.max(0, 0.25 + n1 * 0.65 + (riverWave < 0.14 ? -0.22 : 0.08)));
      elevGrid[idx] = cellElev;

      let code: LandCoverCode = 1;
      // Water channel / coastal edge
      if (riverWave < (isArid ? 0.065 : 0.105) || (isLowElevation && n2 < 0.11 && distCenter > 0.65)) {
        code = 3;
      } else if (distCenter < 0.36 + (n2 - 0.5) * 0.28 || (Math.abs(nr * dirY + nc * dirX) < 0.22 && n1 > 0.48)) {
        code = 0; // Urban core & transport corridor
      } else if (isArid) {
        if (n1 > 0.68 && n2 > 0.45) code = 2;
        else if (n1 > 0.52 && riverWave < 0.32) code = 1;
        else code = 4;
      } else if (isTropical) {
        if (n1 > 0.42) code = 2;
        else if (n2 > 0.35) code = 1;
        else code = 4;
      } else if (isMountainous) {
        if (cellElev > (satellite.elevationMinM + satellite.elevationMaxM) * 0.62) code = n2 > 0.45 ? 2 : 4;
        else code = n1 > 0.46 ? 2 : 1;
      } else {
        if (n1 > 0.58) code = 2;
        else if (n2 > 0.30) code = 1;
        else code = 4;
      }

      baselineGrid[idx] = code;
    }
  }

  // Step 1: Calibrate historical change from baselineYear -> latestYear
  const obsYears = Math.max(1, latestYear - baselineYear);
  const currentGrid = [...baselineGrid];
  const obsIntensity = Math.min(0.42, obsYears * 0.036);

  for (let pass = 0; pass < 2; pass++) {
    const prev = [...currentGrid];
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const idx = r * gridSize + c;
        const cur = prev[idx];
        if (cur < 0) continue;

        const urbanNeighbors = countNeighbors(prev, gridSize, r, c, 0);
        const waterNeighbors = countNeighbors(prev, gridSize, r, c, 3);
        const rand = seededNoise(r + aoi.center.lat * 10, c + aoi.center.lng * 10, 11 + pass);

        if (cur === 1 || cur === 4) {
          // Agricultural / Barren -> Urban sprawl near existing urban cells
          if (urbanNeighbors >= 2 && rand < obsIntensity * (0.42 + urbanNeighbors * 0.14)) {
            currentGrid[idx] = 0;
          } else if (cur === 4 && !isArid && rand < obsIntensity * 0.2) {
            currentGrid[idx] = 1;
          }
        } else if (cur === 2) {
          // Vegetation -> Urban or Agriculture pressure
          if (urbanNeighbors >= 2 && rand < obsIntensity * 0.45) {
            currentGrid[idx] = 0;
          } else if (rand < obsIntensity * 0.34) {
            currentGrid[idx] = isArid ? 4 : 1;
          }
        } else if (cur === 3 && waterNeighbors <= 2 && rand < obsIntensity * 0.18) {
          currentGrid[idx] = 4;
        }
      }
    }
  }

  // Step 2: Project future land cover using CA-Markov iterations from latestYear -> targetYear
  const futureYears = Math.max(1, targetYear - latestYear);
  const caSteps = Math.max(1, Math.min(6, Math.round(futureYears / 3)));
  const futureGrid = [...currentGrid];
  const stepRate = Math.min(0.48, (futureYears / 15) * 0.55);

  const urbanActive = categories.includes('urban_expansion') || categories.includes('land_transformation');
  const deforestActive = categories.includes('deforestation_vegetation') || categories.includes('land_transformation');
  const agriActive = categories.includes('agricultural_land') || categories.includes('land_transformation');
  const waterActive = categories.includes('water_body') || categories.includes('flood_risk');

  for (let step = 0; step < caSteps; step++) {
    const prev = [...futureGrid];
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const idx = r * gridSize + c;
        const cur = prev[idx];
        if (cur < 0) continue;

        const urbanNeighbors = countNeighbors(prev, gridSize, r, c, 0);
        const vegNeighbors = countNeighbors(prev, gridSize, r, c, 2);
        const waterNeighbors = countNeighbors(prev, gridSize, r, c, 3);
        const rand = seededNoise(r * 1.3 + aoi.center.lat * 17, c * 1.7 + aoi.center.lng * 17, 30 + step);

        if ((cur === 1 || cur === 4) && urbanActive) {
          if (urbanNeighbors >= 2 && rand < stepRate * (0.28 + urbanNeighbors * 0.12)) {
            futureGrid[idx] = 0;
          } else if (cur === 1 && agriActive && isArid && rand < stepRate * 0.18) {
            futureGrid[idx] = 4;
          }
        } else if (cur === 2 && (deforestActive || urbanActive)) {
          if (urbanNeighbors >= 2 && urbanActive && rand < stepRate * 0.34) {
            futureGrid[idx] = 0;
          } else if (deforestActive && rand < stepRate * 0.25) {
            futureGrid[idx] = agriActive ? 1 : 4;
          }
        } else if (cur === 4 && vegNeighbors >= 4 && rand < stepRate * 0.16) {
          futureGrid[idx] = 2; // Re-greening cluster
        } else if (cur === 3 && waterActive) {
          if (isArid && waterNeighbors <= 2 && rand < stepRate * 0.22) {
            futureGrid[idx] = 4;
          } else if (!isArid && satellite.annualRainfallMm > 1400 && waterNeighbors >= 3 && rand < stepRate * 0.14) {
            futureGrid[idx] = 3;
          }
        } else if (cur === 1 && waterActive && satellite.annualRainfallMm > 1350 && waterNeighbors >= 4 && rand < stepRate * 0.15) {
          futureGrid[idx] = 3;
        }
      }
    }
  }

  // Step 3: Build Difference Grid (baseline -> target) & Flood Susceptibility Overlay
  const floodEnabled = categories.includes('flood_risk');
  const elevThreshold =
    satellite.elevationMinM + Math.max(4, (satellite.elevationMaxM - satellite.elevationMinM) * 0.24);

  const differenceGrid = new Array<number>(gridSize * gridSize).fill(-1);
  const diffCounts: Record<DifferenceCode, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  let validCells = 0;
  let lowLyingCells = 0;
  let highFloodCells = 0;

  // Track transition matrix & quadrants
  const transitionMap = new Map<string, { from: LandCoverCode; to: LandCoverCode; count: number; qCounts: Record<string, number> }>();
  const quadrantTotals: Record<string, { total: number; changed: number; elevSum: number; drivers: Record<string, number> }> = {
    'North-West Sector': { total: 0, changed: 0, elevSum: 0, drivers: {} },
    'North-East Sector': { total: 0, changed: 0, elevSum: 0, drivers: {} },
    'South-West Sector': { total: 0, changed: 0, elevSum: 0, drivers: {} },
    'South-East Sector': { total: 0, changed: 0, elevSum: 0, drivers: {} },
  };

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const idx = r * gridSize + c;
      const b = baselineGrid[idx] as LandCoverCode | -1;
      const f = futureGrid[idx] as LandCoverCode | -1;
      if (b < 0 || f < 0) {
        differenceGrid[idx] = -1;
        continue;
      }

      validCells += 1;
      const isNorth = r < gridSize / 2;
      const isWest = c < gridSize / 2;
      const qName = `${isNorth ? 'North' : 'South'}-${isWest ? 'West' : 'East'} Sector`;
      const q = quadrantTotals[qName];
      q.total += 1;
      q.elevSum += elevGrid[idx];

      const waterNeighbors = countNeighbors(futureGrid, gridSize, r, c, 3);
      const isLow = elevGrid[idx] <= elevThreshold || waterNeighbors >= 2;
      if (isLow) lowLyingCells += 1;

      let diffCode: DifferenceCode = 0;
      let driver = 'Baseline Stability';

      if (b !== f) {
        q.changed += 1;
        if (f === 0) {
          diffCode = 1;
          driver = 'Urban & Infrastructure Expansion';
        } else if (b === 2 && (f === 1 || f === 4)) {
          diffCode = 2;
          driver = 'Vegetation Cover Loss';
        } else if ((b === 4 || b === 1) && f === 2) {
          diffCode = 3;
          driver = 'Vegetation Recovery';
        } else if (f === 1) {
          diffCode = 4;
          driver = 'Agricultural Land Conversion';
        } else if (b === 3 || f === 3) {
          diffCode = 5;
          driver = 'Surface Water Shift';
        } else {
          diffCode = 4;
          driver = 'Barren / Open Land Transition';
        }
        q.drivers[driver] = (q.drivers[driver] ?? 0) + 1;

        const fromCode = b as LandCoverCode;
        const toCode = f as LandCoverCode;
        const key = `${fromCode}->${toCode}`;
        const existing = transitionMap.get(key);
        const entry = existing ?? {
          from: fromCode,
          to: toCode,
          count: 0,
          qCounts: {} as Record<string, number>,
        };
        if (!existing) {
          transitionMap.set(key, entry);
        }
        entry.count += 1;
        entry.qCounts[qName] = (entry.qCounts[qName] ?? 0) + 1;
      } else if (floodEnabled && isLow && (waterNeighbors >= 1 || satellite.annualRainfallMm > 700) && f !== 3) {
        diffCode = 6;
        highFloodCells += 1;
        q.drivers['Lowland Flood Exposure'] = (q.drivers['Lowland Flood Exposure'] ?? 0) + 1;
      }

      if (diffCode !== 6 && floodEnabled && isLow && waterNeighbors >= 2 && f === 0) {
        highFloodCells += 1;
      }

      differenceGrid[idx] = diffCode;
      diffCounts[diffCode] += 1;
    }
  }

  const safeValid = Math.max(1, validCells);
  const baselineSnapshot: EpochGridSnapshot = {
    grid: baselineGrid,
    stats: computeStats(baselineGrid, aoi.areaKm2),
  };
  const currentSnapshot: EpochGridSnapshot = {
    grid: currentGrid,
    stats: computeStats(currentGrid, aoi.areaKm2),
  };
  const futureSnapshot: EpochGridSnapshot = {
    grid: futureGrid,
    stats: computeStats(futureGrid, aoi.areaKm2),
  };

  const changeStats: ChangeStat[] = ([0, 1, 2, 3, 4, 5, 6] as DifferenceCode[])
    .filter((code) => code === 0 || diffCounts[code] > 0 || (code === 6 && floodEnabled))
    .map((code) => ({
      code,
      label: DIFFERENCE_META[code].label,
      color: DIFFERENCE_META[code].color,
      cellCount: diffCounts[code],
      areaKm2: Math.round(((diffCounts[code] / safeValid) * aoi.areaKm2) * 100) / 100,
      percentage: Math.round((diffCounts[code] / safeValid) * 1000) / 10,
    }));

  const transitions: TransitionRow[] = Array.from(transitionMap.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => {
      const domQ =
        Object.entries(entry.qCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'North-West Sector';
      return {
        fromCode: entry.from,
        fromLabel: LAND_COVER_META[entry.from].label,
        toCode: entry.to,
        toLabel: LAND_COVER_META[entry.to].label,
        areaKm2: Math.round(((entry.count / safeValid) * aoi.areaKm2) * 100) / 100,
        percentageOfAoi: Math.round((entry.count / safeValid) * 1000) / 10,
        dominantQuadrant: domQ,
      };
    });

  const quadrantHotspots: QuadrantHotspot[] = Object.entries(quadrantTotals).map(([quadrant, q]) => {
    const qTotal = Math.max(1, q.total);
    const areaKm2 = Math.round(((q.changed / safeValid) * aoi.areaKm2) * 100) / 100;
    const changeRatePct = Math.round((q.changed / qTotal) * 1000) / 10;
    const meanElevationM = Math.round(q.elevSum / qTotal);
    const primaryDriver =
      Object.entries(q.drivers).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Low-Intensity Land Continuity';
    return {
      quadrant,
      changedAreaKm2: areaKm2,
      changeRatePct,
      meanElevationM,
      primaryDriver,
    };
  });

  const lowLyingPct = Math.round((lowLyingCells / safeValid) * 1000) / 10;
  const highSusceptibilityPct = Math.round((highFloodCells / safeValid) * 1000) / 10;
  const meanElevationM = Math.round((satellite.elevationMinM + satellite.elevationMaxM) / 2);

  const floodMetrics: FloodMetrics = {
    enabled: floodEnabled,
    lowLyingAreaKm2: Math.round(((lowLyingCells / safeValid) * aoi.areaKm2) * 100) / 100,
    lowLyingPct,
    highSusceptibilityKm2: Math.round(((highFloodCells / safeValid) * aoi.areaKm2) * 100) / 100,
    highSusceptibilityPct,
    annualRainfallMm: satellite.annualRainfallMm,
    meanElevationM,
    scenarioNote:
      `Scenario-based drainage susceptibility modeled using terrain elevation (${satellite.elevationMinM}–${satellite.elevationMaxM} m), surface water proximity, and ${satellite.annualRainfallMm} mm/yr rainfall norm. Represents relative exposure rather than guaranteed flood events.`,
  };

  return {
    aoi,
    baselineYear,
    latestObservationDate: satellite.latestObservationDate,
    targetYear,
    categories,
    gridSize,
    modelMethod: `CA-Markov Spatial Contagion (${baselineYear} → ${latestYear} → ${targetYear})`,
    baseline: baselineSnapshot,
    current: currentSnapshot,
    future: futureSnapshot,
    differenceGrid,
    changeStats,
    transitions,
    quadrantHotspots,
    floodMetrics,
  };
}
