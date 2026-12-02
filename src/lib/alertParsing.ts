import type { WeatherAlert } from '../types';
import { alertZoneUrls } from './alertZones';

// Only request the convective/flood/marine events the app actually styles and
// filters on. Without this the API returns every active alert in the US
// (winter, heat, air quality, marine forecasts…) — routinely hundreds of
// features and several MB per poll.
const ALERT_EVENTS = [
  'Tornado Warning',
  'Tornado Watch',
  'Severe Thunderstorm Warning',
  'Severe Thunderstorm Watch',
  'Flash Flood Warning',
  'Flood Watch',
  'Special Marine Warning',
  'Extreme Wind Warning',
];
const NWS_ALERTS_URL =
  'https://api.weather.gov/alerts/active?status=actual' +
  `&event=${encodeURIComponent(ALERT_EVENTS.join(','))}`;
const USER_AGENT = 'nimbus-weather-radar/1.0 (jasjordan@proton.me)';

export async function fetchActiveAlerts(signal: AbortSignal): Promise<WeatherAlert[]> {
  const response = await fetch(NWS_ALERTS_URL, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/geo+json' },
    signal,
  });
  if (!response.ok) throw new Error(`NWS alerts ${response.status}`);
  return parseNWSAlerts(await response.json());
}

export function parseNWSAlerts(data: any): WeatherAlert[] {
  if (!Array.isArray(data?.features)) throw new Error('Invalid NWS alert response');

  return data.features
    .map((f: any): WeatherAlert | null => {
      const p = f.properties;
      if (!p || p.messageType === 'Cancel') return null;

      let polygon: WeatherAlert['polygon'] = null;
      const geom = f.geometry;
      if (geom?.type === 'Polygon' || geom?.type === 'MultiPolygon') {
        polygon = geom;
      }

      return {
        id: p.id ?? f.id ?? crypto.randomUUID(),
        event: p.event ?? 'Unknown',
        severity: normalizeSeverity(p.severity),
        polygon,
        affectedZones: alertZoneUrls(p.affectedZones, p.geocode?.UGC),
        areaDescription: p.areaDesc ?? '',
        issued: new Date(p.sent ?? p.effective ?? Date.now()),
        expires: new Date(p.expires ?? p.ends ?? Date.now() + 3600000),
        headline: p.headline ?? p.event ?? '',
        description: p.description ?? '',
        instruction: p.instruction ?? '',
        wfo: p.senderName ?? '',
      };
    })
    .filter((a: WeatherAlert | null): a is WeatherAlert => a !== null)
    .sort(severitySort);
}

function normalizeSeverity(s: string): WeatherAlert['severity'] {
  const map: Record<string, WeatherAlert['severity']> = {
    Extreme: 'Extreme',
    Severe: 'Severe',
    Moderate: 'Moderate',
    Minor: 'Minor',
  };
  return map[s] ?? 'Unknown';
}

const SEVERITY_ORDER: Record<WeatherAlert['severity'], number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
  Unknown: 4,
};

function severitySort(a: WeatherAlert, b: WeatherAlert): number {
  const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  if (sevDiff !== 0) return sevDiff;
  return b.issued.getTime() - a.issued.getTime();
}

// Alert event → fill/outline color
export const ALERT_COLORS: Record<string, string> = {
  'Tornado Warning': '#ff0000',
  'Tornado Watch': '#ff6600',
  'Severe Thunderstorm Warning': '#ff8800',
  'Severe Thunderstorm Watch': '#ffaa00',
  'Flash Flood Warning': '#00ff00',
  'Flash Flood Watch': '#00cc00',
  'Flood Watch': '#00cc00', // NWS retired "Flash Flood Watch" in 2021

  'Flash Flood Emergency': '#ff00ff',
  'Special Marine Warning': '#ffa500',
};

export function alertColor(event: string): string {
  return ALERT_COLORS[event] ?? '#ffb000';
}

export function isWatch(event: string): boolean {
  return event.toLowerCase().includes('watch');
}

export function isTornado(event: string): boolean {
  return event.toLowerCase().includes('tornado warning');
}

// "Severe" = the high-impact convective/flood emergencies. Tornado warnings,
// severe thunderstorm warnings, flash flood emergencies, special marine warnings.
export function isSevere(event: string): boolean {
  const e = event.toLowerCase();
  if (e.includes('watch')) return false;
  return (
    e.includes('tornado warning') ||
    e.includes('severe thunderstorm warning') ||
    e.includes('flash flood emergency') ||
    e.includes('special marine warning') ||
    e.includes('extreme wind warning')
  );
}
