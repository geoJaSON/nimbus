// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { PointInspectorPanel, InspectHomeButton } from '../src/components/PointInspector/PointInspectorPanel';
import { inspectWeather } from '../src/lib/pointInspection';
import { useAlertStore } from '../src/store/alertStore';
import { useSpcStore } from '../src/store/spcStore';
import { usePointInspectorStore } from '../src/store/pointInspectorStore';
import { useUIStore } from '../src/store/uiStore';
import { useSettingsStore } from '../src/store/settingsStore';
import type { LocalStormReport, SpcOutlookFeature, WeatherAlert } from '../src/types';

const now = Date.UTC(2026, 11, 2, 12);
const point = { lat: 0, lon: 0 };
const square = (x: number, y: number, radius: number) =>
  [
    [x - radius, y - radius], [x + radius, y - radius], [x + radius, y + radius],
    [x - radius, y + radius], [x - radius, y - radius],
  ];
const outer = square(0, 0, 2);
const inside: GeoJSON.MultiPolygon = { type: 'MultiPolygon', coordinates: [[square(8, 8, 1)], [outer]] };
const hole: GeoJSON.Polygon = { type: 'Polygon', coordinates: [outer, square(0, 0, 0.5)] };

function alert(id: string, polygon: WeatherAlert['polygon'], expiry = now + 1): WeatherAlert {
  return {
    id, event: 'Tornado Watch', severity: 'Severe', expires: new Date(expiry), polygon,
    issued: new Date(now - 100), affectedZones: [], areaDescription: '', headline: '',
    description: '', instruction: '', wfo: '',
  };
}

function outlook(label: string, geometry: SpcOutlookFeature['geometry']): SpcOutlookFeature {
  return { label, geometry, label2: label, fill: '#fff', stroke: '#000' };
}

function report(id: string, lon: number, minutesAgo: number): LocalStormReport {
  return {
    id, lon, lat: 0, time: new Date(now - minutesAgo * 60_000),
    type: 'HAIL', magnitude: '1 IN', location: 'Example', remarks: '', source: '',
  };
}

afterEach(() => {
  usePointInspectorStore.getState().close();
  useAlertStore.setState(useAlertStore.getInitialState());
  useSpcStore.setState(useSpcStore.getInitialState());
  useSettingsStore.getState().setHomeLocation(null);
  useUIStore.setState(useUIStore.getInitialState());
  vi.unstubAllGlobals();
});

it('matches multipolygons and edges, respects holes and expiry, and selects the highest covering risk', () => {
  const edge: GeoJSON.Polygon = { type: 'Polygon', coordinates: [square(1, 0, 1)] };
  const result = inspectWeather(point, [
    alert('mapped', inside), alert('on boundary', edge), alert('hole', hole),
    alert('expired', inside, now), alert('pending', null), alert('expired unmapped', null, now),
  ], [outlook('HIGH', hole), outlook('SLGT', inside), outlook('MDT', inside)], [], now);
  expect(result.coveringAlerts.map((a) => a.id)).toEqual(['mapped', 'on boundary']);
  expect(result.missingBoundaries).toBe(1);
  expect(result.outlookFeature?.label).toBe('MDT');
});

it('returns 12-hour reports inside the 50-mile radius in distance order', () => {
  const result = inspectWeather(point, [], [], [
    report('further', 0.7, 5), report('outside', 0.8, 5), report('old', 0, 721),
    report('same place', 0, 720), report('future', 0, -1), report('close', 0.1, 15),
  ], now);
  expect(result.nearby.map(({ report }) => report.id)).toEqual(['same place', 'close', 'further']);
  expect(result.nearby[1].miles).toBeCloseTo(6.91, 1);
});

it('distinguishes unavailable, loading and retained results in the panel', () => {
  usePointInspectorStore.getState().inspect(point);
  useAlertStore.getState().markUnavailable();
  useSpcStore.getState().setLsrs([], new Date(now));
  useSpcStore.getState().markLsrsFailed();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const element = document.createElement('div');
  const root = createRoot(element);
  try {
    act(() => root.render(createElement(PointInspectorPanel)));
    expect(element.textContent).toContain('Feed unavailable');
    expect(element.textContent).toContain('Loading…');
    expect(element.textContent).toContain('Stale · last updated 2026-12-02 12:00Z');
    expect(element.textContent).not.toContain('No mapped watches');
    expect(element.textContent).not.toContain('Outside the mapped outlook areas');
  } finally {
    act(() => root.unmount());
  }
});

it('opens and focuses the saved home from its shortcut, and clears the selection on close', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const element = document.createElement('div');
  const root = createRoot(element);
  try {
    act(() => root.render(createElement(InspectHomeButton)));
    expect(element.querySelector('button')?.disabled).toBe(true);
    const home = { lat: 30, lon: -95 };
    act(() => useSettingsStore.getState().setHomeLocation(home));
    act(() => element.querySelector('button')!.click());
    expect(usePointInspectorStore.getState()).toMatchObject({ open: true, point: home });
    expect(useUIStore.getState().mapFocus).toMatchObject({ kind: 'point', ...home });
    usePointInspectorStore.getState().inspect({ lat: 10, lon: 265 });
    expect(usePointInspectorStore.getState().point).toEqual({ lat: 10, lon: -95 });
    usePointInspectorStore.getState().close();
    expect(usePointInspectorStore.getState()).toMatchObject({ open: false, point: null });
  } finally {
    act(() => root.unmount());
  }
});
