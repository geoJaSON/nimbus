import type { WeatherAlert } from '../types';

export type ZoneCache = Map<string, GeoJSON.MultiPolygon['coordinates']>;
const ZONE_API = 'https://api.weather.gov/zones';
const ZONE_URL = /^https:\/\/api\.weather\.gov\/zones\/(county|forecast|public|marine|coastal|offshore|land|fire)\/([A-Z]{2}[CZ]\d{3})\/?$/i;
const UGC = /^[A-Z]{2}[CZ]\d{3}$/;

export function alertZoneUrls(affectedZones: unknown, ugc: unknown): string[] {
  const byCode = new Map<string, string>();
  for (const url of Array.isArray(affectedZones) ? affectedZones : []) {
    const match = typeof url === 'string' && ZONE_URL.exec(url);
    if (match) {
      const code = match[2].toUpperCase();
      byCode.set(code, `${ZONE_API}/${match[1].toLowerCase()}/${code}`);
    }
  }
  for (const code of Array.isArray(ugc) ? ugc : []) {
    if (typeof code === 'string' && UGC.test(code) && !byCode.has(code)) {
      const type = code[2] === 'C' ? 'county' : 'forecast';
      byCode.set(code, `${ZONE_API}/${type}/${code}`);
    }
  }
  return [...byCode.values()];
}

// NWS zone features may contain islands, holes, and GeometryCollections.
function polygons(geometry: GeoJSON.Geometry | null): GeoJSON.Polygon['coordinates'][] {
  switch (geometry?.type) {
    case 'Polygon': return [geometry.coordinates];
    case 'MultiPolygon': return geometry.coordinates;
    case 'GeometryCollection': return geometry.geometries.flatMap(polygons);
    default: return [];
  }
}

export function applyZoneBoundaries(alerts: WeatherAlert[], cache: ZoneCache): WeatherAlert[] {
  return alerts.map((alert) => {
    if (alert.polygon || !alert.affectedZones.length) return alert;
    // A partial footprint could exclude a county that is still under the watch.
    if (!alert.affectedZones.every((zone) => cache.has(zone))) return alert;
    const coordinates = alert.affectedZones.flatMap((zone) => cache.get(zone)!);
    return { ...alert, polygon: { type: 'MultiPolygon', coordinates } };
  });
}

export async function loadZoneBoundaries(
  alerts: WeatherAlert[],
  cache: ZoneCache,
  signal: AbortSignal,
  onBatchLoaded: () => void,
) {
  const zones = new Set(alerts.filter((a) => !a.polygon).flatMap((a) => a.affectedZones));
  for (const cachedZone of cache.keys()) {
    if (!zones.has(cachedZone)) cache.delete(cachedZone);
  }
  const missing = [...zones].filter((zone) => !cache.has(zone));
  const batchSize = 6;
  for (let start = 0; start < missing.length && !signal.aborted; start += batchSize) {
    await Promise.all(missing.slice(start, start + batchSize).map(async (zone) => {
      try {
        const response = await fetch(zone, { headers: { Accept: 'application/geo+json' }, signal });
        if (!response.ok) return;
        const feature = await response.json();
        const coordinates = polygons(feature.geometry);
        if (!signal.aborted && coordinates.length) cache.set(zone, coordinates);
      } catch {
        // Keep the alert text available. Missing boundaries retry on the next poll.
      }
    }));
    if (!signal.aborted) onBatchLoaded();
  }
}
