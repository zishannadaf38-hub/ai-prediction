import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePolygonAreaKm2,
  computePolygonBounds,
  createRectanglePolygon,
  createSquareAoi,
  formatCoords,
  getZoomForAreaKm2,
  isPointInPolygon,
  parseCoordinateInput,
} from './geo';

test('parseCoordinateInput parses decimal and hemisphere coordinates', () => {
  assert.deepEqual(parseCoordinateInput('25.2048, 55.2708'), { lat: 25.2048, lng: 55.2708 });
  assert.deepEqual(parseCoordinateInput('33.8688° S, 151.2093° E'), { lat: -33.8688, lng: 151.2093 });
  assert.deepEqual(parseCoordinateInput('40.7128 N 74.0060 W'), { lat: 40.7128, lng: -74.006 });
  assert.equal(parseCoordinateInput('Dubai'), null);
  assert.equal(parseCoordinateInput('95.0, 200.0'), null);
});

test('createSquareAoi produces accurate geodesic area for 4km, 8km, and 16km spans', () => {
  const center = { lat: 25.2048, lng: 55.2708 };
  const aoi4 = createSquareAoi(center, 4);
  const aoi8 = createSquareAoi(center, 8);
  const aoi16 = createSquareAoi(center, 16);

  assert.equal(aoi4.polygon.length, 4);
  assert.ok(aoi4.areaKm2 > 15.5 && aoi4.areaKm2 < 16.5, `Expected ~16 km², got ${aoi4.areaKm2}`);
  assert.ok(aoi8.areaKm2 > 62.5 && aoi8.areaKm2 < 65.5, `Expected ~64 km², got ${aoi8.areaKm2}`);
  assert.ok(aoi16.areaKm2 > 250 && aoi16.areaKm2 < 262, `Expected ~256 km², got ${aoi16.areaKm2}`);
});

test('createRectanglePolygon and isPointInPolygon validate bounds containment', () => {
  const poly = createRectanglePolygon({ lat: 19.0, lng: 72.8 }, { lat: 19.1, lng: 72.9 });
  const bounds = computePolygonBounds(poly);
  assert.equal(bounds.north, 19.1);
  assert.equal(bounds.south, 19.0);
  assert.equal(bounds.east, 72.9);
  assert.equal(bounds.west, 72.8);
  assert.equal(isPointInPolygon({ lat: 19.05, lng: 72.85 }, poly), true);
  assert.equal(isPointInPolygon({ lat: 19.25, lng: 72.85 }, poly), false);
  assert.ok(computePolygonAreaKm2(poly) > 100);
});

test('formatCoords and getZoomForAreaKm2 format consistently', () => {
  assert.equal(formatCoords({ lat: 25.2048, lng: 55.2708 }), '25.2048° N, 55.2708° E');
  assert.equal(formatCoords({ lat: -23.5505, lng: -46.6333 }), '23.5505° S, 46.6333° W');
  assert.ok(getZoomForAreaKm2(4) > getZoomForAreaKm2(64));
  assert.ok(getZoomForAreaKm2(64) > getZoomForAreaKm2(256));
});
