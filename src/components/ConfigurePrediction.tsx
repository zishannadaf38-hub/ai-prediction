import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Droplets,
  Layers,
  Loader2,
  Satellite,
  Sprout,
  Trees,
  Waves,
} from 'lucide-react';
import type {
  AoiSelection,
  PredictionCategoryId,
  SatelliteArchiveInfo,
} from '../types/geospatial';
import { formatCoords } from '../utils/geo';

interface ConfigurePredictionProps {
  aoi: AoiSelection;
  satellite: SatelliteArchiveInfo | null;
  onSatelliteLoaded: (info: SatelliteArchiveInfo) => void;
  baselineYear: number;
  onBaselineYearChange: (year: number) => void;
  targetYear: number;
  onTargetYearChange: (year: number) => void;
  selectedCategories: PredictionCategoryId[];
  onCategoriesChange: (categories: PredictionCategoryId[]) => void;
  isRunningPrediction: boolean;
  predictionError: string | null;
  onBackToExplorer: () => void;
  onRunPrediction: () => void;
}

const TARGET_YEARS = Array.from({ length: 15 }, (_, i) => 2026 + i);

const CATEGORIES: Array<{
  id: PredictionCategoryId;
  title: string;
  items: string[];
  icon: typeof Trees;
}> = [
  {
    id: 'deforestation_vegetation',
    title: 'Deforestation and Vegetation',
    items: [
      'Possible vegetation loss & forest-cover changes',
      'Green-cover reduction & vegetation growth',
      'Areas requiring environmental attention',
    ],
    icon: Trees,
  },
  {
    id: 'flood_risk',
    title: 'Flood Risk and Flood-Prone Areas',
    items: [
      'Low-lying water accumulation zones & drainage exposure',
      'Historical rainfall, elevation & water-body proximity',
      'Scenario-based flood susceptibility (not guaranteed events)',
    ],
    icon: Waves,
  },
  {
    id: 'water_body',
    title: 'Water Body Changes',
    items: [
      'Lakes, rivers, ponds & reservoirs',
      'Water-body expansion or reduction dynamics',
      'Possible shifts in surface water coverage',
    ],
    icon: Droplets,
  },
  {
    id: 'land_transformation',
    title: 'Land Transformation',
    items: [
      'Agricultural, urban, vegetation & barren transitions',
      'Multi-class land-cover conversion matrices',
      'Cross-epoch geographic change hotspots',
    ],
    icon: Layers,
  },
  {
    id: 'urban_expansion',
    title: 'Buildings and Urban Expansion',
    items: [
      'Built-up area growth & directional urban expansion',
      'Residential/industrial zone shifts at imagery resolution',
      'No fabricated individual house footprints',
    ],
    icon: Building2,
  },
  {
    id: 'agricultural_land',
    title: 'Agricultural Land',
    items: [
      'Agricultural land reduction & conversion pressure',
      'Cultivated area boundary shifts',
      'Cropland-to-urban & cropland-to-barren risks',
    ],
    icon: Sprout,
  },
];

export function ConfigurePrediction({
  aoi,
  satellite,
  onSatelliteLoaded,
  baselineYear,
  onBaselineYearChange,
  targetYear,
  onTargetYearChange,
  selectedCategories,
  onCategoriesChange,
  isRunningPrediction,
  predictionError,
  onBackToExplorer,
  onRunPrediction,
}: ConfigurePredictionProps) {
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function inspect() {
      setInspecting(true);
      setInspectError(null);
      try {
        const resp = await fetch('/api/satellite/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ aoi }),
        });
        if (!resp.ok) {
          throw new Error('Failed to inspect satellite archive for this AOI.');
        }
        const data = (await resp.json()) as SatelliteArchiveInfo;
        if (active) onSatelliteLoaded(data);
      } catch (err) {
        if (active) {
          setInspectError(
            err instanceof Error ? err.message : 'Unable to fetch satellite availability.',
          );
        }
      } finally {
        if (active) setInspecting(false);
      }
    }
    void inspect();
    return () => {
      active = false;
    };
  }, [aoi, onSatelliteLoaded]);

  const toggleCategory = (id: PredictionCategoryId) => {
    if (selectedCategories.includes(id)) {
      onCategoriesChange(selectedCategories.filter((c) => c !== id));
    } else {
      onCategoriesChange([...selectedCategories, id]);
    }
  };

  const canRun =
    !inspecting &&
    satellite !== null &&
    satellite.dataStatus === 'READY' &&
    selectedCategories.length > 0 &&
    !isRunningPrediction;

  return (
    <main className="mx-auto max-w-[1280px] px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <button
            type="button"
            onClick={onBackToExplorer}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Earth Explorer</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
            Prediction Configuration
          </h1>
        </div>

        <div className="text-right">
          <div className="text-xs font-mono text-slate-400">Selected Geographical Area</div>
          <div className="text-lg font-semibold text-slate-100">{aoi.name}</div>
          <div className="text-xs font-mono text-cyan-300 tabular-nums">
            {formatCoords(aoi.center)} · {aoi.areaKm2.toFixed(2)} km²
          </div>
        </div>
      </div>

      <section
        aria-label="Satellite observation metadata"
        className="mt-6 rounded-xl border border-slate-800 bg-[#0B1324] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
          <div className="flex items-center gap-2.5">
            <Satellite className="w-4 h-4 text-cyan-400" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Satellite Archive &amp; Environmental Telemetry
            </h2>
          </div>

          {inspecting ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-cyan-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Inspecting archive...</span>
            </span>
          ) : satellite ? (
            <span className="text-xs font-mono font-semibold text-emerald-400">
              ● {satellite.dataStatus} · {satellite.biomeHint}
            </span>
          ) : null}
        </div>

        {inspectError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
          >
            {inspectError}
          </div>
        ) : satellite ? (
          <div className="mt-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs font-mono text-slate-400">Latest Observation</div>
                <div className="mt-1 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                  {satellite.latestObservationDate}
                </div>
              </div>
              <div>
                <div className="text-xs font-mono text-slate-400">Cloud Cover</div>
                <div className="mt-1 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                  {satellite.cloudCoverPct}%
                </div>
              </div>
              <div>
                <div className="text-xs font-mono text-slate-400">Elevation Range</div>
                <div className="mt-1 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                  {satellite.elevationMinM}–{satellite.elevationMaxM} m
                </div>
              </div>
              <div>
                <div className="text-xs font-mono text-slate-400">Annual Rainfall</div>
                <div className="mt-1 text-sm font-mono font-semibold text-slate-100 tabular-nums">
                  {satellite.annualRainfallMm} mm/yr
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
              <span className="font-medium text-slate-300">Connected Sources:</span>
              {satellite.dataSources.map((src, idx) => (
                <span key={src}>
                  {idx > 0 && <span aria-hidden="true" className="mr-3">·</span>}
                  {src}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section
        aria-label="Temporal horizon settings"
        className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5"
      >
        <div className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
          <label
            htmlFor="baseline-year-select"
            className="block text-sm font-semibold text-slate-100"
          >
            Baseline Observation Year
          </label>
          <p className="mt-1 text-xs text-slate-400">
            Select the historical satellite reference epoch used to calibrate change rates.
          </p>
          <select
            id="baseline-year-select"
            value={baselineYear}
            onChange={(e) => onBaselineYearChange(Number(e.target.value))}
            className="mt-3 w-full rounded-lg border border-slate-700 bg-[#060B16] px-3.5 py-2.5 text-sm font-mono text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            {(satellite?.availableBaselineYears ?? [2016, 2018, 2020, 2022, 2024]).map((yr) => (
              <option key={yr} value={yr}>
                {yr} Historical Archive
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
          <label
            htmlFor="target-year-select"
            className="block text-sm font-semibold text-slate-100"
          >
            Prediction Target Year (2026 – 2040)
          </label>
          <p className="mt-1 text-xs text-slate-400">
            Choose any future projection year between 2026 and 2040 for the CA-Markov simulation.
          </p>
          <select
            id="target-year-select"
            data-testid="target-year-select"
            value={targetYear}
            onChange={(e) => onTargetYearChange(Number(e.target.value))}
            className="mt-3 w-full rounded-lg border border-slate-700 bg-[#060B16] px-3.5 py-2.5 text-sm font-mono text-cyan-300 font-semibold focus:border-cyan-400 focus:outline-none"
          >
            {TARGET_YEARS.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section aria-label="Prediction categories" className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-100">
            WHAT DO YOU WANT TO PREDICT?
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {selectedCategories.length} of 6 categories selected
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CATEGORIES.map((cat) => {
            const selected = selectedCategories.includes(cat.id);
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleCategory(cat.id)}
                className={`text-left rounded-xl border p-5 transition-all cursor-pointer ${
                  selected
                    ? 'border-cyan-400 bg-cyan-950/25'
                    : 'border-slate-800 bg-[#0B1324] hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-5 h-5 ${selected ? 'text-cyan-400' : 'text-slate-400'}`} />
                    <h3 className="text-sm font-semibold text-slate-100">{cat.title}</h3>
                  </div>
                  <span
                    className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs font-bold ${
                      selected
                        ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                        : 'border-slate-600 text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                </div>

                <ul className="mt-3 space-y-1.5 text-xs text-slate-400">
                  {cat.items.map((line) => (
                    <li key={line} className="leading-relaxed">
                      • {line}
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
      </section>

      {selectedCategories.length === 0 && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200"
        >
          Select at least one prediction category above to enable AI land prediction.
        </div>
      )}

      {predictionError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200"
        >
          {predictionError}
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-6">
        <div className="text-xs text-slate-400">
          Model compares <span className="font-mono text-slate-200">{baselineYear}</span> baseline and{' '}
          <span className="font-mono text-slate-200">
            {satellite?.latestObservationDate ?? 'latest'}
          </span>{' '}
          observation to project <span className="font-mono text-cyan-300">{targetYear}</span> land
          cover.
        </div>

        <button
          type="button"
          disabled={!canRun}
          onClick={onRunPrediction}
          data-testid="run-prediction-btn"
          className="inline-flex items-center gap-2.5 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 px-7 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/15 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer whitespace-nowrap"
        >
          {isRunningPrediction ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>RUNNING AI LAND PREDICTION...</span>
            </>
          ) : (
            <>
              <span>RUN AI LAND PREDICTION</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </main>
  );
}
