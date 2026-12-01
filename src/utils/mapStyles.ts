import type { StyleSpecification } from 'maplibre-gl';
import type { MapLayerMode } from '../types/geospatial';

export const MAP_LAYER_DESCRIPTIONS: Record<MapLayerMode, string> = {
  hybrid: 'Hybrid Satellite (Esri Imagery + Boundaries & Roads)',
  satellite: 'Pure Optical Satellite (Esri World Imagery)',
  roadmap: 'OpenStreetMap Standard Roadmap',
  terrain: 'OpenTopoMap Elevation & Terrain Contours',
};

export function buildMapLibreStyle(mode: MapLayerMode): StyleSpecification {
  if (mode === 'satellite') {
    return {
      version: 8,
      sources: {
        'esri-satellite': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
        },
      },
      layers: [
        {
          id: 'satellite-base',
          type: 'raster',
          source: 'esri-satellite',
          minzoom: 0,
          maxzoom: 22,
        },
      ],
    };
  }

  if (mode === 'roadmap') {
    return {
      version: 8,
      sources: {
        'osm-standard': {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 19,
          attribution: '© OpenStreetMap contributors',
        },
      },
      layers: [
        {
          id: 'osm-roadmap-base',
          type: 'raster',
          source: 'osm-standard',
          minzoom: 0,
          maxzoom: 22,
        },
      ],
    };
  }

  if (mode === 'terrain') {
    return {
      version: 8,
      sources: {
        opentopomap: {
          type: 'raster',
          tiles: ['https://tile.opentopomap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 17,
          attribution: 'Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap',
        },
      },
      layers: [
        {
          id: 'terrain-base',
          type: 'raster',
          source: 'opentopomap',
          minzoom: 0,
          maxzoom: 22,
        },
      ],
    };
  }

  // Default: 'hybrid' — Esri World Imagery + Esri Reference Transportation & Boundaries/Places (no API key required)
  return {
    version: 8,
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagery © Esri | Geo-Reference © OpenStreetMap',
      },
      'esri-transportation': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
      },
      'esri-labels': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
      },
    },
    layers: [
      {
        id: 'satellite-base',
        type: 'raster',
        source: 'esri-satellite',
        minzoom: 0,
        maxzoom: 22,
      },
      {
        id: 'transportation-overlay',
        type: 'raster',
        source: 'esri-transportation',
        minzoom: 0,
        maxzoom: 22,
        paint: {
          'raster-opacity': 0.78,
        },
      },
      {
        id: 'labels-overlay',
        type: 'raster',
        source: 'esri-labels',
        minzoom: 0,
        maxzoom: 22,
        paint: {
          'raster-opacity': 0.95,
        },
      },
    ],
  };
}
