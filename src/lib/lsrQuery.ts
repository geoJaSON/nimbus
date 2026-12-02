import type { LocalStormReport } from '../types';
import { haversineKm } from './stationList';
import { LSR_HOURS_BACK, LSR_RANGE_KM } from './lsrParsing';

export const LSR_BIN_MS = 30 * 60_000;
export const REPORT_TYPES: LocalStormReport['type'][] = ['TORNADO', 'HAIL', 'WIND', 'FLOOD', 'SNOW', 'OTHER'];
export const REPORT_RADII_MI = [25, 50, 100] as const;

export interface LsrFilters {
  type: 'ALL' | LocalStormReport['type'];
  hours: number;
  anchor: 'station' | 'home';
  radiusMiles: number | null;
}

export const DEFAULT_LSR_FILTERS: LsrFilters = {
  type: 'ALL', hours: LSR_HOURS_BACK, anchor: 'station', radiusMiles: null,
};

export interface ReportBin {
  start: number;
  count: number;
  byType: Partial<Record<LocalStormReport['type'], number>>;
}

interface Point { lat: number; lon: number }

export function queryLsrs(
  reports: LocalStormReport[],
  filters: LsrFilters,
  station: Point | null,
  home: Point | null,
  now: number,
  selectedBinStart: number | null,
) {
  const since = now - filters.hours * 3_600_000;
  const oldestBin = Math.floor(since / LSR_BIN_MS) * LSR_BIN_MS;
  const latestBin = Math.floor(now / LSR_BIN_MS) * LSR_BIN_MS;
  const bins: ReportBin[] = [];
  for (let start = oldestBin; start <= latestBin; start += LSR_BIN_MS) {
    bins.push({ start, count: 0, byType: {} });
  }

  const anchor = filters.anchor === 'home' ? home : station;
  const radiusKm = filters.radiusMiles === null ? LSR_RANGE_KM : filters.radiusMiles * 1.609344;
  const selectedBin = bins.find((bin) => bin.start === selectedBinStart);
  const visibleReports: LocalStormReport[] = [];
  for (const report of reports) {
    if (!anchor || (filters.type !== 'ALL' && filters.type !== report.type)) continue;
    const time = report.time.getTime();
    if (!Number.isFinite(time) || time < since || time > now) continue;
    if (haversineKm(anchor.lat, anchor.lon, report.lat, report.lon) > radiusKm) continue;
    const bin = bins[Math.floor((time - oldestBin) / LSR_BIN_MS)];
    bin.count++;
    bin.byType[report.type] = (bin.byType[report.type] ?? 0) + 1;
    if (!selectedBin || bin === selectedBin) visibleReports.push(report);
  }

  visibleReports.sort((a, b) => b.time.getTime() - a.time.getTime());
  return { bins, visibleReports, selectedBin, since, now };
}
