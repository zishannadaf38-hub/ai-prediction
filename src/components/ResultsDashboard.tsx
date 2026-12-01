import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Compass,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  MapLayerMode,
  PredictionCategoryId,
  PredictionResult,
} from '../types/geospatial';
import { DIFFERENCE_META, LAND_COVER_META } from '../utils/caMarkov';
import { formatCoords, getZoomForAreaKm2 } from '../utils/geo';
import { MultiEpochComparison } from './MultiEpochComparison';
import { SynchronizedMapPanel, type MapCameraState } from './SynchronizedMapPanel';

interface ResultsDashboardProps {
  result: PredictionResult;
  onBackToConfig: () => void;
  onContinueToImpact: () => void;
}

const CATEGORY_LABELS: Record<PredictionCategoryId, string> = {
  deforestation_vegetation: 'Deforestation & Vegetation',
  flood_risk: 'Flood Susceptibility',
  water_body: 'Water Body Changes',
  land_transformation: 'Land Transformation',
  urban_expansion: 'Urban Expansion',
  agricultural_land: 'Agricultural Land',
};

export function ResultsDashboard({
  result,
  onBackToConfig,
  onContinueToImpact,
}: ResultsDashboardProps) {
  const initialCamera = useCallback(
    (): MapCameraState => ({
      center: result.aoi.center,
      zoom: getZoomForAreaKm2(result.aoi.areaKm2),
      bearing: 0,
      pitch: 0,
    }),
    [result.aoi.center, result.aoi.areaKm2],
  );

  const [camera, setCamera] = useState<MapCameraState>(initialCamera);
  const [activeMasterIdx, setActiveMasterIdx] = useState<number>(0);
  const [overlayOpacity, setOverlayOpacity] = useState<number>(0.76);
  const [mapLayer, setMapLayer] = useState<MapLayerMode>('hybrid');
  const [viewMode, setViewMode] = useState<'4panel' | 'sidebyside' | 'split'>('4panel');
  const [wipePos, setWipePos] = useState<number>(50);
  const [pureCleanSatellite, setPureCleanSatellite] = useState<boolean>(false);

  useEffect(() => {
    setCamera(initialCamera());
  }, [initialCamera]);

  const handleCameraChange = useCallback((next: MapCameraState) => {
    setCamera(next);
  }, []);

  const panels = [
    {
      id: 'panel-baseline',
      stepTag: 'Baseline Epoch',
      pillYear: String(result.baselineYear),
      pillClass: 'border-teal-500',
      title: `Historical Land Map (${result.baselineYear})`,
      subtitle: 'Archive reference classification',
      grid: result.baseline.grid,
      mode: 'landcover' as const,
    },
    {
      id: 'panel-current',
      stepTag: 'Latest Satellite',
      pillYear: result.latestObservationDate.slice(0, 4),
      pillClass: 'border-purple-700',
      title: `Current Land Map (${result.latestObservationDate})`,
      subtitle: 'Observed present land cover',
      grid: result.current.grid,
      mode: 'landcover' as const,
    },
    {
      id: 'panel-future',
      stepTag: `Predicted ${result.targetYear}`,
      pillYear: `${result.targetYear} Pred.`,
      pillClass: 'border-cyan-500',
      title: `${result.targetYear} Predicted Land Map`,
      subtitle: 'CA-Markov projected distribution',
      grid: result.future.grid,
      mode: 'landcover' as const,
    },
    {
      id: 'panel-diff',
      stepTag: 'Change Detection',
      pillYear: `${result.baselineYear}→${result.targetYear}`,
      pillClass: 'border-rose-500',
      title: `Transformation Map (${result.baselineYear} → ${result.targetYear})`,
      subtitle: 'Geographic transition & hotspot zones',
      grid: result.differenceGrid,
      mode: 'difference' as const,
    },
  ];

  const topHotspot = [...result.quadrantHotspots].sort(
    (a, b) => b.changeRatePct - a.changeRatePct,
  )[0];
  const curUrban = result.current.stats.find((s) => s.code === 0);
  const futUrban = result.future.stats.find((s) => s.code === 0);
  const curVeg = result.current.stats.find((s) => s.code === 2);
  const futVeg = result.future.stats.find((s) => s.code === 2);
  const urbanDelta =
    curUrban && futUrban ? Math.round((futUrban.areaKm2 - curUrban.areaKm2) * 100) / 100 : 0;
  const vegDelta =
    curVeg && futVeg ? Math.round((futVeg.areaKm2 - curVeg.areaKm2) * 100) / 100 : 0;

  return (
    <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-7">
      <div className="border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={onBackToConfig}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Modify Configuration</span>
            </button>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
              AI Land Prediction &amp; Change Detection Results
            </h1>
          </div>

          <button
            type="button"
            onClick={onContinueToImpact}
            data-testid="view-impact-btn"
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:from-cyan-400 hover:to-emerald-400 transition-all cursor-pointer whitespace-nowrap"
          >
            <span>ENVIRONMENTAL IMPACT &amp; RECOMMENDATIONS</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-slate-800 bg-[#0B1324] p-4">
          <div>
            <div className="text-xs font-mono text-slate-400">Selected Location</div>
            <div className="mt-0.5 text-sm font-semibold text-slate-100">{result.aoi.name}</div>
            <div className="text-xs font-mono text-slate-400 tabular-nums">
              {formatCoords(result.aoi.center)} · {result.aoi.areaKm2.toFixed(2)} km²
            </div>
          </div>

          <div>
            <div className="text-xs font-mono text-slate-400">Selected Target Year</div>
            <div className="mt-0.5 text-lg font-bold font-mono text-cyan-300 tabular-nums">
              {result.targetYear}
            </div>
            <div className="text-xs text-slate-400">CA-Markov Projection</div>
          </div>

          <div>
            <div className="text-xs font-mono text-slate-400">Baseline / Latest Obs.</div>
            <div className="mt-0.5 text-sm font-mono font-semibold text-slate-100 tabular-nums">
              {result.baselineYear} → {result.latestObservationDate}
            </div>
            <div className="text-xs text-slate-400">Aligned spatial boundary</div>
          </div>

          <div>
            <div className="text-xs font-mono text-slate-400">Selected Categories</div>
            <div className="mt-0.5 text-xs text-emerald-300 leading-relaxed">
              {result.categories.map((c) => CATEGORY_LABELS[c]).join(' · ')}
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized Map Controls Bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B1324] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#060B16] p-1 text-xs">
            {[
              { id: '4panel' as const, label: '4-Panel Synchronized' },
              { id: 'sidebyside' as const, label: '3-Panel Side-by-Side' },
              { id: 'split' as const, label: 'Split Wipe Slider' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`rounded-md px-3 py-1 font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === m.id
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#060B16] p-1 text-xs">
            {(['hybrid', 'satellite', 'roadmap', 'terrain'] as MapLayerMode[]).map((layer) => (
              <button
                key={layer}
                type="button"
                onClick={() => setMapLayer(layer)}
                className={`rounded-md px-2.5 py-1 font-medium capitalize cursor-pointer transition-colors ${
                  mapLayer === layer
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
              >
                {layer}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300">
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
          <label htmlFor="overlay-opacity-slider">Overlay Opacity</label>
          <input
            id="overlay-opacity-slider"
            type="range"
            min={0.15}
            max={0.95}
            step={0.05}
            value={overlayOpacity}
            onChange={(e) => setOverlayOpacity(Number(e.target.value))}
            className="w-28 accent-cyan-400 cursor-pointer"
          />
          <span className="font-mono text-cyan-300 w-10 text-right tabular-nums">
            {Math.round(overlayOpacity * 100)}%
          </span>
        </div>
      </div>

      {/* Main Map Comparison + Legends */}
      <div className="mt-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-9">
          {viewMode === '4panel' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {panels.map((p, idx) => (
                <div
                  key={p.id}
                  onMouseOver={() => setActiveMasterIdx(idx)}
                  onTouchStart={() => setActiveMasterIdx(idx)}
                  className="rounded-xl border border-slate-800 bg-[#0B1324] overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-slate-100">{p.title}</div>
                      <div className="text-[11px] text-slate-400">{p.subtitle}</div>
                    </div>
                    <span className="text-[11px] font-mono text-cyan-400">MapLibre Sync</span>
                  </div>
                  <div className="relative h-[340px] w-full bg-[#060B16]">
                    <SynchronizedMapPanel
                      panelId={p.id}
                      mapLayer={mapLayer}
                      camera={camera}
                      onCameraChange={activeMasterIdx === idx ? handleCameraChange : undefined}
                      grid={p.grid}
                      gridSize={result.gridSize}
                      bounds={result.aoi.bounds}
                      polygon={result.aoi.polygon}
                      overlayMode={p.mode}
                      opacity={overlayOpacity}
                    />
                    <div
                      className={`pointer-events-none absolute left-3 top-3 rounded-xl border-[2.5px] ${p.pillClass} bg-white px-3 py-0.5 text-xs font-bold text-slate-900 shadow-md`}
                    >
                      {p.pillYear}
                    </div>
                    <div className="pointer-events-none absolute left-2.5 bottom-2.5 rounded bg-[#060B16]/85 border border-slate-700/80 px-2.5 py-1 text-[11px] font-mono text-slate-200">
                      {p.stepTag} · {result.aoi.name}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {viewMode === 'sidebyside' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B1324] px-3.5 py-2 text-xs">
                <span className="text-slate-300">
                  Side-by-side paired imagery mode ({result.baselineYear} vs.{' '}
                  {result.latestObservationDate.slice(0, 4)} vs. {result.targetYear} predicted)
                </span>
                <button
                  type="button"
                  onClick={() => setPureCleanSatellite((prev) => !prev)}
                  className={`rounded px-2.5 py-1 font-medium cursor-pointer border ${
                    pureCleanSatellite
                      ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                      : 'border-slate-700 bg-[#060B16] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {pureCleanSatellite
                    ? 'Pure Clean Satellite (Active)'
                    : 'Toggle Pure Clean Satellite'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {panels.slice(0, 3).map((p, idx) => {
                  const isMaster = activeMasterIdx === idx;
                  const panelOpacity = pureCleanSatellite
                    ? 0
                    : idx === 2
                      ? Math.max(0.45, overlayOpacity * 0.7)
                      : overlayOpacity * 0.35;
                  return (
                    <div
                      key={p.id}
                      onMouseOver={() => setActiveMasterIdx(idx)}
                      onTouchStart={() => setActiveMasterIdx(idx)}
                      className="rounded-xl border border-slate-700 bg-[#0B1324] overflow-hidden"
                    >
                      <div className="relative h-[430px] w-full bg-[#060B16]">
                        <SynchronizedMapPanel
                          panelId={`sbs-${p.id}`}
                          mapLayer={mapLayer}
                          camera={camera}
                          onCameraChange={isMaster ? handleCameraChange : undefined}
                          grid={idx === 2 ? result.differenceGrid : p.grid}
                          gridSize={result.gridSize}
                          bounds={result.aoi.bounds}
                          polygon={result.aoi.polygon}
                          overlayMode={idx === 2 ? 'difference' : 'landcover'}
                          opacity={panelOpacity}
                        />
                        <div
                          className={`pointer-events-none absolute left-3 top-3 rounded-xl border-[3px] ${p.pillClass} bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md`}
                        >
                          {p.pillYear}
                        </div>
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060B16]/90 via-[#060B16]/40 to-transparent px-3 py-2 text-xs text-slate-200">
                          <div className="font-semibold">{p.title}</div>
                          <div className="text-[11px] font-mono text-slate-400">{p.subtitle}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'split' && (
            <div className="rounded-xl border border-slate-800 bg-[#0B1324] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  Drag wipe slider to compare{' '}
                  <span className="font-semibold text-teal-300">
                    {result.baselineYear} Baseline Satellite
                  </span>{' '}
                  vs.{' '}
                  <span className="font-semibold text-cyan-300">
                    {result.targetYear} Predicted Transformation
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                  <label htmlFor="live-map-split" className="text-slate-400">
                    Wipe
                  </label>
                  <input
                    id="live-map-split"
                    type="range"
                    min={10}
                    max={90}
                    value={wipePos}
                    onChange={(e) => setWipePos(Number(e.target.value))}
                    className="w-36 accent-cyan-400 cursor-pointer"
                  />
                  <span className="font-mono text-cyan-300 w-9 text-right tabular-nums">
                    {wipePos}%
                  </span>
                </div>
              </div>

              <div className="relative h-[470px] w-full overflow-hidden rounded-xl border border-slate-700 bg-[#060B16]">
                <div className="absolute inset-0">
                  <SynchronizedMapPanel
                    panelId="split-map-right"
                    mapLayer={mapLayer}
                    camera={camera}
                    onCameraChange={handleCameraChange}
                    grid={result.differenceGrid}
                    gridSize={result.gridSize}
                    bounds={result.aoi.bounds}
                    polygon={result.aoi.polygon}
                    overlayMode="difference"
                    opacity={Math.max(0.55, overlayOpacity)}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ clipPath: `inset(0 ${100 - wipePos}% 0 0)` }}
                >
                  <SynchronizedMapPanel
                    panelId="split-map-left"
                    mapLayer="satellite"
                    camera={camera}
                    isInteractive={false}
                    grid={result.baseline.grid}
                    gridSize={result.gridSize}
                    bounds={result.aoi.bounds}
                    polygon={result.aoi.polygon}
                    overlayMode="landcover"
                    opacity={0.22}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.85)]"
                  style={{ left: `${wipePos}%` }}
                >
                  <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300 bg-[#060B16] px-2 py-1 text-[10px] font-mono font-bold text-cyan-300">
                    ↔
                  </div>
                </div>
                <div className="pointer-events-none absolute left-3 top-3 rounded-xl border-[3px] border-teal-500 bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md">
                  {result.baselineYear}
                </div>
                <div className="pointer-events-none absolute right-3 top-3 rounded-xl border-[3px] border-purple-700 bg-white px-4 py-1 text-sm font-bold text-slate-900 shadow-md">
                  {result.targetYear} Pred.
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="xl:col-span-3 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0B1324] p-4">
            <h3 className="font-display text-sm font-semibold text-slate-100 border-b border-slate-800 pb-2.5">
              Land-Cover Legend &amp; Area
            </h3>
            <div className="mt-3 space-y-3">
              {([0, 1, 2, 3, 4] as const).map((code) => {
                const meta = LAND_COVER_META[code];
                const bStat = result.baseline.stats.find((s) => s.code === code);
                const cStat = result.current.stats.find((s) => s.code === code);
                const fStat = result.future.stats.find((s) => s.code === code);
                return (
                  <div
                    key={code}
                    className="text-xs border-b border-slate-800/60 pb-2.5 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2 font-medium text-slate-100">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 rounded-sm shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.label}</span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-1 font-mono text-[11px] text-slate-300 tabular-nums">
                      <div>
                        <span className="text-slate-500">{result.baselineYear}: </span>
                        {bStat?.areaKm2.toFixed(1)} km² ({bStat?.percentage}%)
                      </div>
                      <div>
                        <span className="text-slate-500">Latest: </span>
                        {cStat?.areaKm2.toFixed(1)} km² ({cStat?.percentage}%)
                      </div>
                      <div className="text-cyan-300">
                        <span className="text-slate-500">{result.targetYear}: </span>
                        {fStat?.areaKm2.toFixed(1)} km² ({fStat?.percentage}%)
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0B1324] p-4">
            <h3 className="font-display text-sm font-semibold text-slate-100 border-b border-slate-800 pb-2.5">
              Difference Map Legend
            </h3>
            <div className="mt-3 space-y-2">
              {result.changeStats.map((item) => (
                <div key={item.code} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-200 min-w-0">
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 rounded-sm shrink-0"
                      style={{ backgroundColor: DIFFERENCE_META[item.code].color }}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-300 shrink-0 tabular-nums">
                    {item.areaKm2.toFixed(2)} km² ({item.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Change Detection Table + Location Prediction Alert */}
      <section className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0B1324] p-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Change Detection Transitions ({result.baselineYear} → {result.targetYear})
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Total AOI: {result.aoi.areaKm2.toFixed(2)} km²
            </span>
          </div>

          {result.transitions.length === 0 ? (
            <p className="py-6 text-sm text-slate-400">
              Minimal land-cover class transitions detected across the selected boundary and horizon.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-mono">
                    <th className="py-2 pr-3">Transformation</th>
                    <th className="py-2 px-3 text-right">Changed Area</th>
                    <th className="py-2 px-3 text-right">% of AOI</th>
                    <th className="py-2 pl-3">Primary Zone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {result.transitions.slice(0, 8).map((row, idx) => (
                    <tr key={idx} className="text-slate-200">
                      <td className="py-2.5 pr-3 font-medium">
                        {row.fromLabel} <span className="text-cyan-400">→</span> {row.toLabel}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                        {row.areaKm2.toFixed(2)} km²
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {row.percentageOfAoi.toFixed(1)}%
                      </td>
                      <td className="py-2.5 pl-3 text-slate-300">{row.dominantQuadrant}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0B1324] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Compass className="w-4 h-4 text-cyan-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Location-Specific Prediction Alert
              </h2>
            </div>

            <div className="mt-4 space-y-2 text-xs font-mono text-slate-300">
              <div>
                <span className="text-slate-500">Selected Location: </span>
                <span className="text-slate-100 font-semibold">{result.aoi.name}</span>
              </div>
              <div>
                <span className="text-slate-500">Target Year: </span>
                <span className="text-cyan-300 font-semibold tabular-nums">{result.targetYear}</span>
              </div>
            </div>

            <div className="mt-4">
              <div className="text-xs font-semibold text-teal-300 mb-2">
                Predicted Land Changes ({result.baselineYear} → {result.targetYear}):
              </div>
              <ul className="space-y-1.5 text-xs text-slate-200">
                {result.aiReport.status === 'ok' &&
                result.aiReport.locationAlertBullets.length > 0 ? (
                  result.aiReport.locationAlertBullets.map((b, i) => (
                    <li key={i} className="leading-relaxed">
                      • {b}
                    </li>
                  ))
                ) : (
                  <>
                    {result.transitions[0] && (
                      <li className="leading-relaxed">
                        • Dominant shift in {result.aoi.name}:{' '}
                        <span className="font-semibold text-cyan-300">
                          {result.transitions[0].fromLabel} → {result.transitions[0].toLabel}
                        </span>{' '}
                        ({result.transitions[0].areaKm2.toFixed(2)} km²,{' '}
                        {result.transitions[0].percentageOfAoi.toFixed(1)}% of AOI) concentrated in
                        the {result.transitions[0].dominantQuadrant}.
                      </li>
                    )}
                    {topHotspot && (
                      <li className="leading-relaxed">
                        • Primary hotspot zone:{' '}
                        <span className="font-semibold text-emerald-300">
                          {topHotspot.quadrant}
                        </span>{' '}
                        ({topHotspot.changeRatePct}% sector change rate ·{' '}
                        {topHotspot.changedAreaKm2.toFixed(2)} km² · mean elev{' '}
                        {topHotspot.meanElevationM} m), driven by{' '}
                        {topHotspot.primaryDriver.toLowerCase()}.
                      </li>
                    )}
                    <li className="leading-relaxed">
                      • Modeled {result.targetYear} trajectory vs. latest observation:
                      Urban/Built-up {urbanDelta >= 0 ? `+${urbanDelta.toFixed(2)}` : urbanDelta.toFixed(2)} km²;
                      Forest/Vegetation {vegDelta >= 0 ? `+${vegDelta.toFixed(2)}` : vegDelta.toFixed(2)} km².
                    </li>
                  </>
                )}
              </ul>
            </div>

            {result.aiReport.status !== 'ok' && (
              <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 text-[11px] text-amber-200 flex items-start gap-2 overflow-hidden">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">Gemini Narrative Notice: </span>
                  <span className="text-amber-300/90 break-words">
                    {result.aiReport.errorMessage ||
                      'Gemini API narrative could not be generated. All CA-Markov findings above remain active.'}
                  </span>
                </div>
              </div>
            )}

            {result.floodMetrics.enabled && (
              <div className="mt-4 rounded-lg border border-sky-500/30 bg-sky-950/25 p-3 text-xs text-sky-200">
                <div className="font-semibold">
                  Flood Susceptibility Exposure: {result.floodMetrics.highSusceptibilityKm2.toFixed(2)} km² (
                  {result.floodMetrics.highSusceptibilityPct}%)
                </div>
                <p className="mt-1 text-sky-300/80 leading-relaxed">
                  {result.floodMetrics.scenarioNote}
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>{result.modelMethod}</span>
          </div>
        </div>
      </section>

      <MultiEpochComparison
        aoi={result.aoi}
        baselineYear={result.baselineYear}
        defaultTargetYear={result.targetYear}
      />
    </main>
  );
}
