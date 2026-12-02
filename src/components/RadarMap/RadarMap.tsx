import { useEffect, useRef, useState } from 'react';
import maplibregl, { type MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useRadarStore } from '../../store/radarStore';
import { useAlertStore } from '../../store/alertStore';
import { useSpcStore } from '../../store/spcStore';
import { useScitStore } from '../../store/scitStore';
import { useMcdStore } from '../../store/mcdStore';
import { useMpingStore } from '../../store/mpingStore';
import { useUIStore } from '../../store/uiStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getProduct, buildWmsUrl, buildLegendUrl } from '../../lib/radarProducts';
import { ensureDbzFilterProtocol, filteredTileUrl } from '../../lib/radarFilter';
import { alertColor, isWatch, isTornado, isSevere } from '../../lib/alertParsing';
import { LSR_COLORS } from '../../lib/lsrParsing';
import { MPING_COLORS } from '../../lib/mpingData';
import { dbzColor, cellRadius, projectPosition, isCellSevere } from '../../lib/scitData';
import { RadarLegend } from './RadarLegend';
import { RangeRingsToggle, RadarCursorReadout, useRadarMeasurementLayers } from './RadarMeasurements';
import { InspectHomeButton } from '../PointInspector/PointInspectorPanel';
import { usePointInspectorStore } from '../../store/pointInspectorStore';
import { useLsrQuery } from '../../hooks/useLsrQuery';

ensureDbzFilterProtocol();

const DARK_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  name: 'Nimbus offline basemap',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#060606' } }],
};

const ALERT_SOURCE = 'alerts-geojson';
const SPC_SOURCE = 'spc-outlook-geojson';
const MCD_SOURCE = 'mcd-geojson';
const LSR_SOURCE = 'lsrs-geojson';
const MPING_SOURCE = 'mping-geojson';
const SCIT_SOURCE = 'scit-cells-geojson';
const SCIT_MOTION_SOURCE = 'scit-motion-geojson';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

// Motion vector projection window (minutes ahead)
const MOTION_PROJECT_MINUTES = 30;

export function RadarMap() {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const mapReady = styleVersion > 0;
  const [basemapOffline, setBasemapOffline] = useState(false);
  const [radarTilesFailed, setRadarTilesFailed] = useState(false);
  const failedRadarSources = useRef(new Set<string>());
  const [tornadoFlash, setTornadoFlash] = useState(true);

  // Layer ids in frame order (for opacity sync) + the set of frame keys
  // currently on the map (for diffing). Key = product|station|time.
  const frameLayerIds = useRef<string[]>([]);
  const frameKeys = useRef<Set<string>>(new Set());

  const station = useRadarStore((s) => s.station);
  const productCode = useRadarStore((s) => s.productCode);
  const loopFrames = useRadarStore((s) => s.loopFrames);
  const currentFrameIndex = useRadarStore((s) => s.currentFrameIndex);

  const alerts = useAlertStore((s) => s.alerts);
  const selectAlert = useAlertStore((s) => s.selectAlert);

  const outlookFeatures = useSpcStore((s) => s.outlookFeatures);
  const showOutlook = useSpcStore((s) => s.showOutlook);
  const { visibleReports: lsrs } = useLsrQuery();
  const showLsrs = useSpcStore((s) => s.showLsrs);
  const toggleOutlook = useSpcStore((s) => s.toggleOutlook);
  const toggleLsrs = useSpcStore((s) => s.toggleLsrs);
  const selectLsr = useSpcStore((s) => s.selectLsr);

  const cells = useScitStore((s) => s.cells);
  const showCells = useScitStore((s) => s.showCells);
  const showMotion = useScitStore((s) => s.showMotion);
  const toggleCells = useScitStore((s) => s.toggleCells);
  const toggleMotion = useScitStore((s) => s.toggleMotion);
  const selectCell = useScitStore((s) => s.selectCell);

  const mcds = useMcdStore((s) => s.mcds);
  const showMcds = useMcdStore((s) => s.showMcds);
  const toggleMcds = useMcdStore((s) => s.toggleMcds);
  const selectMcd = useMcdStore((s) => s.selectMcd);

  const mpingReports = useMpingStore((s) => s.reports);
  const mpingEnabled = useMpingStore((s) => s.enabled);
  const showMping = useMpingStore((s) => s.showReports);
  const toggleMping = useMpingStore((s) => s.toggleReports);

  const homeLocation = useSettingsStore((s) => s.homeLocation);
  const noiseFloorDbz = useSettingsStore((s) => s.noiseFloorDbz);
  const homeMarker = useRef<maplibregl.Marker | null>(null);

  const openAlertPanel = useUIStore((s) => s.openAlertPanel);
  const setLsrPanelOpen = useUIStore((s) => s.setLsrPanelOpen);
  const setScitPanelOpen = useUIStore((s) => s.setScitPanelOpen);
  const setMcdPanelOpen = useUIStore((s) => s.setMcdPanelOpen);
  const mapFocus = useUIStore((s) => s.mapFocus);
  const inspecting = usePointInspectorStore((s) => s.open);
  const inspectedPoint = usePointInspectorStore((s) => s.point);
  const toggleInspector = usePointInspectorStore((s) => s.toggle);
  const product = getProduct(productCode);
  const legendUrl = buildLegendUrl(product, station?.id ?? 'KHGX');

  // ── Map init ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    const m = new maplibregl.Map({
      container: mapContainer.current,
      style: DARK_STYLE,
      center: [-95.37, 29.76],
      zoom: 6,
      attributionControl: false,
    });

    let waitingForInitialStyle = true;
    m.on('style.load', () => {
      waitingForInitialStyle = false;
      setBasemapOffline(m.getStyle()?.name === FALLBACK_STYLE.name);
      setStyleVersion((version) => version + 1);
    });
    m.on('error', (event) => {
      const sourceId = 'sourceId' in event ? event.sourceId : undefined;
      if (typeof sourceId === 'string' && sourceId.startsWith('radar-src-')) {
        failedRadarSources.current.add(sourceId);
        setRadarTilesFailed(true);
      } else if (waitingForInitialStyle && !sourceId && !m.getStyle()) {
        waitingForInitialStyle = false;
        m.setStyle(FALLBACK_STYLE, { diff: false });
      }
    });

    map.current = m;
    return () => { m.remove(); map.current = null; setStyleVersion(0); };
  }, []);

  // ── Add all overlay sources + layers once map is ready ───────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;

    const addSource = (id: string) => {
      if (!m.getSource(id)) m.addSource(id, { type: 'geojson', data: EMPTY });
    };
    const addLayer = (layer: maplibregl.LayerSpecification) => {
      if (!m.getLayer(layer.id)) m.addLayer(layer);
    };

    // ── SPC Day 1 Outlook ─────────────────────────────────────────────────
    addSource(SPC_SOURCE);
    addLayer({
      id: 'spc-outlook-fill',
      type: 'fill',
      source: SPC_SOURCE,
      paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': 0.12 },
    });
    addLayer({
      id: 'spc-outlook-outline',
      type: 'line',
      source: SPC_SOURCE,
      paint: { 'line-color': ['get', 'stroke'], 'line-width': 1.5, 'line-opacity': 0.75 },
    });

    // ── SPC Mesoscale Discussions ─────────────────────────────────────────
    addSource(MCD_SOURCE);
    addLayer({
      id: 'mcd-fill',
      type: 'fill',
      source: MCD_SOURCE,
      paint: { 'fill-color': '#ffb000', 'fill-opacity': 0.1 },
    });
    addLayer({
      id: 'mcd-outline',
      type: 'line',
      source: MCD_SOURCE,
      paint: { 'line-color': '#ffb000', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.9 },
    });

    // ── NWS Alerts ─────────────────────────────────────────────────────────
    addSource(ALERT_SOURCE);
    addLayer({
      id: 'alerts-watch-fill',
      type: 'fill',
      source: ALERT_SOURCE,
      filter: ['==', ['get', 'watch'], true],
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 },
    });
    addLayer({
      id: 'alerts-watch-outline',
      type: 'line',
      source: ALERT_SOURCE,
      filter: ['==', ['get', 'watch'], true],
      paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-dasharray': [4, 3], 'line-opacity': 0.85 },
    });
    addLayer({
      id: 'alerts-warning-fill',
      type: 'fill',
      source: ALERT_SOURCE,
      filter: ['==', ['get', 'watch'], false],
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.18 },
    });
    addLayer({
      id: 'alerts-warning-outline',
      type: 'line',
      source: ALERT_SOURCE,
      filter: ['all', ['==', ['get', 'watch'], false], ['==', ['get', 'tornado'], false]],
      paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.9 },
    });
    addLayer({
      id: 'alerts-tornado-outline',
      type: 'line',
      source: ALERT_SOURCE,
      filter: ['==', ['get', 'tornado'], true],
      paint: { 'line-color': '#ff0000', 'line-width': 2.5, 'line-opacity': 1 },
    });

    // ── SCIT motion vectors (below cell markers) ──────────────────────────
    // Two layers: a black halo for contrast, then a bold white dashed line on top.
    addSource(SCIT_MOTION_SOURCE);
    addLayer({
      id: 'scit-motion-halo',
      type: 'line',
      source: SCIT_MOTION_SOURCE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#000000',
        'line-width': 4,
        'line-opacity': 0.85,
      },
    });
    addLayer({
      id: 'scit-motion-lines',
      type: 'line',
      source: SCIT_MOTION_SOURCE,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 1.8,
        'line-opacity': 1,
        'line-dasharray': [2, 1.5],
      },
    });

    // ── SCIT cells (on top of motion lines) ───────────────────────────────
    addSource(SCIT_SOURCE);
    addLayer({
      id: 'scit-cells',
      type: 'circle',
      source: SCIT_SOURCE,
      paint: {
        'circle-radius': ['get', 'radius'],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#000000',
        'circle-stroke-width': 1.5,
        'circle-opacity': 0.85,
      },
    });
    // Severe ring overlay (TVS/meso/large hail)
    addLayer({
      id: 'scit-cells-severe-ring',
      type: 'circle',
      source: SCIT_SOURCE,
      filter: ['==', ['get', 'severe'], true],
      paint: {
        'circle-radius': ['+', ['get', 'radius'], 4],
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-color': '#ff2222',
        'circle-stroke-width': 1.5,
        'circle-opacity': 1,
      },
    });

    // ── mPING crowdsourced reports (below LSRs) ───────────────────────────
    addSource(MPING_SOURCE);
    addLayer({
      id: 'mping-points',
      type: 'circle',
      source: MPING_SOURCE,
      paint: {
        'circle-radius': 3.5,
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#000000',
        'circle-stroke-width': 1,
        'circle-opacity': 0.85,
      },
    });

    // ── LSR points (top) ──────────────────────────────────────────────────
    addSource(LSR_SOURCE);
    addLayer({
      id: 'lsrs-circles',
      type: 'circle',
      source: LSR_SOURCE,
      paint: {
        'circle-radius': 5,
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#000000',
        'circle-stroke-width': 1,
        'circle-opacity': 0.9,
      },
    });

  }, [styleVersion]);

  // Delegated pointer handlers belong to the map and survive style replacement.
  useEffect(() => {
    const m = map.current;
    if (!m) return;

    m.on('click', (event) => {
      const inspector = usePointInspectorStore.getState();
      if (inspector.open) inspector.inspect({ lat: event.lngLat.lat, lon: event.lngLat.lng });
    });
    const onFeatureClick = (layer: string, handler: (event: MapLayerMouseEvent) => void) => {
      m.on('click', layer, (event) => {
        if (!usePointInspectorStore.getState().open) handler(event);
      });
    };

    // ── Click handlers ────────────────────────────────────────────────────
    onFeatureClick('spc-outlook-fill', (e) => {
      const f = e.features?.[0];
      if (!f?.properties) return;
      const label = (f.properties.label as string) || '';
      const label2 = (f.properties.label2 as string) || '';
      if (!label) return;
      const content = popupWithTitle(`${label} RISK`);
      content.append(textBlock('terminal-popup-meta', label2));
      new maplibregl.Popup({ closeButton: true, closeOnClick: true })
        .setLngLat(e.lngLat)
        .setDOMContent(content)
        .addTo(m);
    });

    onFeatureClick('alerts-warning-fill', (e) => {
      const props = e.features?.[0]?.properties;
      const id = props?.id as string | undefined;
      if (!id) return;
      selectAlert(id);
      openAlertPanel(props?.severe ? 'SEVERE' : 'WARN');
    });
    onFeatureClick('alerts-watch-fill', (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) { selectAlert(id); openAlertPanel('WATCH'); }
    });
    onFeatureClick('lsrs-circles', (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) { selectLsr(id); setLsrPanelOpen(true); }
    });
    onFeatureClick('scit-cells', (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) { selectCell(id); setScitPanelOpen(true); }
    });
    onFeatureClick('mcd-fill', (e) => {
      const num = e.features?.[0]?.properties?.num as number | undefined;
      if (num !== undefined) { selectMcd(num); setMcdPanelOpen(true); }
    });

    const interactive = [
      'spc-outlook-fill',
      'alerts-warning-fill',
      'alerts-watch-fill',
      'lsrs-circles',
      'mping-points',
      'scit-cells',
      'mcd-fill',
    ];
    interactive.forEach((id) => {
      m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
    });

    // ── SCIT cell hover popup ─────────────────────────────────────────────
    const scitHoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: 'scit-hover-popup',
    });
    m.on('mousemove', 'scit-cells', (e) => {
      const f = e.features?.[0];
      if (!f?.properties) return;
      const p = f.properties;
      const tvs = String(p.tvs ?? 'NONE');
      const meso = String(p.meso ?? 'NONE');
      const hail = Number(p.maxHailSize ?? 0);
      const posh = Number(p.posh ?? 0);
      const content = popupWithTitle(`CELL ${String(p.id)}`);
      appendPopupRow(content, 'dBZ', String(Number(p.maxDbz)));
      appendPopupRow(content, 'TOP', `${Number(p.top).toFixed(0)}K FT`);
      appendPopupRow(content, 'VIL', String(Number(p.vil)));
      appendPopupRow(content, 'MOTION', `${Number(p.motionDir)}° / ${Number(p.motionSpeed)} KT`);
      if (posh > 0) appendPopupRow(content, 'POSH', `${posh}%`);
      if (hail > 0) appendPopupRow(content, 'HAIL', `${hail.toFixed(2)}″`);
      if (tvs !== 'NONE') appendPopupRow(content, 'TVS', tvs, true);
      if (meso !== 'NONE') appendPopupRow(content, 'MESO', meso, true);
      scitHoverPopup.setLngLat(e.lngLat).setDOMContent(content).addTo(m);
    });
    m.on('mouseleave', 'scit-cells', () => {
      scitHoverPopup.remove();
    });

    // ── mPING report hover popup ──────────────────────────────────────────
    const mpingHoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 10,
      className: 'scit-hover-popup',
    });
    m.on('mousemove', 'mping-points', (e) => {
      const f = e.features?.[0];
      if (!f?.properties) return;
      const p = f.properties;
      const description = String(p.description ?? p.category ?? 'Report');
      const ageMin = p.ageMin !== undefined ? Number(p.ageMin) : null;
      const ageText = ageMin === null
        ? ''
        : ageMin < 60
          ? `${ageMin}M AGO`
          : `${Math.round(ageMin / 60)}H AGO`;
      const content = popupWithTitle(String(p.category));
      content.append(textBlock('terminal-popup-meta', description));
      if (ageText) content.append(textBlock('terminal-popup-meta', ageText));
      mpingHoverPopup.setLngLat(e.lngLat).setDOMContent(content).addTo(m);
    });
    m.on('mouseleave', 'mping-points', () => {
      mpingHoverPopup.remove();
    });
  }, []);

  // ── Sync alerts ────────────────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const source = m.getSource(ALERT_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const features: GeoJSON.Feature[] = alerts
      .filter((a) => a.polygon !== null)
      .map((a) => ({
        type: 'Feature',
        geometry: a.polygon as GeoJSON.Geometry,
        properties: {
          id: a.id,
          event: a.event,
          color: alertColor(a.event),
          watch: isWatch(a.event),
          tornado: isTornado(a.event),
          severe: isSevere(a.event),
        },
      }));

    source.setData({ type: 'FeatureCollection', features });
  }, [alerts, styleVersion]);

  // ── Sync SPC outlook ──────────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const source = m.getSource(SPC_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const features: GeoJSON.Feature[] = outlookFeatures.map((f) => ({
      type: 'Feature',
      geometry: f.geometry as GeoJSON.Geometry,
      properties: { label: f.label, label2: f.label2, fill: f.fill, stroke: f.stroke },
    }));

    source.setData({ type: 'FeatureCollection', features });
  }, [outlookFeatures, styleVersion]);

  // ── Sync MCDs ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const source = m.getSource(MCD_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const features: GeoJSON.Feature[] = mcds
      .filter((mc) => mc.polygon !== null)
      .map((mc) => ({
        type: 'Feature',
        geometry: mc.polygon as GeoJSON.Geometry,
        properties: { num: mc.productNum, concerning: mc.concerning },
      }));

    source.setData({ type: 'FeatureCollection', features });
  }, [mcds, styleVersion]);

  // ── Sync LSRs ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const source = m.getSource(LSR_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const features: GeoJSON.Feature[] = lsrs.map((l) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [l.lon, l.lat] },
      properties: {
        id: l.id,
        lsrType: l.type,
        color: LSR_COLORS[l.type],
        magnitude: l.magnitude,
        location: l.location,
      },
    }));

    source.setData({ type: 'FeatureCollection', features });
  }, [lsrs, styleVersion]);

  // ── Sync mPING reports ────────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const source = m.getSource(MPING_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const now = Date.now();
    const features: GeoJSON.Feature[] = mpingReports.map((r) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
      properties: {
        id: r.id,
        category: r.category,
        color: MPING_COLORS[r.category],
        description: r.description,
        ageMin: Math.round((now - r.time.getTime()) / 60000),
      },
    }));

    source.setData({ type: 'FeatureCollection', features });
  }, [mpingReports, styleVersion]);

  // ── Sync SCIT cells + motion vectors ──────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const cellSrc = m.getSource(SCIT_SOURCE) as maplibregl.GeoJSONSource | undefined;
    const motionSrc = m.getSource(SCIT_MOTION_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!cellSrc || !motionSrc) return;

    const cellFeatures: GeoJSON.Feature[] = cells.map((c) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
      properties: {
        id: c.id,
        color: dbzColor(c.maxDbz),
        radius: cellRadius(c.vil),
        severe: isCellSevere(c),
        maxDbz: c.maxDbz,
        top: c.top,
        vil: c.vil,
        posh: c.posh,
        maxHailSize: c.maxHailSize,
        tvs: c.tvs,
        meso: c.meso,
        motionDir: c.motionDir,
        motionSpeed: c.motionSpeed,
      },
    }));

    const motionFeatures: GeoJSON.Feature[] = cells
      .filter((c) => c.motionSpeed > 0)
      .map((c) => {
        const end = projectPosition(c.lat, c.lon, c.motionDir, c.motionSpeed, MOTION_PROJECT_MINUTES);
        return {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: [[c.lon, c.lat], end] },
          properties: { id: c.id, color: dbzColor(c.maxDbz) },
        };
      });

    cellSrc.setData({ type: 'FeatureCollection', features: cellFeatures });
    motionSrc.setData({ type: 'FeatureCollection', features: motionFeatures });
  }, [cells, styleVersion]);

  // ── Visibility toggles ────────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const vis = showOutlook ? 'visible' : 'none';
    ['spc-outlook-fill', 'spc-outlook-outline'].forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', vis);
    });
  }, [showOutlook, styleVersion]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const vis = showMcds ? 'visible' : 'none';
    ['mcd-fill', 'mcd-outline'].forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', vis);
    });
  }, [showMcds, styleVersion]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    if (m.getLayer('lsrs-circles'))
      m.setLayoutProperty('lsrs-circles', 'visibility', showLsrs ? 'visible' : 'none');
  }, [showLsrs, styleVersion]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    if (m.getLayer('mping-points'))
      m.setLayoutProperty('mping-points', 'visibility', showMping ? 'visible' : 'none');
  }, [showMping, styleVersion]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    const vis = showCells ? 'visible' : 'none';
    ['scit-cells', 'scit-cells-severe-ring'].forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', vis);
    });
  }, [showCells, styleVersion]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    // Motion lines hidden when cells hidden, OR when motion toggle off
    const vis = showCells && showMotion ? 'visible' : 'none';
    ['scit-motion-halo', 'scit-motion-lines'].forEach((id) => {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', vis);
    });
  }, [showCells, showMotion, styleVersion]);

  useRadarMeasurementLayers(map, styleVersion);

  useEffect(() => {
    if (!mapReady || !map.current || !inspecting || !inspectedPoint) return;
    const el = document.createElement('div');
    el.className = 'inspected-point';
    el.setAttribute('aria-label', 'Inspected location');
    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([inspectedPoint.lon, inspectedPoint.lat]).addTo(map.current);
    return () => { marker.remove(); };
  }, [mapReady, inspecting, inspectedPoint]);

  // ── Home location marker ──────────────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady) return;
    homeMarker.current?.remove();
    homeMarker.current = null;
    if (!homeLocation) return;

    const el = document.createElement('div');
    el.className = 'home-marker';
    el.textContent = '⌂';
    el.title = 'Home';
    homeMarker.current = new maplibregl.Marker({ element: el })
      .setLngLat([homeLocation.lon, homeLocation.lat])
      .addTo(m);

    return () => { homeMarker.current?.remove(); homeMarker.current = null; };
  }, [homeLocation, mapReady]);

  // ── Tornado warning flash ─────────────────────────────────────────────────
  useEffect(() => {
    const hasTornado = alerts.some((a) => isTornado(a.event) && a.polygon);
    if (!hasTornado) return;
    const id = setInterval(() => setTornadoFlash((v) => !v), 600);
    return () => clearInterval(id);
  }, [alerts]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion || !m.getLayer('alerts-tornado-outline')) return;
    m.setPaintProperty('alerts-tornado-outline', 'line-opacity', tornadoFlash ? 1 : 0.15);
  }, [tornadoFlash, styleVersion]);

  // ── Sync radar frame layers ───────────────────────────────────────────────
  // Driven by loopFrames: useRadarLoop clears frames the moment the station
  // or product changes (so the new product's latest scan shows immediately
  // via a no-TIME frame), then replaces them when timestamps arrive. Layers
  // are keyed by product|station|time and diffed, so a periodic refresh only
  // adds/removes the frames that changed instead of tearing down the whole
  // loop and refetching every tile.
  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    syncFrameLayers(m);
  }, [styleVersion, loopFrames, noiseFloorDbz]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styleVersion) return;
    frameLayerIds.current.forEach((id, i) => {
      if (m.getLayer(id)) m.setPaintProperty(id, 'raster-opacity', i === currentFrameIndex ? 0.85 : 0);
    });
  }, [currentFrameIndex, styleVersion]);

  // ── Pan to station ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!station || !map.current) return;
    map.current.flyTo({ center: [station.lon, station.lat], zoom: 7, duration: 1200 });
  }, [station?.id]);

  // ── Focus on selected list item ───────────────────────────────────────────
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady || !mapFocus) return;
    // Opening the result panel changes the map width before ResizeObserver runs.
    m.resize();
    if (mapFocus.kind === 'point') {
      m.flyTo({
        center: [mapFocus.lon, mapFocus.lat],
        zoom: Math.max(m.getZoom(), mapFocus.zoom ?? 9),
        duration: 900,
      });
    } else {
      m.fitBounds(mapFocus.bounds, { padding: 80, duration: 900, maxZoom: 11 });
    }
  }, [mapFocus, mapReady]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  function syncFrameLayers(m: maplibregl.Map) {
    const stationId = station?.id ?? 'KHGX';
    // No timestamps yet → single no-TIME frame; GeoServer serves the latest scan.
    const times: (string | undefined)[] =
      loopFrames.length > 0
        ? loopFrames.map((f) => f.timestamp.toISOString())
        : [undefined];
    const activeIndex = loopFrames.length > 0 ? currentFrameIndex : 0;

    // Noise filter only applies to reflectivity-style products
    const filterDbz = product.unit === 'dBZ' ? noiseFloorDbz : 0;

    const desired = times.map((time) => ({
      key: `${product.code}|${stationId}|${time ?? 'latest'}|f${filterDbz}`,
      time,
    }));
    const desiredKeys = new Set(desired.map((d) => d.key));

    // Drop frames that fell out of the loop (or belong to another product/station)
    for (const key of [...frameKeys.current]) {
      if (desiredKeys.has(key)) continue;
      if (m.getLayer(`radar-lyr-${key}`)) m.removeLayer(`radar-lyr-${key}`);
      if (m.getSource(`radar-src-${key}`)) m.removeSource(`radar-src-${key}`);
      frameKeys.current.delete(key);
      failedRadarSources.current.delete(`radar-src-${key}`);
    }

    setRadarTilesFailed(failedRadarSources.current.size > 0);

    // Add frames that are new — on a periodic refresh that's typically one
    // frame, so the rest of the loop keeps its already-loaded tiles.
    for (const { key, time } of desired) {
      const layerId = `radar-lyr-${key}`;
      const sourceId = `radar-src-${key}`;
      if (frameKeys.current.has(key) && m.getLayer(layerId)) continue;
      if (!m.getSource(sourceId)) {
        const rawUrl = buildWmsUrl(product, stationId, time);
        const tileUrl = filterDbz > 0 ? filteredTileUrl(rawUrl, filterDbz) : rawUrl;
        m.addSource(sourceId, { type: 'raster', tiles: [tileUrl], tileSize: 256 });
      }
      // Insert radar tiles below all overlay layers (under SPC outlook)
      const beforeId = m.getLayer('spc-outlook-fill') ? 'spc-outlook-fill' : undefined;
      m.addLayer(
        {
          id: layerId,
          type: 'raster',
          source: sourceId,
          paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 },
        },
        beforeId,
      );
      frameKeys.current.add(key);
    }

    frameLayerIds.current = desired.map((d) => `radar-lyr-${d.key}`);
    frameLayerIds.current.forEach((id, i) => {
      if (m.getLayer(id)) m.setPaintProperty(id, 'raster-opacity', i === activeIndex ? 0.85 : 0);
    });
  }

  function retryRadarTiles() {
    const m = map.current;
    if (!m) return;
    for (const sourceId of failedRadarSources.current) {
      if (m.getSource(sourceId)) m.refreshTiles(sourceId);
    }
    failedRadarSources.current.clear();
    setRadarTilesFailed(false);
  }

  return (
    <div className={`relative flex-1 min-w-0 overflow-hidden ${inspecting ? 'inspecting-map' : ''}`}>
      <div
        ref={mapContainer}
        className="absolute inset-0"
        onKeyDown={(event) => {
          if (!inspecting || event.target !== map.current?.getCanvas()) return;
          if (event.key === 'Enter') {
            const center = map.current.getCenter();
            usePointInspectorStore.getState().inspect({ lat: center.lat, lon: center.lng });
            event.preventDefault();
          } else if (event.key === 'Escape') {
            usePointInspectorStore.getState().close();
          }
        }}
      />

      <div className="absolute top-2 left-2 z-20 flex gap-1 bg-terminal">
        <button
          className={`retro-btn text-xs px-2 py-0.5 ${inspecting ? 'active' : ''}`}
          aria-pressed={inspecting}
          title="Inspect weather at a point"
          onClick={() => {
            toggleInspector();
            if (!inspecting) map.current?.getCanvas().focus({ preventScroll: true });
          }}
        >
          Inspect
        </button>
        <InspectHomeButton />
      </div>

      {/* Layer toggles */}
      <div className="absolute top-2 right-2 flex flex-col gap-1 pointer-events-auto" style={{ zIndex: 20 }}>
        <button
          onClick={toggleOutlook}
          className={`retro-btn text-xs px-2 py-0.5 ${showOutlook ? 'active' : ''}`}
        >
          SPC D1
        </button>
        <button
          onClick={toggleMcds}
          className={`retro-btn text-xs px-2 py-0.5 ${showMcds ? 'active' : ''}`}
        >
          MCD
        </button>
        <button
          onClick={toggleCells}
          className={`retro-btn text-xs px-2 py-0.5 ${showCells ? 'active' : ''}`}
        >
          SCIT
        </button>
        <button
          onClick={toggleMotion}
          disabled={!showCells}
          className={`retro-btn text-xs px-2 py-0.5 ${showMotion ? 'active' : ''}`}
          style={{ opacity: showCells ? 1 : 0.4 }}
        >
          MOTION
        </button>
        <RangeRingsToggle />
        <button
          onClick={toggleLsrs}
          className={`retro-btn text-xs px-2 py-0.5 ${showLsrs ? 'active' : ''}`}
        >
          LSR
        </button>
        {mpingEnabled && (
          <button
            onClick={toggleMping}
            className={`retro-btn text-xs px-2 py-0.5 ${showMping ? 'active' : ''}`}
          >
            MPING
          </button>
        )}
      </div>

      <div className="absolute bottom-2 left-2 right-2 flex flex-col items-start gap-1 pointer-events-none">
        <RadarCursorReadout map={mapReady ? map.current : null} />
        {basemapOffline && (
          <div role="status" className="bg-terminal px-2 py-1 text-xs text-amber">Basemap unavailable</div>
        )}
        {radarTilesFailed && (
          <div role="status" className="pointer-events-auto bg-terminal px-2 py-1 text-xs text-amber">
            Some radar tiles failed to load.
            <button className="ml-2 underline" onClick={retryRadarTiles}>Retry tiles</button>
          </div>
        )}
        <div className="pointer-events-auto max-w-full">
          <RadarLegend key={legendUrl} product={product} url={legendUrl} noiseFloorDbz={noiseFloorDbz} />
        </div>
      </div>
    </div>
  );
}

function textBlock(className: string, text: string) {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  return element;
}

function popupWithTitle(title: string) {
  const content = document.createElement('div');
  content.append(textBlock('terminal-popup-title', title));
  return content;
}

function appendPopupRow(content: HTMLElement, label: string, value: string, warning = false) {
  const row = document.createElement('div');
  row.className = warning ? 'scit-hover-row scit-hover-warn' : 'scit-hover-row';
  const name = document.createElement('span');
  name.textContent = label;
  const reading = document.createElement('span');
  reading.textContent = value;
  row.append(name, reading);
  content.append(row);
}
