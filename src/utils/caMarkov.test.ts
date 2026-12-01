import test from 'node:test';
import assert from 'node:assert/strict';
import { runCaMarkovSimulation } from './caMarkov';
import { createSquareAoi } from './geo';
import type { AoiSelection, SatelliteArchiveInfo } from '../types/geospatial';

function buildFixture(lat: number, lng: number): { aoi: AoiSelection; sat: SatelliteArchiveInfo } {
  const { polygon, bounds, areaKm2 } = createSquareAoi({ lat, lng }, 8);
  return {
    aoi: {
      name: 'Test Region',
      country: 'Test Country',
      region: 'Test Province',
      center: { lat, lng },
      bounds,
      polygon,
      areaKm2,
      mode: 'search',
      spanKm: 8,
    },
    sat: {
      dataStatus: 'READY',
      latestObservationDate: '2025-11-15',
      cloudCoverPct: 4.2,
      elevationMinM: 4,
      elevationMaxM: 68,
      annualRainfallMm: 1280,
      availableBaselineYears: [2016, 2018, 2020, 2022, 2024],
      dataSources: ['Sentinel-2 L2A', 'Landsat 8/9 OLI', 'OpenStreetMap Vector Basemap'],
      biomeHint: 'Coastal Subtropical Basin',
    },
  };
}

test('runCaMarkovSimulation conserves total AOI area across epochs', () => {
  const { aoi, sat } = buildFixture(19.076, 72.8777);
  const res = runCaMarkovSimulation({
    aoi,
    satellite: sat,
    baselineYear: 2018,
    targetYear: 2032,
    categories: ['land_transformation', 'urban_expansion', 'deforestation_vegetation'],
    gridSize: 32,
  });

  const sumBaseline = res.baseline.stats.reduce((s, x) => s + x.areaKm2, 0);
  const sumCurrent = res.current.stats.reduce((s, x) => s + x.areaKm2, 0);
  const sumFuture = res.future.stats.reduce((s, x) => s + x.areaKm2, 0);

  assert.ok(Math.abs(sumBaseline - aoi.areaKm2) < 0.2, `Baseline sum ${sumBaseline} vs ${aoi.areaKm2}`);
  assert.ok(Math.abs(sumCurrent - aoi.areaKm2) < 0.2, `Current sum ${sumCurrent} vs ${aoi.areaKm2}`);
  assert.ok(Math.abs(sumFuture - aoi.areaKm2) < 0.2, `Future sum ${sumFuture} vs ${aoi.areaKm2}`);
  assert.equal(res.quadrantHotspots.length, 4);
  assert.equal(res.floodMetrics.enabled, false);
});

test('runCaMarkovSimulation masks cells outside non-rectangular triangle polygon', () => {
  const triangle = [
    { lat: 25.24, lng: 55.27 },
    { lat: 25.17, lng: 55.31 },
    { lat: 25.17, lng: 55.23 },
  ];
  const aoi: AoiSelection = {
    name: 'Triangle AOI',
    country: 'UAE',
    region: 'Dubai',
    center: { lat: 25.193, lng: 55.27 },
    bounds: { north: 25.24, south: 25.17, east: 55.31, west: 55.23 },
    polygon: triangle,
    areaKm2: 31.2,
    mode: 'polygon',
  };
  const { sat } = buildFixture(25.193, 55.27);
  const res = runCaMarkovSimulation({
    aoi,
    satellite: sat,
    baselineYear: 2018,
    targetYear: 2035,
    categories: ['flood_risk', 'urban_expansion'],
    gridSize: 24,
  });

  const maskedCells = res.baseline.grid.filter((v) => v === -1).length;
  assert.ok(maskedCells > 50, 'Expected cells outside triangle polygon to be masked with -1');
  assert.equal(res.floodMetrics.enabled, true);
  assert.ok(res.floodMetrics.lowLyingAreaKm2 > 0);
});
