// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { distance } from '@turf/turf';
import type { Map as RadarMap } from 'maplibre-gl';
import { afterEach, expect, it, vi } from 'vitest';
import { RadarCursorReadout, RangeRingsToggle, useRadarMeasurementLayers } from '../src/components/RadarMap/RadarMeasurements';
import { measurementFeatures, cursorReading } from '../src/lib/radarMeasurements';
import { projectPosition } from '../src/lib/scitData';
import { useRadarStore } from '../src/store/radarStore';
import { useScitStore } from '../src/store/scitStore';
import { useSettingsStore } from '../src/store/settingsStore';
import type { RadarStation, StormCell } from '../src/types';

const site: RadarStation = { id: 'KTLX', lat: 35.33, lon: -97.28, name: 'Oklahoma City', stationType: 'WSR-88D', elevation_m: 380 };
const movingCell = { id: 'E5', radarId: 'TLX', lat: 35, lon: -97, motionDir: 90, motionSpeed: 30 } as StormCell;

afterEach(() => {
  useRadarStore.setState({ station: null });
  useScitStore.getState().clearCells();
  useScitStore.setState({ showMotion: true, showCells: true });
  useSettingsStore.setState({ showRangeRings: false });
  vi.unstubAllGlobals();
});

it('draws three closed geodesic rings with correct radii even near the date line', () => {
  const origin = { ...site, lat: 65, lon: 179.8 };
  const features = measurementFeatures(origin, true, null).features;
  const rings = features.filter((f) => f.geometry.type === 'LineString');
  expect(rings).toHaveLength(3);
  for (const [index, ring] of rings.entries()) {
    const coordinates = (ring.geometry as GeoJSON.LineString).coordinates;
    expect(coordinates[0]).toEqual(coordinates.at(-1));
    for (const coord of coordinates) {
      expect(distance([origin.lon, origin.lat], coord, { units: 'nauticalmiles' })).toBeCloseTo([25, 50, 100][index], 5);
    }
  }
  expect(cursorReading(origin, -179.8, 65)).toMatch(/nm E of KTLX · 090°/);
  expect(cursorReading(origin, origin.lon, origin.lat)).toBe('0 nm from KTLX');
});

it('labels the selected moving cell, keeps the +30 min point on the vector endpoint and omits stationary cells', () => {
  const ticks = measurementFeatures(site, false, movingCell).features;
  expect(ticks.map((f) => f.properties?.label)).toEqual(['+10 min', '+20 min', '+30 min']);
  expect((ticks[2].geometry as GeoJSON.Point).coordinates).toEqual(projectPosition(35, -97, 90, 30, 30));
  expect(measurementFeatures(site, false, { ...movingCell, motionSpeed: 0 }).features).toEqual([]);
});

it('updates the overlay across selection, station, toggle and style changes and keeps the cursor reading current', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const sources = new Map<string, { setData: (v: GeoJSON.FeatureCollection) => void }>();
  const layers = new Set<string>();
  const listeners = new Map<string, (e?: object) => void>();
  let data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  let cursor = { lng: site.lon - 1, lat: site.lat };
  const labels = () => data.features.map((f) => f.properties?.label).filter(Boolean);
  const map = {
    getSource: (id: string) => sources.get(id),
    getLayer: (id: string) => layers.has(id),
    addLayer: (layer: { id: string }) => layers.add(layer.id),
    addSource: (id: string, source: { data: GeoJSON.FeatureCollection }) => {
      data = source.data;
      sources.set(id, { setData: (v) => { data = v; } });
    },
    unproject: () => cursor,
    on: (name: string, cb: (e?: object) => void) => listeners.set(name, cb),
    off: (name: string) => listeners.delete(name),
  } as unknown as RadarMap;
  const ref = { current: map };
  function View({ version }: { version: number }) {
    useRadarMeasurementLayers(ref, version);
    return createElement('div', null, createElement(RangeRingsToggle), createElement(RadarCursorReadout, { map }));
  }
  const el = document.createElement('div');
  const root = createRoot(el);
  try {
    useRadarStore.setState({ station: site });
    await act(() => root.render(createElement(View, { version: 1 })));
    await act(() => el.querySelector('button')!.click());
    expect(el.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
    expect(labels()).toContain('100 nm');
    await act(() => useScitStore.setState({ cells: [movingCell], selectedCellId: 'E5' }));
    expect(labels()).toContain('+10 min');
    sources.clear();
    layers.clear();
    await act(() => root.render(createElement(View, { version: 2 })));
    expect(layers.has('radar-measurement-labels')).toBe(true);
    expect(labels()).toContain('+30 min');
    await act(() => useScitStore.getState().toggleMotion());
    expect(labels()).not.toContain('+10 min');
    await act(() => listeners.get('mousemove')!({ point: { x: 10, y: 20 } }));
    expect(el.textContent).toContain('nm W of KTLX');
    cursor = { lng: site.lon, lat: site.lat + 1 };
    await act(() => listeners.get('move')!());
    expect(el.textContent).toContain('nm N of KTLX');
    await act(() => useRadarStore.setState({ station: { ...site, id: 'KHGX', lat: 29.47, lon: -95.08 } }));
    expect(labels()).toContain('KHGX');
    expect(el.textContent).toContain('of KHGX');
    await act(() => listeners.get('mouseout')!());
    expect(el.textContent).not.toContain('of KHGX');
    await act(() => el.querySelector('button')!.click());
    expect(data.features).toEqual([]);
  } finally {
    await act(() => root.unmount());
  }
});
