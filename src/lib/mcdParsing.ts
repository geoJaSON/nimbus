import type { MesoscaleDiscussion } from '../types';
import { fetchWeatherFeatures } from './weatherFeed';

const ACTIVE_MCD_LAYER = 'https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer/0/query' +
  '?where=1%3D1&outFields=name,popupinfo,idp_filedate&returnGeometry=true&outSR=4326&f=geojson';
const SPC_PRODUCTS = 'https://www.spc.noaa.gov/products/md';

// SPC writes UTC times as DDHHMMZ. The file's date disambiguates the month
// when a discussion spans midnight on the last day of the month or year.
function bulletinTime(ddhhmm: string, reference: Date): Date {
  const day = Number(ddhhmm.slice(0, 2));
  const hour = Number(ddhhmm.slice(2, 4));
  const minute = Number(ddhhmm.slice(4));
  const candidates = [-1, 0, 1].map((monthOffset) =>
    new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() + monthOffset, day, hour, minute)),
  ).filter((date) => date.getUTCDate() === day);
  return candidates.reduce((best, date) =>
    Math.abs(+date - +reference) < Math.abs(+best - +reference) ? date : best,
  );
}

async function readDiscussion(
  feature: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>,
  signal?: AbortSignal,
): Promise<MesoscaleDiscussion | null> {
  const properties = feature.properties;
  if (/^no\s*area$/i.test(properties?.name)) return null; // NOAA's empty-layer sentinel
  const number = String(properties?.name ?? '').trim().match(/^(?:(?:MD|Mesoscale Discussion)\s*)?(\d{1,4})$/i);
  if (!number || !['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) {
    throw new Error('Invalid NOAA mesoscale discussion feature');
  }

  const productNum = Number(number[1]);
  const basename = 'md' + number[1].padStart(4, '0');
  const reference = new Date(properties?.idp_filedate ?? Date.now());
  // The GIS layer has geometry and a short HTML description. Use the SPC
  // bulletin for additional watch/hail/wind fields when it's available.
  let text = String(properties?.popupinfo ?? '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '');
  try {
    const response = await fetch(`${SPC_PRODUCTS}/${basename}.txt`, { signal });
    if (response.ok) {
      const bulletin = await response.text();
      const reportedNum = bulletin.match(/Mesoscale Discussion\s+(\d+)/i)?.[1];
      if (Number(reportedNum) === productNum) text = bulletin;
    }
  } catch {
    // The polygon and source link remain usable if the text service is down.
  }

  const valid = text.match(/\bValid\s+(\d{6})Z\s*-\s*(\d{6})Z/i);
  const issued = valid ? bulletinTime(valid[1], reference) : null;
  const expires = valid && issued ? bulletinTime(valid[2], issued) : null;
  if (expires && expires.getTime() <= Date.now()) return null;
  const probability = text.match(/Probability of Watch Issuance\.{3}\s*(\d+)\s*percent/i);
  const year = (issued ?? reference).getUTCFullYear();

  return {
    productNum, year, issued, expires,
    concerning: text.match(/Concerning\.{3}([\s\S]*?)(?:\n\s*\n|\n\s*Valid\b|$)/i)?.[1].trim().replace(/\s+/g, ' ') ?? '',
    watchConfidence: probability ? Number(probability[1]) : null,
    mostProbTornado: text.match(/MOST PROBABLE PEAK TORNADO INTENSITY\.{3}([^\n]+)/i)?.[1].trim() ?? null,
    mostProbHail: text.match(/MOST PROBABLE PEAK HAIL SIZE\.{3}([^\n]+)/i)?.[1].trim() ?? null,
    mostProbGust: text.match(/MOST PROBABLE PEAK WIND GUST\.{3}([^\n]+)/i)?.[1].trim() ?? null,
    spcUrl: `${SPC_PRODUCTS}/${year}/${basename}.html`,
    polygon: feature.geometry,
  };
}

export async function fetchActiveMcds(signal?: AbortSignal): Promise<MesoscaleDiscussion[]> {
  const features = await fetchWeatherFeatures<GeoJSON.Polygon | GeoJSON.MultiPolygon>(ACTIVE_MCD_LAYER, signal);
  const discussions = await Promise.all(features.map((feature) => readDiscussion(feature, signal)));
  return discussions.filter((discussion): discussion is MesoscaleDiscussion => discussion !== null);
}
