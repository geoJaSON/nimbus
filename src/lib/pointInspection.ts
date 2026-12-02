import { booleanPointInPolygon } from '@turf/turf';
import type { LocalStormReport, SpcOutlookFeature, WeatherAlert } from '../types';
import type { InspectPoint } from '../store/pointInspectorStore';
import { highestActiveCategory } from './spcOutlook';
import { haversineKm } from './stationList';
import { LSR_HOURS_BACK } from './lsrParsing';

export const INSPECT_RADIUS_MI = 50;
const KM_PER_MILE = 1.609344;

export function inspectWeather(
  point: InspectPoint,
  alerts: WeatherAlert[],
  outlook: SpcOutlookFeature[],
  reports: LocalStormReport[],
  now: number,
) {
  const position = [point.lon, point.lat];
  const active = alerts.filter((alert) => alert.expires.getTime() > now);
  const coveringAlerts = active.filter((alert) =>
    alert.polygon && booleanPointInPolygon(position, alert.polygon),
  );
  const missingBoundaries = active.filter((alert) => !alert.polygon).length;

  const coveringOutlook = outlook.filter((feature) => booleanPointInPolygon(position, feature.geometry));
  const category = highestActiveCategory(coveringOutlook);
  const outlookFeature = coveringOutlook.find((feature) => feature.label === category);

  const since = now - LSR_HOURS_BACK * 3_600_000;
  const nearby = reports.flatMap((report) => {
    const time = report.time.getTime();
    if (!Number.isFinite(time) || time < since || time > now) return [];
    const miles = haversineKm(point.lat, point.lon, report.lat, report.lon) / KM_PER_MILE;
    return miles <= INSPECT_RADIUS_MI ? [{ report, miles }] : [];
  }).sort((a, b) => a.miles - b.miles || +b.report.time - +a.report.time);
  return { coveringAlerts, missingBoundaries, outlookFeature, nearby };
}
