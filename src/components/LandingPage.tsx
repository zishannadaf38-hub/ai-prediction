import { useState } from 'react';
import { ArrowRight, Compass, Globe, Layers, SlidersHorizontal } from 'lucide-react';

interface LandingPageProps {
  onEnterExplorer: () => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/earth_orbit_hero_1796100863994.jpg';

export function LandingPage({ onEnterExplorer }: LandingPageProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-10 lg:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-cyan-400">
              <span>Global Geospatial Intelligence</span>
              <span aria-hidden="true">·</span>
              <span>Sentinel-2 &amp; OpenStreetMap Archive</span>
              <span aria-hidden="true">·</span>
              <span>2026–2040 Horizon</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-50 leading-[1.08] text-balance">
              AI LAND TRANSFORMATION &amp; FUTURE PREDICTION SYSTEM
            </h1>

            <p className="text-base sm:text-lg font-medium text-emerald-300 leading-relaxed max-w-xl">
              Explore Earth&apos;s changing landscapes using satellite imagery, AI and geospatial intelligence.
            </p>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Analyze present land conditions, detect historical transformations and explore possible future environmental and urban changes anywhere on Earth.
            </p>

            <div className="pt-2">
              <button
                type="button"
                onClick={onEnterExplorer}
                data-testid="enter-explorer-btn"
                className="inline-flex items-center gap-3 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 px-7 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/15 hover:from-cyan-300 hover:to-emerald-300 transition-all cursor-pointer whitespace-nowrap"
              >
                <span>ENTER EARTH EXPLORER</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-slate-800/80">
            <div>
              <div className="text-xs text-slate-400">Coverage</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                Global Earth
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Forecast Span</div>
              <div className="mt-1 font-mono text-base font-semibold text-cyan-300 tabular-nums">
                2026 - 2040
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Prediction Model</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                CA-Markov
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Imagery Scale</div>
              <div className="mt-1 font-mono text-base font-semibold text-emerald-300 tabular-nums">
                10 m Optical
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[340px] overflow-hidden rounded-xl border border-slate-800 bg-[#0B1324]">
            {!imgFailed ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="Low Earth orbit satellite view of Earth coastlines with calibrated cyan geospatial coordinate grid"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center bg-gradient-to-br from-[#0B1324] via-[#09182D] to-[#060B16] p-8 text-center">
                <Globe className="w-12 h-12 text-cyan-400 mb-3" />
                <div className="font-display text-lg font-semibold text-slate-100">
                  Global Earth Geospatial Viewport
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  MapLibre GL JS + OpenStreetMap + Multi-Epoch Satellite Imagery
                </div>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060B16] via-[#060B16]/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-cyan-300">
                  Multi-Spectral Land-Cover Pipeline
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-100">
                  Select any city, village, watershed, or forest anywhere on Earth
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-slate-300 shrink-0">
                <span>5-Step Workflow</span>
                <span aria-hidden="true">/</span>
                <span>Synchronized Maps</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <section aria-label="System capabilities" className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-800/90 bg-[#0B1324] p-5">
          <Globe className="w-5 h-5 text-cyan-400" />
          <h2 className="mt-3 text-sm font-semibold text-slate-100">
            01. Interactive Earth Explorer
          </h2>
          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
            Navigate the entire globe in Hybrid, Satellite, OpenStreetMap Roadmap, or Terrain view, search any locality, and draw custom AOI polygons.
          </p>
        </div>

        <div className="rounded-lg border border-slate-800/90 bg-[#0B1324] p-5">
          <SlidersHorizontal className="w-5 h-5 text-teal-400" />
          <h2 className="mt-3 text-sm font-semibold text-slate-100">
            02. Multi-Category Configuration
          </h2>
          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
            Verify historical satellite availability, set baseline epochs, and select target horizons from 2026 to 2040.
          </p>
        </div>

        <div className="rounded-lg border border-slate-800/90 bg-[#0B1324] p-5">
          <Layers className="w-5 h-5 text-emerald-400" />
          <h2 className="mt-3 text-sm font-semibold text-slate-100">
            03. Synchronized 4-Map Comparison
          </h2>
          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
            Inspect Baseline, Latest, Predicted Future, and Change Detection maps locked to the same coordinates.
          </p>
        </div>

        <div className="rounded-lg border border-slate-800/90 bg-[#0B1324] p-5">
          <Compass className="w-5 h-5 text-cyan-300" />
          <h2 className="mt-3 text-sm font-semibold text-slate-100">
            04. Environmental Impact &amp; Action
          </h2>
          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
            Review quantified km² transitions, scenario-based flood exposure, and tailored planning actions.
          </p>
        </div>
      </section>
    </main>
  );
}
