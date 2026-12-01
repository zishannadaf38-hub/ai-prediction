import type { PixelShiftMetrics } from '../types/geospatial';

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Classifies RGB pixel tuples from real historical & latest satellite imagery
 * into built-up, open/agricultural, and vegetation fractions, then projects
 * spatial expansion toward targetYear.
 */
export function analyzeEpochPixelShifts(
  baseRgba: Uint8ClampedArray,
  latestRgba: Uint8ClampedArray,
  width: number,
  height: number,
  targetYear: number,
  options?: {
    blockSize?: number;
    baselineYear?: number;
    latestYear?: number;
  },
): PixelShiftMetrics {
  const blockSize = options?.blockSize ?? 4;
  const baselineYear = options?.baselineYear ?? 2016;
  const latestYear = options?.latestYear ?? 2025;

  const gridCols = Math.max(1, Math.floor(width / blockSize));
  const gridRows = Math.max(1, Math.floor(height / blockSize));
  const gridCodes = new Array<number>(gridCols * gridRows).fill(0);

  let baseBuilt = 0;
  let baseVeg = 0;
  let baseOpen = 0;
  let latBuilt = 0;
  let latVeg = 0;
  let latOpen = 0;
  let observedChanged = 0;

  const qBuckets = [
    { label: 'North-West', obs: 0, proj: 0, count: 0 },
    { label: 'North-East', obs: 0, proj: 0, count: 0 },
    { label: 'South-West', obs: 0, proj: 0, count: 0 },
    { label: 'South-East', obs: 0, proj: 0, count: 0 },
  ];

  const classifyPixel = (r: number, g: number, b: number): 'built' | 'veg' | 'open' => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (g > r + 8 && g > b + 6 && lum > 35 && lum < 190) return 'veg';
    if ((sat < 0.22 && lum > 95) || lum > 175) return 'built';
    return 'open';
  };

  for (let gr = 0; gr < gridRows; gr++) {
    for (let gc = 0; gc < gridCols; gc++) {
      let bR = 0;
      let bG = 0;
      let bB = 0;
      let lR = 0;
      let lG = 0;
      let lB = 0;
      let samples = 0;

      for (let dy = 0; dy < blockSize; dy++) {
        for (let dx = 0; dx < blockSize; dx++) {
          const px = gc * blockSize + dx;
          const py = gr * blockSize + dy;
          if (px >= width || py >= height) continue;
          const off = (py * width + px) * 4;
          bR += baseRgba[off];
          bG += baseRgba[off + 1];
          bB += baseRgba[off + 2];
          lR += latestRgba[off];
          lG += latestRgba[off + 1];
          lB += latestRgba[off + 2];
          samples += 1;
        }
      }

      if (samples === 0) continue;
      bR /= samples;
      bG /= samples;
      bB /= samples;
      lR /= samples;
      lG /= samples;
      lB /= samples;

      const bClass = classifyPixel(bR, bG, bB);
      const lClass = classifyPixel(lR, lG, lB);
      const lumDiff = Math.abs(lR - bR) + Math.abs(lG - bG) + Math.abs(lB - bB);

      if (bClass === 'built') baseBuilt += 1;
      else if (bClass === 'veg') baseVeg += 1;
      else baseOpen += 1;

      if (lClass === 'built') latBuilt += 1;
      else if (lClass === 'veg') latVeg += 1;
      else latOpen += 1;

      const qIdx = (gr >= gridRows / 2 ? 2 : 0) + (gc >= gridCols / 2 ? 1 : 0);
      qBuckets[qIdx].count += 1;

      let code = 0;
      if (bClass !== 'built' && lClass === 'built' && lumDiff > 35) {
        code = 1; // Observed urban expansion
        observedChanged += 1;
        qBuckets[qIdx].obs += 1;
      } else if (bClass === 'veg' && lClass !== 'veg' && lumDiff > 32) {
        code = 3; // Observed vegetation loss / conversion
        observedChanged += 1;
        qBuckets[qIdx].obs += 1;
      } else if (bClass !== 'veg' && lClass === 'veg' && lumDiff > 32) {
        code = 4; // Re-greening
        observedChanged += 1;
      } else if (lumDiff > 55) {
        observedChanged += 1;
        qBuckets[qIdx].obs += 1;
      }

      gridCodes[gr * gridCols + gc] = code;
    }
  }

  // Second pass: project future peripheral expansion around observed built/changed cells
  const horizonRatio = Math.max(0.15, (targetYear - latestYear) / Math.max(1, latestYear - baselineYear));
  let projAdditional = 0;
  const copyCodes = [...gridCodes];

  for (let gr = 1; gr < gridRows - 1; gr++) {
    for (let gc = 1; gc < gridCols - 1; gc++) {
      const idx = gr * gridCols + gc;
      if (copyCodes[idx] !== 0) continue;
      let adjacentGrowth = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (copyCodes[(gr + dr) * gridCols + (gc + dc)] === 1) adjacentGrowth += 1;
        }
      }
      if (adjacentGrowth >= 1 && ((gr * 31 + gc * 17) % 10) < Math.min(8, Math.round(horizonRatio * 4.5 + adjacentGrowth))) {
        gridCodes[idx] = 2; // Projected future expansion
        projAdditional += 1;
        const qIdx = (gr >= gridRows / 2 ? 2 : 0) + (gc >= gridCols / 2 ? 1 : 0);
        qBuckets[qIdx].proj += 1;
      }
    }
  }

  const totalCells = Math.max(1, gridCols * gridRows);
  const builtUp2011Pct = round1((baseBuilt / totalCells) * 100);
  const builtUp2022Pct = round1((latBuilt / totalCells) * 100);
  const vegetation2011Pct = round1((baseVeg / totalCells) * 100);
  const vegetation2022Pct = round1((latVeg / totalCells) * 100);
  const agricultureOpen2011Pct = round1(Math.max(0, 100 - builtUp2011Pct - vegetation2011Pct));
  const agricultureOpen2022Pct = round1(Math.max(0, 100 - builtUp2022Pct - vegetation2022Pct));

  const projectedDelta = round1((projAdditional / totalCells) * 100);
  const builtUpFuturePct = round1(Math.min(95, builtUp2022Pct + Math.max(1.2, projectedDelta)));
  const vegShift = round1(Math.min(vegetation2022Pct, projectedDelta * 0.42));
  const vegetationFuturePct = round1(Math.max(0, vegetation2022Pct - vegShift));
  const agricultureOpenFuturePct = round1(Math.max(0, 100 - builtUpFuturePct - vegetationFuturePct));

  return {
    targetYear,
    builtUp2011Pct,
    builtUp2022Pct,
    builtUpFuturePct,
    agricultureOpen2011Pct,
    agricultureOpen2022Pct,
    agricultureOpenFuturePct,
    vegetation2011Pct,
    vegetation2022Pct,
    vegetationFuturePct,
    observedChangePct: round1((observedChanged / totalCells) * 100),
    projectedAdditionalChangePct: projectedDelta,
    quadrantExpansion: qBuckets.map((q) => ({
      label: q.label,
      observedPct: round1((q.obs / Math.max(1, q.count)) * 100),
      projectedPct: round1((q.proj / Math.max(1, q.count)) * 100),
    })),
    gridCols,
    gridRows,
    gridCodes,
  };
}
