import { useMemo } from 'react';
import { create } from 'zustand';
import { DEFAULT_LSR_FILTERS, LSR_BIN_MS, queryLsrs, type LsrFilters } from '../lib/lsrQuery';
import { useRadarStore } from '../store/radarStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSpcStore } from '../store/spcStore';

interface ReportQueryState {
  filters: LsrFilters;
  binStart: number | null;
  now: number;
  changeFilters: (patch: Partial<LsrFilters>) => void;
  selectBin: (start: number | null) => void;
  tick: () => void;
}

export const useLsrFilters = create<ReportQueryState>((set) => ({
  filters: DEFAULT_LSR_FILTERS,
  binStart: null,
  now: Date.now(),
  changeFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch }, binStart: null })),
  selectBin: (binStart) => set({ binStart }),
  tick: () => set((s) => {
    const now = Date.now();
    const since = now - s.filters.hours * 3_600_000;
    return { now, binStart: s.binStart !== null && s.binStart + LSR_BIN_MS <= since ? null : s.binStart };
  }),
}));

export function useLsrQuery() {
  const reports = useSpcStore((s) => s.lsrs);
  const fetchedAt = useSpcStore((s) => s.lsrFetchedAt);
  const station = useRadarStore((s) => s.station);
  const home = useSettingsStore((s) => s.homeLocation);
  const filters = useLsrFilters((s) => s.filters);
  const binStart = useLsrFilters((s) => s.binStart);
  const tickTime = useLsrFilters((s) => s.now);
  const now = Math.max(tickTime, fetchedAt?.getTime() ?? 0);
  return useMemo(() => queryLsrs(reports, filters, station, home, now, binStart),
    [reports, filters, station, home, now, binStart]);
}
