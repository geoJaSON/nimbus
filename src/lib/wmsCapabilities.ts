import { getProduct, wmsLayer } from './radarProducts';

const CAPS_CACHE = new Map<string, { timestamps: Date[]; fetchedAt: number }>();
const CACHE_TTL_MS = 2 * 60 * 1000;

export async function fetchScanTimestamps(
  stationId: string,
  productCode: string,
  maxFrames = 10,
  signal?: AbortSignal,
): Promise<Date[]> {
  const { endpoint, layerName } = wmsLayer(getProduct(productCode), stationId);
  const cacheKey = endpoint + ':' + layerName;
  const cached = CAPS_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.timestamps.slice(-maxFrames);
  }

  const url = endpoint + '?service=wms&version=1.3.0&request=GetCapabilities';
  const resp = await fetch(url, { signal });
  if (!resp.ok) throw new Error('Capabilities fetch failed: ' + resp.status);
  const xml = await resp.text();
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const name = Array.from(doc.querySelectorAll('Layer > Name')).find((el) => el.textContent === layerName);
  const time = name?.parentElement?.querySelector('Dimension[name="time"]')?.textContent;
  const timestamps = (time ?? '').split(',')
    .map((s) => new Date(s.trim()))
    .filter((d) => Number.isFinite(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  if (!timestamps.length) throw new Error('No scan timestamps for ' + layerName);

  CAPS_CACHE.set(cacheKey, { timestamps, fetchedAt: Date.now() });
  return timestamps.slice(-maxFrames);
}
