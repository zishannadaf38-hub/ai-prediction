import type { BoundingBox, LatLng } from '../types/geospatial';

const EARTH_RADIUS_KM = 6371.0088;

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function clampLat(lat: number): number {
  return Math.max(-85, Math.min(85, lat));
}

export function normalizeLng(lng: number): number {
  if (lng >= -180 && lng <= 180) return lng;
  let n = ((lng + 180) % 360 + 360) % 360 - 180;
  if (n === -180 && lng > 0) n = 180;
  return n;
}

export function parseCoordinateInput(raw: string): LatLng | null {
  const cleaned = raw
    .trim()
    .replace(/°/g, ' ')
    .replace(/[NS]/gi, (m) => ` ${m.toUpperCase()} `)
    .replace(/[EW]/gi, (m) => ` ${m.toUpperCase()} `);

  // Pattern with N/S and E/W hemispheres
  const hemiMatch = cleaned.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*([NS])?\s*[,\s;]+\s*(-?\d+(?:\.\d+)?)\s*([EW])?\s*$/i,
  );
  if (!hemiMatch) return null;

  let lat = Number(hemiMatch[1]);
  const latHemi = hemiMatch[2]?.toUpperCase();
  let lng = Number(hemiMatch[3]);
  const lngHemi = hemiMatch[4]?.toUpperCase();

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (latHemi === 'S') lat = -Math.abs(lat);
  if (latHemi === 'N') lat = Math.abs(lat);
  if (lngHemi === 'W') lng = -Math.abs(lng);
  if (lngHemi === 'E') lng = Math.abs(lng);

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat: clampLat(lat), lng: normalizeLng(lng) };
}

export function computePolygonBounds(polygon: LatLng[]): BoundingBox {
  if (polygon.length === 0) {
    return { north: 0, south: 0, east: 0, west: 0 };
  }
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  for (const pt of polygon) {
    if (pt.lat > north) north = pt.lat;
    if (pt.lat < south) south = pt.lat;
    if (pt.lng > east) east = pt.lng;
    if (pt.lng < west) west = pt.lng;
  }
  return { north, south, east, west };
}

export function computePolygonCenter(polygon: LatLng[]): LatLng {
  if (polygon.length === 0) return { lat: 0, lng: 0 };
  let sumLat = 0;
  let sumLng = 0;
  for (const pt of polygon) {
    sumLat += pt.lat;
    sumLng += pt.lng;
  }
  return {
    lat: sumLat / polygon.length,
    lng: sumLng / polygon.length,
  };
}

/**
 * Computes approximate geodesic polygon area in km² using spherical projection
 * around the polygon centroid.
 */
export function computePolygonAreaKm2(polygon: LatLng[]): number {
  if (polygon.length < 3) return 0;
  const center = computePolygonCenter(polygon);
  const cosLat = Math.max(0.05, Math.cos(degToRad(center.lat)));
  const kmPerDegLat = (Math.PI * EARTH_RADIUS_KM) / 180;
  const kmPerDegLng = kmPerDegLat * cosLat;

  let area2 = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p1 = polygon[i];
    const p2 = polygon[(i + 1) % polygon.length];
    const x1 = (p1.lng - center.lng) * kmPerDegLng;
    const y1 = (p1.lat - center.lat) * kmPerDegLat;
    const x2 = (p2.lng - center.lng) * kmPerDegLng;
    const y2 = (p2.lat - center.lat) * kmPerDegLat;
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.round((Math.abs(area2) / 2) * 100) / 100;
}

export function createSquareAoi(
  center: LatLng,
  spanKm: number,
): { polygon: LatLng[]; bounds: BoundingBox; areaKm2: number } {
  const halfKm = spanKm / 2;
  const kmPerDegLat = (Math.PI * EARTH_RADIUS_KM) / 180;
  const cosLat = Math.max(0.08, Math.cos(degToRad(center.lat)));
  const kmPerDegLng = kmPerDegLat * cosLat;

  const dLat = halfKm / kmPerDegLat;
  const dLng = halfKm / kmPerDegLng;

  const north = clampLat(center.lat + dLat);
  const south = clampLat(center.lat - dLat);
  const east = normalizeLng(center.lng + dLng);
  const west = normalizeLng(center.lng - dLng);

  const polygon: LatLng[] = [
    { lat: north, lng: west },
    { lat: north, lng: east },
    { lat: south, lng: east },
    { lat: south, lng: west },
  ];

  return {
    polygon,
    bounds: { north, south, east, west },
    areaKm2: computePolygonAreaKm2(polygon),
  };
}

export function createRectanglePolygon(cornerA: LatLng, cornerB: LatLng): LatLng[] {
  const north = Math.max(cornerA.lat, cornerB.lat);
  const south = Math.min(cornerA.lat, cornerB.lat);
  const east = Math.max(cornerA.lng, cornerB.lng);
  const west = Math.min(cornerA.lng, cornerB.lng);
  return [
    { lat: north, lng: west },
    { lat: north, lng: east },
    { lat: south, lng: east },
    { lat: south, lng: west },
  ];
}

export function isPointInPolygon(pt: LatLng, polygon: LatLng[]): boolean {
  if (polygon.length < 3) return true;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersect =
      yi > pt.lat !== yj > pt.lat &&
      pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function formatCoords(center: LatLng): string {
  const latDir = center.lat >= 0 ? 'N' : 'S';
  const lngDir = center.lng >= 0 ? 'E' : 'W';
  return `${Math.abs(center.lat).toFixed(4)}° ${latDir}, ${Math.abs(center.lng).toFixed(4)}° ${lngDir}`;
}

export function getZoomForAreaKm2(areaKm2: number): number {
  if (areaKm2 < 8) return 13.2;
  if (areaKm2 < 35) return 12.2;
  if (areaKm2 < 120) return 11.2;
  if (areaKm2 < 450) return 10.2;
  return 9.2;
}
