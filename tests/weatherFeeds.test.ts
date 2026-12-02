// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { fetchStormCells, projectPosition } from '../src/lib/scitData';
import { fetchSpcDay1Outlook } from '../src/lib/spcOutlook';
import { fetchActiveMcds } from '../src/lib/mcdParsing';
import { pollWeatherFeed } from '../src/lib/weatherFeed';
import { useScitStore } from '../src/store/scitStore';
import { FeedFailureNotice } from '../src/components/shared/FeedFailureNotice';

const cell = {
  type: 'Feature', geometry: { type: 'Point', coordinates: [-95, 35] },
  properties: { nexrad: 'TLX', storm_id: 'D4', drct: 270, sknt: 20, valid: '2026-12-02T00:00:00Z' },
};
const collection = (...features: unknown[]) => Response.json({ type: 'FeatureCollection', features });
const polygon = { type: 'Polygon', coordinates: [[[-113, 32], [-114, 32], [-113, 33], [-113, 32]]] };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useScitStore.getState().clearCells();
});

it('projects a cell from the west eastward, and omits a vector for unknown motion', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(collection(cell, {
    ...cell, properties: { ...cell.properties, drct: null },
  })));
  const [fromWest, unknown] = await fetchStormCells();
  expect(fromWest.motionDir).toBe(90);
  const [lon, lat] = projectPosition(fromWest.lat, fromWest.lon, fromWest.motionDir, fromWest.motionSpeed, 30);
  expect(lon).toBeGreaterThan(fromWest.lon);
  expect(lat).toBeCloseTo(fromWest.lat);
  expect(unknown.motionSpeed).toBe(0);
});

it('marks the SCIT feed unavailable, retains the last success on an outage, and recovers to a confirmed empty result', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(collection(cell))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(collection()));
  const store = useScitStore;
  const stop = pollWeatherFeed(1000, fetchStormCells, store.getState().setCells, store.getState().markFailed);
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState()).toMatchObject({ failed: true, fetchedAt: null, cells: [] });
    expect(renderToStaticMarkup(createElement(FeedFailureNotice, { lastSuccess: null }))).toContain('FEED UNAVAILABLE');
    await vi.advanceTimersByTimeAsync(1000);
    const { fetchedAt, cells } = store.getState();
    expect(cells).toHaveLength(1);
    expect(fetchedAt).toBeInstanceOf(Date);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState()).toMatchObject({ failed: true, fetchedAt, cells });
    expect(renderToStaticMarkup(createElement(FeedFailureNotice, { lastSuccess: fetchedAt }))).toContain('STALE');
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState()).toMatchObject({ failed: false, cells: [] });
  } finally {
    stop();
  }
});

it('ignores an obsolete response after a station switch', async () => {
  let finish!: (features: number[]) => void;
  const accept = vi.fn();
  const failure = vi.fn();
  const stop = pollWeatherFeed(1000, () => new Promise<number[]>((resolve) => { finish = resolve; }), accept, failure);
  stop();
  finish([1]);
  await Promise.resolve();
  expect(accept).not.toHaveBeenCalled();
  expect(failure).not.toHaveBeenCalled();
});

it('distinguishes HTTP or document errors from an empty SPC outlook', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ error: 'service unavailable' }))
    .mockResolvedValueOnce(collection()));
  await expect(fetchSpcDay1Outlook()).rejects.toThrow('503');
  await expect(fetchSpcDay1Outlook()).rejects.toThrow('FeatureCollection');
  await expect(fetchSpcDay1Outlook()).resolves.toEqual([]);
});

it('reads the national NOAA polygon, enriches it from SPC, and decodes year-end validity', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-01T00:05:00Z'));
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(collection({
      type: 'Feature', geometry: polygon, properties: { name: 'MD 2481', idp_filedate: Date.now() },
    }))
    .mockResolvedValueOnce(new Response([
      'Mesoscale Discussion 2481', 'Concerning...Severe potential...Watch unlikely',
      '', 'Valid 312330Z - 010145Z', '', 'Probability of Watch Issuance...5 percent',
      'MOST PROBABLE PEAK WIND GUST...55-70 MPH',
    ].join('\n')));
  vi.stubGlobal('fetch', fetchMock);
  const [mcd] = await fetchActiveMcds();
  expect(fetchMock.mock.calls[0][0]).toContain('mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/');
  expect(mcd).toMatchObject({
    productNum: 2481, polygon, issued: new Date('2026-12-31T23:30:00Z'), expires: new Date('2027-01-01T01:45:00Z'),
    watchConfidence: 5, concerning: 'Severe potential...Watch unlikely', mostProbGust: '55-70 MPH',
  });
});

it('displays the layer polygon during a bulletin outage and ignores NOAA’s NoArea feature', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-02T05:30:00Z'));
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(collection({ type: 'Feature', geometry: polygon, properties: { name: 'NoArea' } }, {
      type: 'Feature', geometry: polygon,
      properties: { name: 'MD 2481', popupinfo: 'Concerning...Severe potential<br />Valid 020514Z - 020645Z' },
    }))
    .mockResolvedValueOnce(new Response(null, { status: 503 })));
  const records = await fetchActiveMcds();
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    concerning: 'Severe potential', polygon, expires: new Date('2026-12-02T06:45:00Z'),
  });
});
