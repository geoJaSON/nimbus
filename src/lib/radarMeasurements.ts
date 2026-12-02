import { bearing, circle, distance, lineString, point } from '@turf/turf';
import type { RadarStation, StormCell } from '../types';
import { projectPosition } from './scitData';

type Site = Pick<RadarStation, 'id' | 'lat' | 'lon'>;
type Motion = Pick<StormCell, 'lat' | 'lon' | 'motionSpeed' | 'motionDir'>;

const RANGE_NM = [25, 50, 100];
const MINUTES_AHEAD = [10, 20, 30];
const DIRECTIONS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const nautical = { units: 'nauticalmiles' } as const;

export function measurementFeatures(site: Site | null, showRings: boolean, cell: Motion | null): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  if (site && showRings) {
    const center = [site.lon, site.lat];
    features.push(point(center, { kind: 'station', label: site.id }));
    for (const radius of RANGE_NM) {
      const ring = circle(center, radius, { ...nautical, steps: 96 }).geometry.coordinates[0];
      features.push(lineString(ring, { kind: 'ring' }));
      features.push(point(ring[0], { kind: 'range-label', label: `${radius} nm` }));
    }
  }
  if (cell && Number.isFinite(cell.motionDir) && Number.isFinite(cell.motionSpeed) && cell.motionSpeed > 0) {
    for (const minutes of MINUTES_AHEAD) {
      const position = projectPosition(cell.lat, cell.lon, cell.motionDir, cell.motionSpeed, minutes);
      features.push(point(position, { kind: 'track', label: `+${minutes} min` }));
    }
  }
  return { type: 'FeatureCollection', features };
}

export function cursorReading(site: Site, lon: number, lat: number): string {
  const origin = [site.lon, site.lat];
  const cursor = [lon, lat];
  const nm = distance(origin, cursor, nautical);
  if (nm < 0.05) return `0 nm from ${site.id}`;
  const heading = (bearing(origin, cursor) + 360) % 360;
  const compass = DIRECTIONS[Math.round(heading / 22.5) % DIRECTIONS.length];
  const degrees = String(Math.round(heading) % 360).padStart(3, '0');
  return `${nm < 10 ? nm.toFixed(1) : Math.round(nm)} nm ${compass} of ${site.id} · ${degrees}°`;
}
