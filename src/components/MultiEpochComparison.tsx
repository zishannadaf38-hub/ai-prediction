import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Layers, Loader2, RefreshCw, Satellite, SlidersHorizontal } from 'lucide-react';
import type {
  AoiSelection,
  ImageryForecastReport,
  PixelShiftMetrics,
  WaybackPairInfo,
} from '../types/geospatial';
import { analyzeEpochPixelShifts } from '../utils/pixelAnalyzer';

interface MultiEpochComparisonProps {
  aoi: AoiSelection;
  baselineYear?: number;
  defaultTargetYear?: number;
}

const TARGET_YEARS = Array.from({ length: 15 }, (_, i) => 2026 + i);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load tile: ${src}`));
    img.src = src;
  });
}

async function stitchWaybackCanvas(
  pair: WaybackPairInfo,
  releaseId: string,
  sizePx = 576,
): Promise<HTMLCanvasElement> {
  const full = document.createElement('canvas');
  full.width = pair.gridCols * 256;
  full.height = pair.gridRows * 256;
  const ctx = full.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const tasks: Promise<void>[] = [];
  for (let r = 0; r < pair.gridRows; r++) {
    for (let c = 0; c < pair.gridCols; c++) {
      const tx = pair.originX + c;
      const ty = pair.originY + r;
      const url = `/api/satellite/wayback-tile/${releaseId}/${pair.z}/${ty}/${tx}`;
      tasks.push(
        loadImage(url).then((img) => {
          ctx.drawImage(img, c * 256, r * 256, 256, 256);
        }),
      );
    }
  }
  await Promise.all(tasks);

  const { x, y, w, h } = pair.cropFrac;
  const span = Math.max(w, h, 0.42);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const sx = Math.max(0, Math.min(1 - span, cx - span / 2));
  const sy = Math.max(0, Math.min(1 - span, cy - span / 2));

  const cropX = Math.round(sx * full.width);
  const cropY = Math.round(sy * full.height);
  const cropSize = Math.max(128, Math.round(span * full.width));

  const out = document.createElement('canvas');
  out.width = sizePx;
  out.height = sizePx;
  const outCtx = out.getContext('2d');
  if (!outCtx) throw new Error('Canvas 2D context unavailable.');
  outCtx.drawImage(full, cropX, cropY, cropSize, cropSize, 0, 0, sizePx, sizePx);
  return out;
}

export function MultiEpochComparison({
  aoi,
  baselineYear = 2018,
  defaultTargetYear = 2032,
}: MultiEpochComparisonProps) {
  const [targetYear, setTargetYear] = useState(defaultTargetYear);
  const [viewMode, setViewMode] = useState<'trio' | 'split'>('trio');
  const [futureOverlayMode, setFutureOverlayMode] = useState<'projected' | 'changemap'>('projected');
  const [splitPair, setSplitPair] = useState<'base_vs_latest' | 'latest_vs_future' | 'base_vs_future'>(
    'base_vs_future',
  );
  const [wipePos, setWipePos] = useState(50);

  const [pairInfo, setPairInfo] = useState<WaybackPairInfo | null>(null);
  const [loadingTiles, setLoadingTiles] = useState(true);
  const [tileError, setTileError] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<PixelShiftMetrics | null>(null);
  const [baseImgUrl, setBaseImgUrl] = useState('');
  const [latestImgUrl, setLatestImgUrl] = useState('');
  const [projectedImgUrl, setProjectedImgUrl] = useState('');
  const [changeImgUrl, setChangeImgUrl] = useState('');
  const [combinedB64, setCombinedB64] = useState('');

  const [visionReport, setVisionReport] = useState<ImageryForecastReport | null>(null);
  const [loadingVision, setLoadingVision] = useState(false);
  const [visionRetryCount, setVisionRetryCount] = useState(0);

  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasKey, setCanvasKey] = useState('');

  useEffect(() => {
    setTargetYear(defaultTargetYear);
  }, [defaultTargetYear]);

  // 1. Fetch Wayback release pair & stitch tiles
  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();

    async function loadPair() {
      setLoadingTiles(true);
      setTileError(null);
      setVisionReport(null);
      setMetrics(null);
      setBaseImgUrl('');
      setLatestImgUrl('');
      setProjectedImgUrl('');
      setChangeImgUrl('');

      try {
        const qs = new URLSearchParams({
          lat: String(aoi.center.lat),
          lng: String(aoi.center.lng),
          north: String(aoi.bounds.north),
          south: String(aoi.bounds.south),
          east: String(aoi.bounds.east),
          west: String(aoi.bounds.west),
          baselineYear: String(baselineYear),
        });
        const resp = await fetch(`/api/satellite/wayback-pair?${qs.toString()}`, {
          signal: ctrl.signal,
        });
        if (!resp.ok) {
          throw new Error('Could not resolve historical satellite archive for this location.');
        }
        const info = (await resp.json()) as WaybackPairInfo;
        if (!active) return;

        const [baseCanvas, latestCanvas] = await Promise.all([
          stitchWaybackCanvas(info, info.baselineReleaseId, 576),
          stitchWaybackCanvas(info, info.latestReleaseId, 576),
        ]);
        if (!active) return;

        baseCanvasRef.current = baseCanvas;
        latestCanvasRef.current = latestCanvas;
        setPairInfo(info);
        setBaseImgUrl(baseCanvas.toDataURL('image/jpeg', 0.92));
        setLatestImgUrl(latestCanvas.toDataURL('image/jpeg', 0.92));

        const combined = document.createElement('canvas');
        combined.width = 640;
        combined.height = 320;
        const cctx = combined.getContext('2d');
        if (cctx) {
          cctx.drawImage(baseCanvas, 0, 0, 320, 320);
          cctx.drawImage(latestCanvas, 320, 0, 320, 320);
          setCombinedB64(combined.toDataURL('image/jpeg', 0.85));
        }

        setCanvasKey(
          `${aoi.center.lat.toFixed(4)}_${aoi.center.lng.toFixed(4)}_${info.baselineReleaseId}_${info.latestReleaseId}`,
        );
      } catch (err) {
        if (active && !(err instanceof DOMException && err.name === 'AbortError')) {
          setTileError(
            err instanceof Error
              ? err.message
              : 'Unable to fetch multi-epoch satellite tiles for this location.',
          );
        }
      } finally {
        if (active) setLoadingTiles(false);
      }
    }

    void loadPair();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [
    aoi.center.lat,
    aoi.center.lng,
    aoi.bounds.north,
    aoi.bounds.south,
    aoi.bounds.east,
    aoi.bounds.west,
    baselineYear,
  ]);

  // 2. Analyze RGB pixel shifts & render projected / change canvases
  useEffect(() => {
    const baseCanvas = baseCanvasRef.current;
    const latestCanvas = latestCanvasRef.current;
    if (!baseCanvas || !latestCanvas || !pairInfo || !canvasKey) return;

    const bSmall = document.createElement('canvas');
    bSmall.width = 288;
    bSmall.height = 288;
    const bCtx = bSmall.getContext('2d');

    const lSmall = document.createElement('canvas');
    lSmall.width = 288;
    lSmall.height = 288;
    const lCtx = lSmall.getContext('2d');

    if (!bCtx || !lCtx) return;
    bCtx.drawImage(baseCanvas, 0, 0, 288, 288);
    lCtx.drawImage(latestCanvas, 0, 0, 288, 288);

    const bData = bCtx.getImageData(0, 0, 288, 288).data;
    const lData = lCtx.getImageData(0, 0, 288, 288).data;
    const bYr = Number(pairInfo.baselineYearLabel) || baselineYear;
    const lYr = Number(pairInfo.latestYearLabel) || 2025;

    const analyzed = analyzeEpochPixelShifts(bData, lData, 288, 288, targetYear, {
      blockSize: 4,
      baselineYear: bYr,
      latestYear: lYr,
    });
    setMetrics(analyzed);

    const w = latestCanvas.width;
    const h = latestCanvas.height;
    const cellW = w / analyzed.gridCols;
    const cellH = h / analyzed.gridRows;

    // Projected visual overlay
    const projCanvas = document.createElement('canvas');
    projCanvas.width = w;
    projCanvas.height = h;
    const pCtx = projCanvas.getContext('2d');
    if (pCtx) {
      pCtx.drawImage(latestCanvas, 0, 0, w, h);
      for (let r = 0; r < analyzed.gridRows; r++) {
        for (let c = 0; c < analyzed.gridCols; c++) {
          const code = analyzed.gridCodes[r * analyzed.gridCols + c];
          const x = c * cellW;
          const y = r * cellH;
          if (code === 2) {
            pCtx.fillStyle = 'rgba(203, 213, 225, 0.45)';
            pCtx.fillRect(x, y, cellW, cellH);
            pCtx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
            pCtx.lineWidth = 1;
            pCtx.strokeRect(x, y, cellW, cellH);
          } else if (code === 1) {
            pCtx.fillStyle = 'rgba(236, 72, 153, 0.14)';
            pCtx.fillRect(x, y, cellW, cellH);
          }
        }
      }
      setProjectedImgUrl(projCanvas.toDataURL('image/jpeg', 0.92));
    }

    // Change-map visual overlay
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = w;
    diffCanvas.height = h;
    const dCtx = diffCanvas.getContext('2d');
    if (dCtx) {
      dCtx.drawImage(latestCanvas, 0, 0, w, h);
      dCtx.fillStyle = 'rgba(6, 11, 22, 0.42)';
      dCtx.fillRect(0, 0, w, h);
      for (let r = 0; r < analyzed.gridRows; r++) {
        for (let c = 0; c < analyzed.gridCols; c++) {
          const code = analyzed.gridCodes[r * analyzed.gridCols + c];
          if (code === 0) continue;
          const x = c * cellW;
          const y = r * cellH;
          if (code === 1) dCtx.fillStyle = 'rgba(239, 68, 68, 0.72)';
          else if (code === 2) dCtx.fillStyle = 'rgba(56, 189, 248, 0.78)';
          else if (code === 3) dCtx.fillStyle = 'rgba(245, 158, 11, 0.65)';
          else if (code === 4) dCtx.fillStyle = 'rgba(16, 185, 129, 0.65)';
          dCtx.fillRect(x, y, cellW, cellH);
        }
      }
      setChangeImgUrl(diffCanvas.toDataURL('image/jpeg', 0.92));
    }
  }, [canvasKey, pairInfo, targetYear, baselineYear]);

  // 3. Call Gemini multimodal forecast endpoint
  useEffect(() => {
    if (!metrics || !combinedB64 || !pairInfo) return;
    let active = true;
    const ctrl = new AbortController();

    async function fetchVision() {
      setLoadingVision(true);
      try {
        const resp = await fetch('/api/predict/imagery-forecast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            aoiName: aoi.name,
            center: aoi.center,
            baselineYear: Number(pairInfo?.baselineYearLabel) || baselineYear,
            latestYear: Number(pairInfo?.latestYearLabel) || 2025,
            targetYear,
            comparisonImageBase64: combinedB64,
            metrics,
          }),
        });
        if (!resp.ok) throw new Error('Multimodal imagery prediction request failed.');
        const data = (await resp.json()) as ImageryForecastReport;
        if (active) setVisionReport(data);
      } catch (err) {
        if (active && !(err instanceof DOMException && err.name === 'AbortError')) {
          setVisionReport({
            status: 'error',
            errorMessage:
              err instanceof Error ? err.message : 'Unable to reach Gemini Vision endpoint.',
            targetYear,
            observed2011To2022Summary: '',
            predictedFutureSummary: '',
            keyDrivers: [],
            hotspotZones: [],
            recommendations: [],
          });
        }
      } finally {
        if (active) setLoadingVision(false);
      }
    }

    void fetchVision();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [metrics, combinedB64, pairInfo, aoi.name, aoi.center, baselineYear, targetYear, visionRetryCount]);

  const baseLabel = pairInfo?.baselineYearLabel ?? String(baselineYear);
  const latestLabel = pairInfo?.latestYearLabel ?? 'Latest';

  const splitConfig = useMemo(() => {
    const futureImg = futureOverlayMode === 'changemap' ? changeImgUrl : projectedImgUrl;
    if (splitPair === 'base_vs_latest') {
      return {
        leftImg: baseImgUrl,
        rightImg: latestImgUrl,
        leftYear: baseLabel,
        rightYear: latestLabel,
        leftBorder: 'border-teal-500',
        rightBorder: 'border-purple-600',
      };
    }
    if (splitPair === 'latest_vs_future') {
      return {
        leftImg: latestImgUrl,
        rightImg: futureImg,
        leftYear: latestLabel,
        rightYear: `${targetYear} Predicted`,
        leftBorder: 'border-purple-600',
        rightBorder: 'border-cyan-500',
      };
    }
    return {
      leftImg: baseImgUrl,
      rightImg: futureImg,
      leftYear: baseLabel,
      rightYear: `${targetYear} Predicted`,
      leftBorder: 'border-teal-500',
      rightBorder: 'border-cyan-500',
    };
  }, [splitPair, futureOverlayMode, baseImgUrl, latestImgUrl, projectedImgUrl, changeImgUrl, baseLabel, latestLabel, targetYear]);

  const topSector = useMemo(() => {
    if (!metrics || metrics.quadrantExpansion.length === 0) return null;
    return [...metrics.quadrantExpansion].sort(
      (a, b) => b.observedPct + b.projectedPct - (a.observedPct + a.projectedPct),
    )[0];
  }, [metrics]);

  return (
    <section
      aria-label="Location-specific multi-epoch satellite imagery prediction"
      data-testid="location-imagery-prediction-section"
      className="mt-8 rounded-2xl border border-slate-800 bg-[#0B1324] p-5 sm:p-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-mono text-cyan-400 mb-1">
            <Satellite className="w-3.5 h-3.5" />
            <span>
              MULTI-EPOCH REAL SATELLITE COMPARISON ({baseLabel} → {latestLabel} → {targetYear})
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100">
            {aoi.name} · Real Satellite Imagery &amp; {targetYear} Forecast
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Synced Esri Wayback archive imagery paired with OpenStreetMap geographic boundaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#060B16] p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('trio')}
              className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                viewMode === 'trio'
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              3-Epoch Trio
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                viewMode === 'split'
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Split Wipe
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#060B16] p-1 text-xs">
            <button
              type="button"
              onClick={() => setFutureOverlayMode('projected')}
              className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                futureOverlayMode === 'projected'
                  ? 'bg-teal-500/25 text-teal-200 border border-teal-500/40'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Projected View
            </button>
            <button
              type="button"
              onClick={() => setFutureOverlayMode('changemap')}
              className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                futureOverlayMode === 'changemap'
                  ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Change Overlay
            </button>
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#060B16] px-2.5 py-1 text-xs text-slate-300">
            <span className="font-mono text-slate-400">Target</span>
            <select
              aria-label="Multi-epoch target prediction year"
              value={targetYear}
              onChange={(e) => setTargetYear(Number(e.target.value))}
              className="bg-transparent font-mono font-semibold text-cyan-300 focus:outline-none cursor-pointer"
            >
              {TARGET_YEARS.map((yr) => (
                <option key={yr} value={yr} className="bg-[#0B1324] text-slate-100">
                  {yr}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {tileError && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{tileError}</span>
        </div>
      )}

      {viewMode === 'trio' ? (
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-[#060B16]">
            <div className="aspect-square w-full relative">
              {baseImgUrl ? (
                <img
                  src={baseImgUrl}
                  alt={`${aoi.name} ${baseLabel} Historical Satellite`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-teal-400" />
                  <span>{loadingTiles ? `Fetching ${aoi.name} ${baselineYear} imagery...` : 'Unavailable'}</span>
                </div>
              )}
              <div className="absolute left-3 top-3 rounded-xl border-[3px] border-teal-500 bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md">
                {baseLabel}
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060B16]/90 via-[#060B16]/45 to-transparent px-3.5 py-2.5">
                <div className="text-[11px] font-mono text-teal-300">
                  Historical Satellite · {pairInfo?.baselineDate ?? baseLabel}
                </div>
                <div className="text-xs text-slate-200">
                  Built-up {metrics ? `${metrics.builtUp2011Pct}%` : '—'} · Open/Agri{' '}
                  {metrics ? `${metrics.agricultureOpen2011Pct}%` : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-[#060B16]">
            <div className="aspect-square w-full relative">
              {latestImgUrl ? (
                <img
                  src={latestImgUrl}
                  alt={`${aoi.name} ${latestLabel} Observed Satellite`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
                  <span>{loadingTiles ? `Fetching ${aoi.name} latest imagery...` : 'Unavailable'}</span>
                </div>
              )}
              <div className="absolute left-3 top-3 rounded-xl border-[3px] border-purple-700 bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md">
                {latestLabel}
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060B16]/90 via-[#060B16]/45 to-transparent px-3.5 py-2.5">
                <div className="text-[11px] font-mono text-purple-300">
                  Latest Capture · {pairInfo?.latestDate ?? latestLabel} (
                  {metrics ? `${metrics.observedChangePct}%` : '—'} changed)
                </div>
                <div className="text-xs text-slate-200">
                  Built-up {metrics ? `${metrics.builtUp2022Pct}%` : '—'} · Open/Agri{' '}
                  {metrics ? `${metrics.agricultureOpen2022Pct}%` : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-cyan-500/40 bg-[#060B16]">
            <div className="aspect-square w-full relative">
              {futureOverlayMode === 'changemap' && changeImgUrl ? (
                <img
                  src={changeImgUrl}
                  alt={`${aoi.name} ${targetYear} Change Map`}
                  className="h-full w-full object-cover"
                />
              ) : projectedImgUrl ? (
                <img
                  src={projectedImgUrl}
                  alt={`${aoi.name} ${targetYear} AI Predicted Land Transformation`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                  <span>Projecting {targetYear} transformation...</span>
                </div>
              )}
              <div className="absolute left-3 top-3 rounded-xl border-[3px] border-cyan-500 bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md">
                {targetYear} Predicted
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060B16]/95 via-[#060B16]/60 to-transparent px-3.5 py-2.5">
                <div className="text-[11px] font-mono text-cyan-300">
                  {futureOverlayMode === 'changemap'
                    ? `Red: ${baseLabel}→${latestLabel} Built · Cyan: Future Growth`
                    : `CA-Markov Forecast (+${metrics ? `${metrics.projectedAdditionalChangePct}%` : '—'} expansion)`}
                </div>
                <div className="text-xs text-slate-200">
                  Built-up {metrics ? `${metrics.builtUpFuturePct}%` : '—'} · Open/Agri{' '}
                  {metrics ? `${metrics.agricultureOpenFuturePct}%` : '—'}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'base_vs_latest' as const, label: `${baseLabel} ↔ ${latestLabel} (Observed)` },
                { id: 'latest_vs_future' as const, label: `${latestLabel} ↔ ${targetYear} Predicted` },
                { id: 'base_vs_future' as const, label: `${baseLabel} ↔ ${targetYear} Predicted` },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSplitPair(opt.id)}
                  className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                    splitPair === opt.id
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-400 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              <label htmlFor="loc-split-slider">Wipe Position</label>
              <input
                id="loc-split-slider"
                type="range"
                min={5}
                max={95}
                value={wipePos}
                onChange={(e) => setWipePos(Number(e.target.value))}
                className="w-32 accent-cyan-400 cursor-pointer"
              />
              <span className="font-mono text-cyan-300 w-9 text-right tabular-nums">{wipePos}%</span>
            </div>
          </div>

          <div className="relative mx-auto max-w-[680px] aspect-square overflow-hidden rounded-xl border border-slate-700 bg-[#060B16] select-none">
            {splitConfig.rightImg && (
              <img
                src={splitConfig.rightImg}
                alt={splitConfig.rightYear}
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            {splitConfig.leftImg && (
              <img
                src={splitConfig.leftImg}
                alt={splitConfig.leftYear}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ clipPath: `inset(0 ${100 - wipePos}% 0 0)` }}
              />
            )}
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]"
              style={{ left: `${wipePos}%` }}
            >
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300 bg-[#060B16] px-2 py-1 text-[10px] font-mono font-bold text-cyan-300 shadow">
                ↔
              </div>
            </div>
            <div
              className={`absolute left-3 top-3 rounded-xl border-[3px] ${splitConfig.leftBorder} bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md`}
            >
              {splitConfig.leftYear}
            </div>
            <div
              className={`absolute right-3 top-3 rounded-xl border-[3px] ${splitConfig.rightBorder} bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md`}
            >
              {splitConfig.rightYear}
            </div>
          </div>
        </div>
      )}

      {pairInfo && (
        <div className="mt-2.5 text-[11px] font-mono text-slate-500 text-right">
          Imagery: {pairInfo.attribution} ({pairInfo.baselineDate} vs. {pairInfo.latestDate})
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#060B16]/70 p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Measured Satellite Pixel Shifts
            </h3>
            <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
              {baseLabel} → {latestLabel} → {targetYear}
            </span>
          </div>

          {metrics ? (
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-200 mb-1">
                  <span>Built-up / Impervious Surface</span>
                  <span className="font-mono text-cyan-300 tabular-nums">
                    {metrics.builtUp2011Pct}% → {metrics.builtUp2022Pct}% → {metrics.builtUpFuturePct}%
                  </span>
                </div>
                <div className="h-2 rounded bg-slate-800 overflow-hidden">
                  <div className="bg-rose-500 h-full" style={{ width: `${metrics.builtUpFuturePct}%` }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-slate-200 mb-1">
                  <span>Open Fields / Arid / Water</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    {metrics.agricultureOpen2011Pct}% → {metrics.agricultureOpen2022Pct}% →{' '}
                    {metrics.agricultureOpenFuturePct}%
                  </span>
                </div>
                <div className="h-2 rounded bg-slate-800 overflow-hidden">
                  <div
                    className="bg-amber-500 h-full"
                    style={{ width: `${metrics.agricultureOpenFuturePct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-slate-200 mb-1">
                  <span>Active Green Vegetation</span>
                  <span className="font-mono text-emerald-300 tabular-nums">
                    {metrics.vegetation2011Pct}% → {metrics.vegetation2022Pct}% →{' '}
                    {metrics.vegetationFuturePct}%
                  </span>
                </div>
                <div className="h-2 rounded bg-slate-800 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${metrics.vegetationFuturePct}%` }}
                  />
                </div>
              </div>

              {topSector && (
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>Fastest Expanding Quadrant</span>
                  <span className="text-cyan-300 font-semibold">
                    {topSector.label} ({topSector.observedPct}% obs · +{topSector.projectedPct}% proj)
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500">
              Analyzing multi-epoch RGB pixel composition...
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#060B16]/70 p-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Gemini Vision Multi-Epoch Forecast
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setVisionRetryCount((c) => c + 1)}
              disabled={loadingVision || !metrics}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loadingVision ? 'animate-spin' : ''}`} />
              <span>Refresh Vision</span>
            </button>
          </div>

          {loadingVision ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Evaluating historical and latest satellite epochs with Gemini Vision...</span>
            </div>
          ) : visionReport?.status === 'ok' ? (
            <div className="mt-3 space-y-3 text-xs text-slate-300 leading-relaxed">
              <p>{visionReport.observed2011To2022Summary}</p>
              <p className="text-cyan-200">{visionReport.predictedFutureSummary}</p>
              {visionReport.keyDrivers.length > 0 && (
                <div className="pt-2 border-t border-slate-800/80">
                  <div className="font-mono text-[11px] text-slate-400 mb-1">Key Drivers:</div>
                  <ul className="space-y-1">
                    {visionReport.keyDrivers.slice(0, 3).map((d, idx) => (
                      <li key={idx}>• {d}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-amber-500/35 bg-amber-950/25 p-3 text-xs text-amber-200">
              {visionReport?.errorMessage ||
                'Gemini Vision narrative unavailable. Pixel-level change quantification on the left remains active.'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
