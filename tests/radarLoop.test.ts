// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { fetchScanTimestamps } from '../src/lib/wmsCapabilities';
import { useRadarStore } from '../src/store/radarStore';

afterEach(() => vi.unstubAllGlobals());

it('applies the current loop depth on a cache hit and keeps the newest scans', async () => {
  const times = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 5, 1, 12, i)).toISOString());
  const body = '<WMS_Capabilities><Capability><Layer><Layer><Name>ktlx_sr_bref</Name>' +
    '<Dimension name="time">' + times.join(',') + '</Dimension></Layer></Layer></Capability></WMS_Capabilities>';
  const request = vi.fn(async () => new Response(body));
  vi.stubGlobal('fetch', request);

  for (const depth of [10, 5, 20]) {
    const scans = await fetchScanTimestamps('KTLX', 'sr_bref', depth);
    expect(scans.map((scan) => scan.toISOString())).toEqual(times.slice(-depth));
  }
  expect(request).toHaveBeenCalledTimes(1);
});

it('starts at the latest scan when the initial timestamp request recovers', () => {
  const store = useRadarStore.getState();
  const frames = [1, 2, 3].map((n) => ({ timestamp: new Date(n), scanAngle: 0.5 }));
  store.setLoopFrames([]);
  store.refreshLoopFrames(frames);
  expect(useRadarStore.getState().scanTime).toEqual(frames[2].timestamp);
});
