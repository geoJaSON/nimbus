import { afterEach, expect, it, vi } from 'vitest';
import { fetchActiveAlerts, parseNWSAlerts } from '../src/lib/alertParsing';
import { applyZoneBoundaries, loadZoneBoundaries, type ZoneCache } from '../src/lib/alertZones';
import { useAlertStore } from '../src/store/alertStore';

const polygon = {
  type: 'Polygon',
  coordinates: [[[0, 0], [2, 0], [0, 2], [0, 0]]],
};
const properties = {
  id: 'nws-watch', event: 'Tornado Watch', messageType: 'Update', areaDesc: 'Harris; Brazoria',
  affectedZones: ['https://api.weather.gov/zones/county/TXC201'],
  geocode: { UGC: ['TXC201', 'TXC039'] },
};
const watchFeed = { features: [{ properties, geometry: null }] };
const signal = new AbortController().signal;

afterEach(() => {
  vi.unstubAllGlobals();
  useAlertStore.setState(useAlertStore.getInitialState());
});

it('requests the active alert set including Update messages and preserves a supplied polygon', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ features: [{ properties, geometry: polygon }] }));
  vi.stubGlobal('fetch', fetch);
  const [watch] = await fetchActiveAlerts(signal);
  const url = new URL(fetch.mock.calls[0][0]);
  expect(url.pathname).toBe('/alerts/active');
  expect(url.searchParams.has('message_type')).toBe(false);
  expect(url.searchParams.get('event')).toContain('Tornado Watch');
  expect(watch.polygon).toEqual(polygon);
  await loadZoneBoundaries([watch], new Map(), signal, vi.fn());
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('resolves county-code watches, retains holes and islands, and retries only missing zones', async () => {
  const alerts = parseNWSAlerts(watchFeed);
  const cache: ZoneCache = new Map();
  const hole = [[0.1, 0.1], [0.1, 0.2], [0.2, 0.1], [0.1, 0.1]];
  const county = { type: 'GeometryCollection', geometries: [
    { type: 'MultiPolygon', coordinates: [[...polygon.coordinates, hole]] }, polygon,
  ] };
  let retry = false;
  const fetch = vi.fn(async (url: string) => url.endsWith('TXC039') && !retry
    ? new Response(null, { status: 503 }) : Response.json({ type: 'Feature', geometry: county }));
  vi.stubGlobal('fetch', fetch);
  await loadZoneBoundaries(alerts, cache, signal, vi.fn());
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://api.weather.gov/zones/county/TXC201', 'https://api.weather.gov/zones/county/TXC039',
  ]);
  expect(applyZoneBoundaries(alerts, cache)[0].polygon).toBeNull();
  retry = true;
  await loadZoneBoundaries(alerts, cache, signal, vi.fn());
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(applyZoneBoundaries(alerts, cache)[0].polygon).toEqual({
    type: 'MultiPolygon', coordinates: [[...polygon.coordinates, hole], polygon.coordinates, [...polygon.coordinates, hole], polygon.coordinates],
  });
  await loadZoneBoundaries(alerts, cache, signal, vi.fn());
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('retains unexpired alerts and their last success time when the feed fails', () => {
  const [watch] = parseNWSAlerts(watchFeed);
  const store = useAlertStore.getState();
  const lastSuccess = new Date(Date.now() - 60000);
  store.setAlerts([watch, { ...watch, id: 'expired', expires: new Date(0) }], lastSuccess);
  store.markUnavailable();
  expect(useAlertStore.getState()).toMatchObject({ alerts: [watch], unavailable: true, lastFetched: lastSuccess });
  expect(() => parseNWSAlerts({})).toThrow();
});

it('discards a late boundary response after its alert poll was superseded', async () => {
  const cache: ZoneCache = new Map();
  const controller = new AbortController();
  let resolve!: (r: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((done) => { resolve = done; })));
  const alert = parseNWSAlerts(watchFeed)[0];
  alert.affectedZones = alert.affectedZones.slice(0, 1);
  const publish = vi.fn();
  const pending = loadZoneBoundaries([alert], cache, controller.signal, publish);
  controller.abort();
  resolve(Response.json({ type: 'Feature', geometry: polygon }));
  await pending;
  expect(cache.size).toBe(0);
  expect(publish).not.toHaveBeenCalled();
});
