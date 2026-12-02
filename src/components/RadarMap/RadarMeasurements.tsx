import { useEffect, useRef, useState, type RefObject } from 'react';
import type { GeoJSONSource, Map, MapMouseEvent, Point } from 'maplibre-gl';
import { cursorReading, measurementFeatures } from '../../lib/radarMeasurements';
import { useRadarStore } from '../../store/radarStore';
import { useScitStore } from '../../store/scitStore';
import { useSettingsStore } from '../../store/settingsStore';

const SOURCE = 'radar-measurements';

export function useRadarMeasurementLayers(ref: RefObject<Map | null>, styleVersion: number) {
  const station = useRadarStore((s) => s.station);
  const showRings = useSettingsStore((s) => s.showRangeRings);
  const cell = useScitStore((s) => s.showCells && s.showMotion
    ? s.cells.find((c) => c.id === s.selectedCellId && c.radarId === station?.id.slice(1)) ?? null
    : null);

  useEffect(() => {
    const map = ref.current;
    if (!map || !styleVersion) return;
    const data = measurementFeatures(station, showRings, cell);
    const source = map.getSource<GeoJSONSource>(SOURCE);
    if (source) source.setData(data);
    else if (data.features.length) map.addSource(SOURCE, { type: 'geojson', data });
    else return;

    if (!map.getLayer('radar-range-rings')) {
      map.addLayer({
        id: 'radar-range-rings', type: 'line', source: SOURCE,
        filter: ['==', ['get', 'kind'], 'ring'],
        paint: { 'line-color': '#a8c5d2', 'line-width': 1.25, 'line-dasharray': [4, 3], 'line-opacity': 0.8 },
      }, 'scit-motion-halo');
    }
    if (!map.getLayer('radar-measurement-points')) {
      map.addLayer({
        id: 'radar-measurement-points', type: 'circle', source: SOURCE,
        filter: ['in', ['get', 'kind'], ['literal', ['station', 'track']]],
        paint: { 'circle-radius': 3, 'circle-color': '#ffffff', 'circle-stroke-color': '#161a1c', 'circle-stroke-width': 1.25 },
      });
    }
    if (!map.getLayer('radar-measurement-labels')) {
      map.addLayer({
        id: 'radar-measurement-labels', type: 'symbol', source: SOURCE,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['get', 'label'], 'text-size': 12,
          'text-font': ['Montserrat Regular'],
          'text-variable-anchor': ['bottom', 'top', 'left', 'right', 'bottom-left', 'top-right', 'bottom-right', 'top-left'],
          'text-radial-offset': 1.05, 'text-padding': 1,
          'symbol-sort-key': ['match', ['get', 'kind'], 'track', 0, 'station', 1, 2],
        },
        paint: {
          'text-color': ['match', ['get', 'kind'], 'track', '#ffffff', '#b8d7e6'],
          'text-halo-color': '#111719', 'text-halo-width': 2,
        },
      });
    }
  }, [ref, styleVersion, station, showRings, cell]);
}

export function RangeRingsToggle() {
  const enabled = useSettingsStore((s) => s.showRangeRings);
  const toggle = useSettingsStore((s) => s.toggleRangeRings);
  return (
    <button type="button" onClick={toggle} aria-pressed={enabled} aria-label="Radar range rings"
      title="25, 50 and 100 nautical miles from the radar"
      className={`retro-btn text-xs px-2 py-0.5 ${enabled ? 'active' : ''}`}>
      RINGS
    </button>
  );
}

export function RadarCursorReadout({ map }: { map: Map | null }) {
  const station = useRadarStore((s) => s.station);
  const pointer = useRef<Point | null>(null);
  const [reading, setReading] = useState('');

  useEffect(() => {
    if (!map || !station) return;
    const update = () => {
      if (!pointer.current) return;
      const { lng, lat } = map.unproject(pointer.current);
      setReading(cursorReading(station, lng, lat));
    };
    const onMouseMove = (event: MapMouseEvent) => {
      pointer.current = event.point;
      update();
    };
    const clear = () => {
      pointer.current = null;
      setReading('');
    };
    update();
    map.on('mousemove', onMouseMove);
    map.on('move', update);
    map.on('mouseout', clear);
    return () => {
      map.off('mousemove', onMouseMove);
      map.off('move', update);
      map.off('mouseout', clear);
    };
  }, [map, station]);

  return map && station && reading ? (
    <div className="pointer-events-none bg-terminal px-2 py-1 text-xs tabular-nums text-phosphor"
      aria-label="Cursor range and bearing">{reading}</div>
  ) : null;
}
