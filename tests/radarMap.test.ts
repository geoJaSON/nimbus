// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import maplibregl from 'maplibre-gl';
import { afterEach, expect, it, vi } from 'vitest';
import { RadarMap } from '../src/components/RadarMap/RadarMap';
import { RADAR_PRODUCTS, buildLegendUrl, buildWmsUrl } from '../src/lib/radarProducts';

vi.mock('maplibre-gl', () => ({
  default: { Map: vi.fn(), Popup: vi.fn(), addProtocol: vi.fn() },
}));

afterEach(() => vi.unstubAllGlobals());

it('requests the default NOAA legend for exactly the layer used by each radar product', () => {
  for (const product of RADAR_PRODUCTS) {
    const legend = new URL(buildLegendUrl(product, 'KTLX'));
    const tile = new URL(buildWmsUrl(product, 'KTLX'));
    expect(legend.pathname).toBe(tile.pathname);
    expect(legend.searchParams.get('LAYER')).toBe(tile.searchParams.get('LAYERS'));
    expect(legend.searchParams.get('REQUEST')).toBe('GetLegendGraphic');
  }
});

it('keeps weather layers on tile failure and restores the layers after a style replacement', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  type Listener = (event?: object) => void;
  const listeners = new Map<string, Listener>();
  const layerListeners = new Map<string, Listener[]>();
  const map = {
    on: (name: string, target: Listener | string, listener: Listener) => {
      if (typeof target === 'function') listeners.set(name, target);
      else {
        const key = `${name}/${target}`;
        layerListeners.set(key, [...(layerListeners.get(key) ?? []), listener]);
      }
    },
    getStyle: vi.fn(),
    setStyle: vi.fn(),
    getSource: (name: string) => sources.get(name),
    addSource: (name: string) => sources.set(name, { setData: vi.fn() }),
    getLayer: (name: string) => layers.has(name),
    addLayer: (layer: { id: string }) => layers.add(layer.id),
    setLayoutProperty: vi.fn(), setPaintProperty: vi.fn(), refreshTiles: vi.fn(), remove: vi.fn(),
  };
  vi.mocked(maplibregl.Map).mockImplementation(function () { return map as unknown as maplibregl.Map; });
  const popup = {
    setLngLat: vi.fn().mockReturnThis(),
    setDOMContent: vi.fn().mockReturnThis(),
    addTo: vi.fn().mockReturnThis(),
  };
  vi.mocked(maplibregl.Popup).mockImplementation(function () { return popup as unknown as maplibregl.Popup; });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(() => root.render(createElement(RadarMap)));
    await act(() => listeners.get('error')!({}));
    expect(map.setStyle).toHaveBeenCalledTimes(1);
    await act(() => listeners.get('style.load')!());
    const radar = [...sources.keys()].find((key) => key.startsWith('radar-src-'))!;
    expect(radar).toBeTruthy();
    expect(layers.has('alerts-warning-fill')).toBe(true);
    await act(() => listeners.get('error')!({ sourceId: radar }));
    expect(map.setStyle).toHaveBeenCalledTimes(1);
    expect(layers.has('alerts-warning-fill')).toBe(true);
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Retry tiles');
    await act(() => retry!.click());
    expect(map.refreshTiles).toHaveBeenCalledWith(radar);

    sources.clear();
    layers.clear();
    await act(() => listeners.get('style.load')!());
    expect(sources.has(radar)).toBe(true);
    expect(layers.has('alerts-watch-fill')).toBe(true);
    expect(sources.get('alerts-geojson')!.setData).toHaveBeenCalled();

    // A reloaded style must have a single popup handler, displaying feed text literally.
    const outlookClicks = layerListeners.get('click/spc-outlook-fill')!;
    expect(outlookClicks).toHaveLength(1);
    outlookClicks[0]({ features: [{ properties: { label: 'SLGT', label2: 'Rain & hail <description>' } }] });
    const content = popup.setDOMContent.mock.lastCall![0] as HTMLElement;
    expect(content.textContent).toContain('Rain & hail <description>');
    expect(content.querySelector('description')).toBeNull();
  } finally {
    await act(() => root.unmount());
  }
});

it('preserves the MapLibre container and inspects clicks instead of opening feature panels', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { usePointInspectorStore } = await import('../src/store/pointInspectorStore');
  const { useUIStore } = await import('../src/store/uiStore');
  const canvas = document.createElement('canvas');
  type Handler = (event: object) => void;
  const clicks = new Map<string, Handler>();
  vi.mocked(maplibregl.Map).mockImplementation(function (options) {
    const container = options.container as HTMLElement;
    container.classList.add('maplibregl-map');
    container.append(canvas);
    return {
      on: (name: string, target: Handler | string, fn?: Handler) => {
        if (name === 'click') clicks.set(typeof target === 'string' ? target : 'map', fn ?? target as Handler);
      },
      getCanvas: () => canvas,
      getCenter: () => ({ lng: -95.4, lat: 29.8 }),
      remove: vi.fn(),
    } as unknown as maplibregl.Map;
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(() => root.render(createElement(RadarMap)));
    const inspectButton = container.querySelector<HTMLButtonElement>('button[title="Inspect weather at a point"]')!;
    await act(() => inspectButton.click());
    expect(container.querySelector('.maplibregl-map')).toContain(canvas);
    await act(() => {
      clicks.get('map')!({ lngLat: { lng: -94.5, lat: 31 } });
      clicks.get('alerts-watch-fill')!({ features: [{ properties: { id: 'watch' } }] });
    });
    expect(usePointInspectorStore.getState().point).toEqual({ lon: -94.5, lat: 31 });
    expect(useUIStore.getState().alertPanelOpen).toBe(false);
    await act(() => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(usePointInspectorStore.getState().point).toEqual({ lon: -95.4, lat: 29.8 });
    await act(() => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(usePointInspectorStore.getState().open).toBe(false);
    expect(container.querySelector('.maplibregl-map')).toContain(canvas);
  } finally {
    await act(() => root.unmount());
    usePointInspectorStore.getState().close();
  }
});
