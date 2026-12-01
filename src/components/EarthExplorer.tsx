import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import {
  ArrowRight,
  Crosshair,
  Hexagon,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AoiSelection,
  DrawToolMode,
  GeocodeSearchCandidate,
  LatLng,
  MapLayerMode,
} from '../types/geospatial';
import {
  computePolygonAreaKm2,
  computePolygonBounds,
  computePolygonCenter,
  createRectanglePolygon,
  createSquareAoi,
  formatCoords,
  getZoomForAreaKm2,
  parseCoordinateInput,
} from '../utils/geo';
import { buildMapLibreStyle, MAP_LAYER_DESCRIPTIONS } from '../utils/mapStyles';
import { ensureMapLibreWorker } from '../utils/mapLibreSetup';
import { MultiEpochComparison } from './MultiEpochComparison';

interface EarthExplorerProps {
  aoi: AoiSelection | null;
  onSelectAoi: (aoi: AoiSelection | null) => void;
  onContinue: () => void;
}

const QUICK_SPANS = [4, 8, 16];

interface GeoFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry:
    | { type: 'Point'; coordinates: [number, number] }
    | { type: 'LineString'; coordinates: number[][] }
    | { type: 'Polygon'; coordinates: number[][][] };
}

interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

function toGeoJsonPolygon(polygon: LatLng[]): GeoFeatureCollection {
  if (polygon.length < 3) {
    return { type: 'FeatureCollection', features: [] };
  }
  const ring = polygon.map((p) => [p.lng, p.lat]);
  ring.push([polygon[0].lng, polygon[0].lat]);
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      },
    ],
  };
}

function toGeoJsonDraftLine(points: LatLng[], closed = false): GeoFeatureCollection {
  if (points.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }
  const features: GeoFeature[] = points.map((pt, idx) => ({
    type: 'Feature',
    properties: { index: idx },
    geometry: {
      type: 'Point',
      coordinates: [pt.lng, pt.lat],
    },
  }));
  if (points.length >= 2) {
    const coords = points.map((p) => [p.lng, p.lat]);
    if (closed && points.length >= 3) {
      coords.push([points[0].lng, points[0].lat]);
    }
    features.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: coords,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function EarthExplorer({ aoi, onSelectAoi, onContinue }: EarthExplorerProps) {
  const [mapLayer, setMapLayer] = useState<MapLayerMode>('hybrid');
  const [drawTool, setDrawTool] = useState<DrawToolMode>('click');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<GeocodeSearchCandidate[]>([]);
  const [showCandidates, setShowCandidates] = useState(false);
  const [spanKm, setSpanKm] = useState<number>(aoi?.spanKm ?? 8);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMultiEpochModal, setShowMultiEpochModal] = useState(false);

  // Interactive drawing draft state
  const [draftPoints, setDraftPoints] = useState<LatLng[]>([]);
  const [hoverPoint, setHoverPoint] = useState<LatLng | null>(null);
  const [cursorCoords, setCursorCoords] = useState<LatLng | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  // Latest callbacks/state in refs for MapLibre event handlers
  const drawToolRef = useRef<DrawToolMode>(drawTool);
  drawToolRef.current = drawTool;
  const spanKmRef = useRef<number>(spanKm);
  spanKmRef.current = spanKm;
  const draftPointsRef = useRef<LatLng[]>(draftPoints);
  draftPointsRef.current = draftPoints;
  const aoiRef = useRef<AoiSelection | null>(aoi);
  aoiRef.current = aoi;
  const hoverPointRef = useRef<LatLng | null>(hoverPoint);
  hoverPointRef.current = hoverPoint;
  const styleReadyRef = useRef<boolean>(false);

  const reverseGeocodeAndSet = useCallback(
    async (
      center: LatLng,
      polygon: LatLng[],
      mode: AoiSelection['mode'],
      explicitSpan?: number,
      presetMeta?: { name: string; country: string; region: string },
    ) => {
      const bounds = computePolygonBounds(polygon);
      const areaKm2 = computePolygonAreaKm2(polygon);
      const initialName =
        presetMeta?.name ?? `Location (${center.lat.toFixed(3)}, ${center.lng.toFixed(3)})`;

      const draftAoi: AoiSelection = {
        name: initialName,
        country: presetMeta?.country ?? '—',
        region: presetMeta?.region ?? '—',
        center,
        bounds,
        polygon,
        areaKm2,
        mode,
        spanKm: explicitSpan,
      };
      onSelectAoi(draftAoi);

      if (presetMeta) return;

      try {
        const resp = await fetch(
          `/api/geocode/reverse?lat=${encodeURIComponent(center.lat)}&lng=${encodeURIComponent(
            center.lng,
          )}`,
        );
        if (!resp.ok) return;
        const info = (await resp.json()) as {
          name?: string;
          country?: string;
          region?: string;
        };
        onSelectAoi({
          ...draftAoi,
          name: info.name || draftAoi.name,
          country: info.country || '—',
          region: info.region || '—',
        });
      } catch {
        // Keep coordinate-named AOI if reverse geocode fails
      }
    },
    [onSelectAoi],
  );

  const finalizePolygon = useCallback(
    (points: LatLng[], mode: 'polygon' | 'rectangle') => {
      if (points.length < 3) return;
      const center = computePolygonCenter(points);
      setDraftPoints([]);
      setHoverPoint(null);
      setDrawTool('click');
      void reverseGeocodeAndSet(center, points, mode);
    },
    [reverseGeocodeAndSet],
  );

  // Sync AOI polygon & marker layers onto the active MapLibre style
  const syncAoiLayers = useCallback(
    (
      map: maplibregl.Map,
      currentAoi: AoiSelection | null,
      draft: LatLng[],
      hover: LatLng | null,
      tool: DrawToolMode,
    ) => {
      const aoiGeoJson = currentAoi ? toGeoJsonPolygon(currentAoi.polygon) : toGeoJsonPolygon([]);

      let previewGeoJson: GeoFeatureCollection = { type: 'FeatureCollection', features: [] };
      if (tool === 'polygon' && draft.length > 0) {
        const pts = hover ? [...draft, hover] : draft;
        previewGeoJson = toGeoJsonDraftLine(pts, false);
      } else if (tool === 'rectangle' && draft.length === 1 && hover) {
        const rect = createRectanglePolygon(draft[0], hover);
        previewGeoJson = toGeoJsonDraftLine(rect, true);
      }

      if (styleReadyRef.current) {
        const aoiSource = map.getSource('aoi-polygon-source') as maplibregl.GeoJSONSource | undefined;
        if (aoiSource) {
          aoiSource.setData(
            aoiGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
          );
        } else {
          map.addSource('aoi-polygon-source', {
            type: 'geojson',
            data: aoiGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
          });
          map.addLayer({
            id: 'aoi-polygon-fill',
            type: 'fill',
            source: 'aoi-polygon-source',
            paint: {
              'fill-color': '#22d3ee',
              'fill-opacity': 0.18,
            },
          });
          map.addLayer({
            id: 'aoi-polygon-outline',
            type: 'line',
            source: 'aoi-polygon-source',
            paint: {
              'line-color': '#22d3ee',
              'line-width': 2.5,
              'line-opacity': 0.95,
            },
          });
        }

        const draftSource = map.getSource('aoi-draft-source') as maplibregl.GeoJSONSource | undefined;
        if (draftSource) {
          draftSource.setData(
            previewGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
          );
        } else {
          map.addSource('aoi-draft-source', {
            type: 'geojson',
            data: previewGeoJson as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
          });
          map.addLayer({
            id: 'aoi-draft-line',
            type: 'line',
            source: 'aoi-draft-source',
            paint: {
              'line-color': '#34d399',
              'line-width': 2,
              'line-dasharray': [3, 2],
            },
          });
          map.addLayer({
            id: 'aoi-draft-points',
            type: 'circle',
            source: 'aoi-draft-source',
            filter: ['==', '$type', 'Point'],
            paint: {
              'circle-radius': 5,
              'circle-color': '#34d399',
              'circle-stroke-width': 2,
              'circle-stroke-color': '#060b16',
            },
          });
        }
      }

      // Manage center marker
      if (currentAoi) {
        if (!markerRef.current) {
          const el = document.createElement('div');
          el.className =
            'w-4 h-4 rounded-full bg-cyan-400 border-2 border-[#060B16] shadow-[0_0_12px_rgba(34,211,238,0.9)]';
          markerRef.current = new maplibregl.Marker({ element: el })
            .setLngLat([currentAoi.center.lng, currentAoi.center.lat])
            .addTo(map);
        } else {
          markerRef.current.setLngLat([currentAoi.center.lng, currentAoi.center.lat]);
        }
      } else if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
    },
    [],
  );

  // Initialize MapLibre GL JS instance once
  useEffect(() => {
    if (!mapContainerRef.current) return;
    ensureMapLibreWorker();

    const initialCenter: [number, number] = aoi
      ? [aoi.center.lng, aoi.center.lat]
      : [15, 22];
    const initialZoom = aoi ? getZoomForAreaKm2(aoi.areaKm2) : 2.1;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: buildMapLibreStyle(mapLayer),
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: false,
    });

    styleReadyRef.current = false;
    map.on('style.load', () => {
      styleReadyRef.current = true;
      syncAoiLayers(
        map,
        aoiRef.current,
        draftPointsRef.current,
        hoverPointRef.current,
        drawToolRef.current,
      );
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      const pt = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      setCursorCoords(pt);
      if (drawToolRef.current === 'polygon' || drawToolRef.current === 'rectangle') {
        setHoverPoint(pt);
      }
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const pt = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      const tool = drawToolRef.current;

      if (tool === 'click') {
        const currentSpan = spanKmRef.current;
        const { polygon } = createSquareAoi(pt, currentSpan);
        void reverseGeocodeAndSet(pt, polygon, 'click', currentSpan);
        return;
      }

      if (tool === 'rectangle') {
        const prev = draftPointsRef.current;
        if (prev.length === 0) {
          setDraftPoints([pt]);
        } else {
          const rect = createRectanglePolygon(prev[0], pt);
          finalizePolygon(rect, 'rectangle');
        }
        return;
      }

      if (tool === 'polygon') {
        const prev = draftPointsRef.current;
        if (prev.length >= 3) {
          // Check if user clicked close to first vertex to close polygon
          const firstPx = map.project([prev[0].lng, prev[0].lat]);
          const clickPx = e.point;
          const dist = Math.hypot(firstPx.x - clickPx.x, firstPx.y - clickPx.y);
          if (dist < 16) {
            finalizePolygon(prev, 'polygon');
            return;
          }
        }
        setDraftPoints([...prev, pt]);
      }
    });

    map.on('dblclick', (e: maplibregl.MapMouseEvent) => {
      if (drawToolRef.current === 'polygon' && draftPointsRef.current.length >= 3) {
        e.preventDefault();
        finalizePolygon(draftPointsRef.current, 'polygon');
      }
    });

    mapRef.current = map;

    return () => {
      styleReadyRef.current = false;
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch MapLibre base style when mapLayer changes
  const firstStyleRender = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstStyleRender.current) {
      firstStyleRender.current = false;
      return;
    }
    styleReadyRef.current = false;
    map.setStyle(buildMapLibreStyle(mapLayer));
  }, [mapLayer]);

  // Re-sync AOI & drawing layers whenever state changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncAoiLayers(map, aoi, draftPoints, hoverPoint, drawTool);
  }, [aoi, draftPoints, hoverPoint, drawTool, syncAoiLayers]);

  // Adjust cursor style when drawing
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = drawTool === 'click' ? 'crosshair' : 'crosshair';
    if (drawTool === 'polygon') {
      map.doubleClickZoom.disable();
    } else {
      map.doubleClickZoom.enable();
    }
  }, [drawTool]);

  const flyToAoi = useCallback((targetCenter: LatLng, areaKm2: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [targetCenter.lng, targetCenter.lat],
      zoom: getZoomForAreaKm2(areaKm2),
      duration: 900,
    });
  }, []);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    setSearchError(null);
    setCandidates([]);

    const coords = parseCoordinateInput(q);
    if (coords) {
      const { polygon, areaKm2 } = createSquareAoi(coords, spanKm);
      flyToAoi(coords, areaKm2);
      void reverseGeocodeAndSet(coords, polygon, 'search', spanKm);
      return;
    }

    setSearching(true);
    try {
      const resp = await fetch(`/api/geocode/search?q=${encodeURIComponent(q)}`);
      const data = (await resp.json()) as { results?: GeocodeSearchCandidate[]; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Geocoding search failed.');
      }
      const results = data.results ?? [];
      if (results.length === 0) {
        setSearchError(`No OpenStreetMap location found for "${q}". Try a city name or lat, lng coordinates.`);
        return;
      }

      const top = results[0];
      const center = { lat: top.lat, lng: top.lng };
      const { polygon, areaKm2 } = createSquareAoi(center, spanKm);
      flyToAoi(center, areaKm2);
      void reverseGeocodeAndSet(center, polygon, 'search', spanKm, {
        name: top.name,
        country: top.country,
        region: top.region,
      });
      if (results.length > 1) {
        setCandidates(results.slice(0, 4));
      }
      setShowCandidates(false);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search OpenStreetMap Nominatim.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectCandidate = (item: GeocodeSearchCandidate) => {
    const center = { lat: item.lat, lng: item.lng };
    const { polygon, areaKm2 } = createSquareAoi(center, spanKm);
    setShowCandidates(false);
    flyToAoi(center, areaKm2);
    void reverseGeocodeAndSet(center, polygon, 'search', spanKm, {
      name: item.name,
      country: item.country,
      region: item.region,
    });
  };

  const handleQuickSpan = (newSpan: number) => {
    setSpanKm(newSpan);
    if (!aoi) return;
    const { polygon, areaKm2 } = createSquareAoi(aoi.center, newSpan);
    flyToAoi(aoi.center, areaKm2);
    void reverseGeocodeAndSet(aoi.center, polygon, aoi.mode, newSpan, {
      name: aoi.name,
      country: aoi.country,
      region: aoi.region,
    });
  };

  const handleClear = () => {
    setDraftPoints([]);
    setHoverPoint(null);
    setCandidates([]);
    setSearchError(null);
    onSelectAoi(null);
  };

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const layerButtons: MapLayerMode[] = ['hybrid', 'satellite', 'roadmap', 'terrain'];
  const layerLabels: Record<MapLayerMode, string> = {
    hybrid: 'Hybrid',
    satellite: 'Satellite',
    roadmap: 'Roadmap',
    terrain: 'Terrain',
  };

  const aoiModeLabel = useMemo(() => {
    if (!aoi) return '';
    const cap = aoi.mode.charAt(0).toUpperCase() + aoi.mode.slice(1);
    return `Mode: ${cap} · ${aoi.polygon.length} boundary vertices`;
  }, [aoi]);

  return (
    <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
            Earth Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Search any village, city, or coordinates worldwide via OpenStreetMap, click on the map, or draw an Area of Interest polygon.
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="relative flex w-full lg:w-[460px] gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              aria-label="Search worldwide location or coordinates"
              placeholder="Search city, village, country, or lat, lng..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0B1324] pl-10 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {searching ? 'Searching...' : 'Search'}
          </button>

          {candidates.length > 1 && (
            <button
              type="button"
              onClick={() => setShowCandidates((v) => !v)}
              className="rounded-lg border border-slate-700 bg-[#0B1324] px-3 py-2.5 text-xs font-mono text-cyan-300 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              {candidates.length} matches
            </button>
          )}

          {showCandidates && candidates.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-lg border border-slate-700 bg-[#0B1324] shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] font-mono text-slate-400">
                <span>OpenStreetMap Matches</span>
                <button
                  type="button"
                  onClick={() => setShowCandidates(false)}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {candidates.map((c, idx) => (
                <button
                  key={`${c.lat}-${c.lng}-${idx}`}
                  type="button"
                  onClick={() => handleSelectCandidate(c)}
                  className="w-full text-left px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800/80 border-b border-slate-800/50 last:border-b-0 cursor-pointer"
                >
                  <div className="font-semibold text-cyan-300">{c.name}</div>
                  <div className="text-[11px] text-slate-400 truncate">{c.displayName}</div>
                </button>
              ))}
            </div>
          )}
        </form>
      </div>

      {searchError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200"
        >
          {searchError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 xl:col-span-9 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0B1324] px-3 py-2">
            <div role="group" aria-label="Map layer view" className="flex flex-wrap items-center gap-1">
              {layerButtons.map((layer) => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => setMapLayer(layer)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mapLayer === layer
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {layerLabels[layer]}
                </button>
              ))}
            </div>

            <div role="group" aria-label="Area of Interest tools" className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDrawTool('click');
                  setDraftPoints([]);
                  setHoverPoint(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  drawTool === 'click'
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Click Location</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawTool('polygon');
                  setDraftPoints([]);
                  setHoverPoint(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  drawTool === 'polygon'
                    ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Hexagon className="w-3.5 h-3.5" />
                <span>Draw Polygon</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawTool('rectangle');
                  setDraftPoints([]);
                  setHoverPoint(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  drawTool === 'rectangle'
                    ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Square className="w-3.5 h-3.5" />
                <span>Draw Rectangle</span>
              </button>

              {aoi && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div
            ref={wrapperRef}
            className="relative flex-1 min-h-[540px] overflow-hidden rounded-xl border border-slate-800 bg-[#060B16]"
          >
            <div
              ref={mapContainerRef}
              data-testid="maplibre-explorer"
              aria-label="Interactive MapLibre GL JS OpenStreetMap Explorer"
              className="h-full w-full min-h-[540px]"
            />

            {/* Top-right fullscreen toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen view"
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#0B1324]/90 text-slate-200 hover:bg-slate-800 shadow-md cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* Drawing instructions HUD */}
            {(drawTool === 'polygon' || drawTool === 'rectangle') && (
              <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-cyan-500/50 bg-[#0B1324]/95 px-3.5 py-2 text-xs text-slate-200 shadow-lg">
                {drawTool === 'polygon' ? (
                  <>
                    <span>
                      Click vertices on the map ({draftPoints.length} placed). Double-click or click first point to finish.
                    </span>
                    {draftPoints.length >= 3 && (
                      <button
                        type="button"
                        onClick={() => finalizePolygon(draftPoints, 'polygon')}
                        className="rounded bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-400 cursor-pointer"
                      >
                        Finish Polygon
                      </button>
                    )}
                  </>
                ) : (
                  <span>
                    {draftPoints.length === 0
                      ? 'Click first corner of AOI rectangle on the map.'
                      : 'Move cursor and click opposite corner to lock rectangle.'}
                  </span>
                )}
              </div>
            )}

            {/* Live cursor coordinate telemetry */}
            {cursorCoords && (
              <div className="pointer-events-none absolute left-3 bottom-9 z-10 rounded border border-slate-700/80 bg-[#060B16]/85 px-2.5 py-1 font-mono text-[11px] text-cyan-300 tabular-nums">
                {cursorCoords.lat.toFixed(4)}°, {cursorCoords.lng.toFixed(4)}°
              </div>
            )}
          </div>
        </div>

        <aside className="lg:col-span-4 xl:col-span-3 flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B1324] p-5">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Selected Area Details
              </h2>
              <span className="text-xs font-mono text-cyan-400">{layerLabels[mapLayer]}</span>
            </div>

            {!aoi ? (
              <div className="py-16 text-center space-y-2.5">
                <MapPin className="w-7 h-7 text-slate-500 mx-auto" />
                <p className="text-sm font-medium text-slate-200">No location selected yet</p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Click anywhere on Earth, search for a village or city above, or draw a polygon/rectangle AOI to begin.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">Location Name</div>
                  <div className="mt-0.5 text-base font-semibold text-slate-100">{aoi.name}</div>
                  <div className="text-xs font-mono text-slate-400 tabular-nums">
                    {aoi.center.lat.toFixed(4)}, {aoi.center.lng.toFixed(4)}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80">
                  <div>
                    <div className="text-[11px] font-mono text-slate-400">Country</div>
                    <div className="mt-0.5 text-xs font-medium text-slate-200">{aoi.country}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono text-slate-400">Region</div>
                    <div className="mt-0.5 text-xs font-medium text-slate-200">{aoi.region}</div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-[11px] font-mono text-slate-400">Coordinates</div>
                  <div className="mt-0.5 text-xs font-mono font-medium text-cyan-300 tabular-nums">
                    {formatCoords(aoi.center)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {aoi.center.lat.toFixed(5)}, {aoi.center.lng.toFixed(5)}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-[11px] font-mono text-slate-400">
                    Selected Geographical Area
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="text-2xl font-mono font-bold text-emerald-400 tabular-nums">
                      {aoi.areaKm2.toFixed(2)}
                    </span>
                    <span className="text-xs font-mono text-slate-400">km²</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono text-slate-400">{aoiModeLabel}</div>
                </div>

                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-[11px] font-mono text-slate-400 mb-2">
                    Quick AOI Span Radius
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {QUICK_SPANS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => handleQuickSpan(sp)}
                        className={`rounded-md border py-1.5 text-xs font-mono font-medium transition-colors cursor-pointer ${
                          aoi.spanKm === sp
                            ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                            : 'border-slate-700 bg-[#060B16] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {sp}×{sp} km
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-[11px] font-mono text-slate-400">Current Map View</div>
                  <div className="mt-0.5 text-xs font-medium text-slate-200">
                    {MAP_LAYER_DESCRIPTIONS[mapLayer]}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 space-y-2.5 pt-4 border-t border-slate-800">
            <button
              type="button"
              disabled={!aoi}
              onClick={onContinue}
              data-testid="continue-to-prediction-btn"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 px-4 py-3 text-xs font-bold text-slate-950 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              <span>CONTINUE TO PREDICTION</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={!aoi}
              onClick={() => setShowMultiEpochModal(true)}
              data-testid="open-ref-image-prediction-btn"
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#060B16] px-4 py-2 text-xs font-medium text-cyan-300 hover:border-cyan-400/50 hover:bg-slate-800/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>
                {aoi ? `Multi-Epoch Imagery (${aoi.name})` : 'Select Place for Multi-Epoch Preview'}
              </span>
            </button>
          </div>
        </aside>
      </div>

      {showMultiEpochModal && aoi && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Multi-epoch satellite imagery prediction for ${aoi.name}`}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/90 p-4 sm:p-6"
        >
          <div className="w-full max-w-[1200px] my-4">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowMultiEpochModal(false)}
                aria-label="Close multi-epoch imagery preview"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1324] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close Preview</span>
              </button>
            </div>
            <MultiEpochComparison aoi={aoi} baselineYear={2018} defaultTargetYear={2032} />
          </div>
        </div>
      )}
    </main>
  );
}
