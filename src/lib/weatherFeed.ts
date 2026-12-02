// All four sources publish GeoJSON. An HTTP or document error must not
// replace the last successful dataset with an empty collection.
export async function fetchWeatherFeatures<G extends GeoJSON.Geometry>(
  url: string,
  signal?: AbortSignal,
): Promise<GeoJSON.Feature<G>[]> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Weather feed HTTP ${response.status}`);
  const data = await response.json();
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    throw new Error('Expected a GeoJSON FeatureCollection');
  }
  return data.features;
}

export function pollWeatherFeed<T>(
  intervalMs: number,
  request: (signal: AbortSignal) => Promise<T>,
  accept: (data: T, at: Date) => void,
  markFailed: () => void,
): () => void {
  let stopped = false;
  let controller: AbortController;
  let next: ReturnType<typeof setTimeout>;

  async function refresh() {
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const data = await request(controller.signal);
      if (!stopped) accept(data, new Date());
    } catch {
      if (!stopped) markFailed();
    } finally {
      clearTimeout(timeout);
      if (!stopped) next = setTimeout(refresh, intervalMs);
    }
  }

  void refresh();
  return () => {
    stopped = true;
    clearTimeout(next);
    controller.abort();
  };
}
