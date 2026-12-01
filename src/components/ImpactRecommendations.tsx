import {
  AlertTriangle,
  ArrowLeft,
  Download,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Sprout,
  Waves,
} from 'lucide-react';
import type { PredictionResult } from '../types/geospatial';
import { LAND_COVER_META } from '../utils/caMarkov';

interface ImpactRecommendationsProps {
  result: PredictionResult;
  onBackToResults: () => void;
  onStartNewAnalysis: () => void;
}

export function ImpactRecommendations({
  result,
  onBackToResults,
  onStartNewAnalysis,
}: ImpactRecommendationsProps) {
  const codes = [0, 1, 2, 3, 4] as const;
  const maxKm2 = Math.max(
    1,
    ...result.baseline.stats.map((s) => s.areaKm2),
    ...result.current.stats.map((s) => s.areaKm2),
    ...result.future.stats.map((s) => s.areaKm2),
  );

  const handleExportJson = () => {
    const payload = {
      location: result.aoi.name,
      coordinates: result.aoi.center,
      areaKm2: result.aoi.areaKm2,
      baselineYear: result.baselineYear,
      latestObservationDate: result.latestObservationDate,
      targetYear: result.targetYear,
      categories: result.categories,
      baselineStats: result.baseline.stats,
      currentStats: result.current.stats,
      futureStats: result.future.stats,
      transitions: result.transitions,
      quadrantHotspots: result.quadrantHotspots,
      floodSusceptibility: result.floodMetrics,
      aiReport: result.aiReport,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `terravision_${result.aoi.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${result.targetYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="mx-auto max-w-[1320px] px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <button
            type="button"
            onClick={onBackToResults}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Synchronized Maps</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
            FUTURE LAND IMPACT &amp; RECOMMENDATIONS
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {result.aoi.name} ({result.aoi.areaKm2.toFixed(2)} km²) · Baseline {result.baselineYear} vs. Target {result.targetYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B1324] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>Export Report JSON</span>
          </button>

          <button
            type="button"
            onClick={onStartNewAnalysis}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>New Analysis</span>
          </button>
        </div>
      </div>

      {/* 1. Land-Cover Distribution Comparison */}
      <section
        aria-label="Land-cover area distribution across epochs"
        className="mt-7 rounded-xl border border-slate-800 bg-[#0B1324] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="font-display text-base font-semibold text-slate-100">
            1. Land-Cover Distribution Comparison ({result.baselineYear} · Latest · {result.targetYear})
          </h2>
          <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
            <span>■ Baseline ({result.baselineYear})</span>
            <span>■ Latest Obs.</span>
            <span className="text-cyan-300">■ Projected ({result.targetYear})</span>
          </div>
        </div>

        <div className="mt-4 space-y-5">
          {codes.map((code) => {
            const meta = LAND_COVER_META[code];
            const b = result.baseline.stats.find((s) => s.code === code);
            const c = result.current.stats.find((s) => s.code === code);
            const f = result.future.stats.find((s) => s.code === code);
            const bW = Math.round(((b?.areaKm2 ?? 0) / maxKm2) * 100);
            const cW = Math.round(((c?.areaKm2 ?? 0) / maxKm2) * 100);
            const fW = Math.round(((f?.areaKm2 ?? 0) / maxKm2) * 100);

            return (
              <div key={code} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-medium text-slate-100">
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 rounded-sm"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span>{meta.label}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                    {b?.areaKm2.toFixed(2)} → {c?.areaKm2.toFixed(2)} →{' '}
                    <span className="text-cyan-300 font-semibold">{f?.areaKm2.toFixed(2)} km²</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="h-2 w-full rounded bg-slate-900 overflow-hidden">
                    <div className="h-full bg-slate-600 transition-all" style={{ width: `${bW}%` }} />
                  </div>
                  <div className="h-2 w-full rounded bg-slate-900 overflow-hidden">
                    <div className="h-full bg-slate-400 transition-all" style={{ width: `${cW}%` }} />
                  </div>
                  <div className="h-2 w-full rounded bg-slate-900 overflow-hidden">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${fW}%`, backgroundColor: meta.color }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Spatial Quadrant Transformation Summary */}
      <section
        aria-label="Land Transformation Summary"
        className="mt-7 rounded-xl border border-slate-800 bg-[#0B1324] p-5"
      >
        <h2 className="font-display text-base font-semibold text-slate-100 border-b border-slate-800 pb-3">
          2. Spatial Quadrant Transformation Summary
        </h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {result.quadrantHotspots.map((q) => (
            <div key={q.quadrant} className="rounded-lg border border-slate-800 bg-[#060B16] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-cyan-400">{q.quadrant}</span>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {q.meanElevationM} m elev
                </span>
              </div>
              <div className="mt-2 text-xl font-bold font-mono text-slate-100 tabular-nums">
                {q.changedAreaKm2.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-400">km²</span>
              </div>
              <div className="mt-1 text-xs font-mono text-emerald-400 tabular-nums">
                {q.changeRatePct}% sector change rate
              </div>
              <div className="mt-2 text-xs text-slate-300">{q.primaryDriver}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Flood Susceptibility Assessment */}
      {result.floodMetrics.enabled && (
        <section
          aria-label="Flood susceptibility assessment"
          className="mt-7 rounded-xl border border-sky-500/30 bg-sky-950/20 p-5"
        >
          <div className="flex items-center gap-2 text-sky-300 font-display text-base font-semibold">
            <Waves className="w-5 h-5" />
            <h2>Scenario-Based Flood Susceptibility Overview</h2>
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
            <div>
              <div className="text-slate-400">Low-Lying Basin Area</div>
              <div className="mt-1 text-lg font-bold text-slate-100">
                {result.floodMetrics.lowLyingAreaKm2.toFixed(2)} km² ({result.floodMetrics.lowLyingPct}%)
              </div>
            </div>
            <div>
              <div className="text-slate-400">Elevated Susceptibility Zone</div>
              <div className="mt-1 text-lg font-bold text-sky-300">
                {result.floodMetrics.highSusceptibilityKm2.toFixed(2)} km² (
                {result.floodMetrics.highSusceptibilityPct}%)
              </div>
            </div>
            <div>
              <div className="text-slate-400">Annual Rainfall Norm</div>
              <div className="mt-1 text-lg font-bold text-slate-100">
                {result.floodMetrics.annualRainfallMm} mm/yr
              </div>
            </div>
            <div>
              <div className="text-slate-400">Mean Terrain Elevation</div>
              <div className="mt-1 text-lg font-bold text-slate-100">
                {result.floodMetrics.meanElevationM} m
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-sky-200/80 leading-relaxed">
            {result.floodMetrics.scenarioNote}
          </p>
        </section>
      )}

      {/* 3-6. Gemini AI Environmental Impact & Planning Actions */}
      {result.aiReport.status === 'ok' ? (
        <div className="mt-7 space-y-6">
          <section className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
            <h2 className="font-display text-base font-semibold text-slate-100 border-b border-slate-800 pb-3">
              3. Potential Environmental Impact ({result.aoi.name})
            </h2>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              {result.aiReport.environmentalImpactSummary}
            </p>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              {result.aiReport.impactFactors.map((factor, idx) => (
                <div key={idx} className="rounded-lg border border-slate-800 bg-[#060B16] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">{factor.title}</h3>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        factor.severity === 'High'
                          ? 'text-rose-400'
                          : factor.severity === 'Moderate'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    >
                      {factor.severity}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">{factor.detail}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
            <h2 className="font-display text-base font-semibold text-slate-100 border-b border-slate-800 pb-3">
              4. Areas Requiring Environmental Attention
            </h2>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {result.aiReport.areasRequiringAttention.map((area, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 rounded-lg border border-slate-800 bg-[#060B16] p-4"
                >
                  <MapPin className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100">{area.zone}</span>
                      <span className="text-xs font-mono text-cyan-300">{area.metric}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">{area.issue}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <Sprout className="w-4 h-4 text-teal-400" />
                <h2 className="font-display text-base font-semibold text-slate-100">
                  5. Suggested Sustainable Planning Actions
                </h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
                {result.aiReport.sustainablePlanningActions.map((act, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {idx + 1}. {act}
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <h2 className="font-display text-base font-semibold text-slate-100">
                  6. Environmental Protection Recommendations
                </h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
                {result.aiReport.environmentalProtectionRecommendations.map((rec, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {idx + 1}. {rec}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : (
        <div className="mt-7 space-y-6">
          <section className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-amber-200">
                Gemini AI Policy Narrative Unavailable
              </h2>
              <p className="mt-1 text-xs text-amber-300/90 leading-relaxed break-words">
                {result.aiReport.errorMessage ||
                  'Gemini API narrative could not be generated. Quantitative CA-Markov environmental indicators below remain active.'}
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-slate-800 bg-[#0B1324] p-5">
            <h2 className="font-display text-base font-semibold text-slate-100 border-b border-slate-800 pb-3">
              3. Quantitative Environmental Attention Zones ({result.aoi.name})
            </h2>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {result.quadrantHotspots.map((q) => (
                <div
                  key={q.quadrant}
                  className="flex items-start gap-3 rounded-lg border border-slate-800 bg-[#060B16] p-4"
                >
                  <MapPin className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100">{q.quadrant}</span>
                      <span className="text-xs font-mono text-cyan-300 tabular-nums">
                        {q.changedAreaKm2.toFixed(2)} km² ({q.changeRatePct}%)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      Primary modeled pressure: {q.primaryDriver} around {q.meanElevationM} m mean
                      elevation.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
