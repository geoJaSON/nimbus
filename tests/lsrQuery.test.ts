// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_LSR_FILTERS, LSR_BIN_MS, queryLsrs } from '../src/lib/lsrQuery';
import { LSRPanel } from '../src/components/LSRPanel/LSRPanel';
import { useLsrFilters } from '../src/hooks/useLsrQuery';
import { useRadarStore } from '../src/store/radarStore';
import { useSettingsStore } from '../src/store/settingsStore';
import { useSpcStore } from '../src/store/spcStore';
import type { LocalStormReport, RadarStation } from '../src/types';

const now = Date.UTC(2026, 11, 2, 12, 15);
const station: RadarStation = { id: 'KTLX', name: 'Test radar', lat: 35, lon: -97, elevation_m: 0, stationType: 'WSR-88D' };
const home = { lat: 43, lon: -89 };
function report(id: string, ageMin: number, type: LocalStormReport['type'], place = { lat: station.lat, lon: station.lon }): LocalStormReport {
  return { ...place, id, time: new Date(now - ageMin * 60_000), type, magnitude: '', source: '', remarks: id, location: id };
}
const reports = [
  report('radar snow', 30, 'SNOW'),
  report('home hail', 5, 'HAIL', home),
  report('home wind', 15, 'WIND', home),
  report('prior bin', 16, 'HAIL', home),
  report('exact cutoff', 180, 'HAIL', home),
  report('too old', 181, 'HAIL', home),
  report('far hail', 5, 'HAIL', { ...home, lat: 43.9 }),
  report('future', -1, 'HAIL', home),
];
const homeFilters = { ...DEFAULT_LSR_FILTERS, type: 'HAIL', anchor: 'home', hours: 3, radiusMiles: 50 } as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps the original radar scope and applies a time, type and statute-mile query at a distant home', () => {
  expect(queryLsrs(reports, DEFAULT_LSR_FILTERS, station, home, now, null).visibleReports.map((r) => r.id)).toEqual(['radar snow']);
  const query = queryLsrs(reports, homeFilters, station, home, now, null);
  expect(query.visibleReports.map((r) => r.id)).toEqual(['home hail', 'prior bin', 'exact cutoff']);
  expect(queryLsrs(reports, homeFilters, station, null, now, null).visibleReports).toEqual([]);
});

it('uses UTC half-hour bins, preserves the full chart when selected, and drops a bin that has aged out', () => {
  const currentBin = Date.UTC(2026, 11, 2, 12);
  const filters = { ...homeFilters, type: 'ALL' } as const;
  const all = queryLsrs(reports, filters, station, home, now, null);
  const query = queryLsrs(reports, filters, station, home, now, currentBin);
  expect(query.bins).toEqual(all.bins);
  expect(query.selectedBin).toEqual({ start: currentBin, count: 2, byType: { HAIL: 1, WIND: 1 } });
  expect(query.visibleReports.map((r) => r.id)).toEqual(['home hail', 'home wind']);
  expect(queryLsrs(reports, filters, station, home, now, currentBin - 8 * LSR_BIN_MS).visibleReports).toEqual(all.visibleReports);
});

it('updates report rows when changing the area and selecting or clearing a timeline bin', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  useLsrFilters.setState({ filters: DEFAULT_LSR_FILTERS, binStart: null, now });
  useRadarStore.setState({ station });
  useSettingsStore.setState({ homeLocation: home });
  useSpcStore.getState().setLsrs(reports, new Date(now));
  const element = document.createElement('div');
  const root = createRoot(element);
  try {
    act(() => root.render(createElement(LSRPanel, { onClose: () => {} })));
    expect(element.textContent).toContain('radar snow');
    const area = element.querySelector<HTMLSelectElement>('#lsr-area')!;
    act(() => { area.value = 'home-50'; area.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(element.textContent).toContain('prior bin');
    expect(element.textContent).not.toContain('radar snow');
    const bar = element.querySelector<HTMLButtonElement>('button[aria-label^="12:00Z–12:30Z"]')!;
    act(() => bar.click());
    expect(bar.getAttribute('aria-pressed')).toBe('true');
    expect(element.textContent).toContain('home hail');
    expect(element.textContent).not.toContain('prior bin');
    act(() => element.querySelector<HTMLButtonElement>('button[aria-label="Clear selected time bin"]')!.click());
    expect(element.textContent).toContain('prior bin');
    act(() => useSettingsStore.setState({ homeLocation: null }));
    expect(element.querySelector('optgroup[label^="Home"]')?.hasAttribute('disabled')).toBe(true);
  } finally {
    act(() => root.unmount());
    useLsrFilters.setState({ filters: DEFAULT_LSR_FILTERS, binStart: null });
    useSpcStore.getState().clearLsrs();
    useSettingsStore.setState({ homeLocation: null });
    useRadarStore.setState({ station: null });
  }
});
