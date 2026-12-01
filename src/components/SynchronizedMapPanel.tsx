import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { BoundingBox, LatLng, MapLayerMode } from '../types/geospatial';
import { DIFFERENCE_META, LAND_COVER_META } from '../utils/caMarkov';
import { ensureMapLibreWorker } from '../utils/mapLibreSetup';
import { buildMapLibreStyle } from '../utils/mapStyles';

export interface MapCameraState {
  center: LatLng;
  zoom: number;
  bearing: number;
  pitch: number;
}

interface SynchronizedMapPanelProps {
  panelId: string;
  mapLayer: MapLayerMode;
  camera: MapCameraState;
  isInteractive?: boolean;
  onCameraChange?: (next: MapCameraState) => void;
  grid: number[];
  gridSize: number;
  bounds: BoundingBox;
  polygon: LatLng[];
  overlayMode: 'landcover' | 'difference';
  opacity: number;
}

function renderGridToDataUrl(
  grid: number[],
  gridSize: number,
  mode: 'landcover' | 'difference',
): string {
  if (typeof document === 'undefined') return '';
  const scale = 6;
  const canvas = document.createElement('canvas');
  canvas.width = gridSize * scale;
  canvas.height = gridSize * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const val = grid[r * gridSize + c];
      if (val < 0) continue;

      if (mode === 'landcover') {
        const meta = LAND_COVER_META[val as 0 | 1 | 2 | 3 | 4];
        ctx.fillStyle = meta?.color ?? '#64748B';
      } else {
        if (val === 0) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
          ctx.fillRect(c * scale, r * scale, scale, scale);
          continue;
        }
        const meta = DIFFERENCE_META[val as 1 | 2 | 3 | 4 | 5 | 6];
        ctx.fillStyle = meta?.color ?? '#EF4444';
      }
      ctx.fillRect(c * scale, r * scale, scale, scale);
    }
  }
  return canvas.toDataURL('image/png');
}

interface BoundaryFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: {
      type: 'Polygon';
      coordinates: number[][][];
    };
  }>;
}

function toBoundaryGeoJson(polygon: LatLng[]): BoundaryFeatureCollection {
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

export function SynchronizedMapPanel({
  panelId,
  mapLayer,
  camera,
  isInteractive = true,
  onCameraChange,
  grid,
  gridSize,
  bounds,
  polygon,
  overlayMode,
  opacity,
}: SynchronizedMapPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const suppressMoveRef = useRef(false);
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;

  const dataUrl = useMemo(
    () => renderGridToDataUrl(grid, gridSize, overlayMode),
    [grid, gridSize, overlayMode],
  );
  const boundaryGeoJson = useMemo(() => toBoundaryGeoJson(polygon), [polygon]);

  const opacityRef = useRef(opacity);
  opacityRef.current = opacity;
  const dataUrlRef = useRef(dataUrl);
  dataUrlRef.current = dataUrl;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const boundaryRef = useRef(boundaryGeoJson);
  boundaryRef.current = boundaryGeoJson;
  const styleReadyRef = useRef(false);

  const applyOverlays = (map: maplibregl.Map) => {
    if (!styleReadyRef.current) return;

    const b = boundsRef.current;
    const coords: [[number, number], [number, number], [number, number], [number, number]] = [
      [b.west, b.north],
      [b.east, b.north],
      [b.east, b.south],
      [b.west, b.south],
    ];

    if (dataUrlRef.current) {
      const imgSrc = map.getSource('ca-grid-source') as maplibregl.ImageSource | undefined;
      if (imgSrc) {
        imgSrc.updateImage({ url: dataUrlRef.current, coordinates: coords });
      } else {
        map.addSource('ca-grid-source', {
          type: 'image',
          url: dataUrlRef.current,
          coordinates: coords,
        });
        map.addLayer({
          id: 'ca-grid-layer',
          type: 'raster',
          source: 'ca-grid-source',
          paint: {
            'raster-opacity': opacityRef.current,
            'raster-resampling': 'nearest',
          },
        });
      }
      if (map.getLayer('ca-grid-layer')) {
        map.setPaintProperty('ca-grid-layer', 'raster-opacity', opacityRef.current);
      }
    }

    const polySrc = map.getSource('aoi-outline-source') as maplibregl.GeoJSONSource | undefined;
    const polyData = boundaryRef.current as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0];
    if (polySrc) {
      polySrc.setData(polyData);
    } else {
      map.addSource('aoi-outline-source', {
        type: 'geojson',
        data: polyData,
      });
      map.addLayer({
        id: 'aoi-outline-layer',
        type: 'line',
        source: 'aoi-outline-source',
        paint: {
          'line-color': '#22d3ee',
          'line-width': 2,
          'line-opacity': 0.95,
        },
      });
    }
  };

  // Mount MapLibre GL JS instance once
  useEffect(() => {
    if (!containerRef.current) return;
    ensureMapLibreWorker();

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapLibreStyle(mapLayer),
      center: [camera.center.lng, camera.center.lat],
      zoom: camera.zoom,
      bearing: camera.bearing,
      pitch: camera.pitch,
      interactive: isInteractive,
      attributionControl: false,
    });

    styleReadyRef.current = false;
    map.on('style.load', () => {
      styleReadyRef.current = true;
      applyOverlays(map);
    });

    map.on('move', () => {
      if (suppressMoveRef.current) return;
      if (!onCameraChangeRef.current) return;
      const c = map.getCenter();
      onCameraChangeRef.current({
        center: { lat: c.lat, lng: c.lng },
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      });
    });

    mapRef.current = map;

    return () => {
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelId]);

  // Switch MapLibre base style on layer change
  const firstStyle = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstStyle.current) {
      firstStyle.current = false;
      return;
    }
    styleReadyRef.current = false;
    map.setStyle(buildMapLibreStyle(mapLayer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapLayer]);

  // Update raster opacity & grid overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    applyOverlays(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUrl, opacity, bounds, boundaryGeoJson]);

  // Synchronize external camera updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const curCenter = map.getCenter();
    const curZoom = map.getZoom();
    const curBearing = map.getBearing();
    const curPitch = map.getPitch();

    const closeEnough =
      Math.abs(curCenter.lat - camera.center.lat) < 1e-6 &&
      Math.abs(curCenter.lng - camera.center.lng) < 1e-6 &&
      Math.abs(curZoom - camera.zoom) < 1e-4 &&
      Math.abs(curBearing - camera.bearing) < 1e-3 &&
      Math.abs(curPitch - camera.pitch) < 1e-3;

    if (closeEnough) return;

    suppressMoveRef.current = true;
    map.jumpTo({
      center: [camera.center.lng, camera.center.lat],
      zoom: camera.zoom,
      bearing: camera.bearing,
      pitch: camera.pitch,
    });
    suppressMoveRef.current = false;
  }, [camera]);

  return (
    <div
      ref={containerRef}
      data-testid={panelId}
      className="h-full w-full bg-[#060B16]"
    />
  );
}
