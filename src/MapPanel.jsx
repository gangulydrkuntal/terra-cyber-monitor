import {useEffect, useMemo, useState} from 'react';
import DeckGL from '@deck.gl/react';
import {MapView, _GlobeView as GlobeView, FlyToInterpolator, COORDINATE_SYSTEM} from '@deck.gl/core';
import {GeoJsonLayer, ScatterplotLayer, PolygonLayer, ColumnLayer, SolidPolygonLayer, TextLayer} from '@deck.gl/layers';
import {HeatmapLayer, HexagonLayer} from '@deck.gl/aggregation-layers';
import MapZoomControls from './MapZoomControls.jsx';

export const FAMILY_COLORS = {
  'Ransomware': [231, 102, 36],
  'Data breach': [51, 140, 237],
  'Supply chain': [0, 168, 136],
  'Other attack': [150, 160, 175],
};
export const family = d => d.vector === 'Ransomware' ? 'Ransomware' : d.vector.startsWith('Supply chain') ? 'Supply chain'
  : d.type === 'Data breach' ? 'Data breach' : 'Other attack';

// Sector grouping: the 7 largest sector groups get the validated categorical hues (dark-surface steps), in fixed order; the rest fold into grey.
export const SECTOR_COLORS = {
  'Healthcare': [51, 140, 237],
  'Technology & cloud': [231, 102, 36],
  'Government & public': [0, 168, 136],
  'Finance & insurance': [210, 142, 5],
  'Retail & e-commerce': [226, 77, 139],
  'Business & professional': [10, 172, 35],
  'Energy & utilities': [152, 135, 239],
  'Other sectors': [150, 160, 175],
};
export const sectorKey = d => SECTOR_COLORS[d.sectorGroup] ? d.sectorGroup : 'Other sectors';
export const groupColor = (d, groupBy) => groupBy === 'sector' ? SECTOR_COLORS[sectorKey(d)] : FAMILY_COLORS[family(d)];

// single-source and list-only incidents are drawn as hollow rings
const THIN = new Set(['List entry only', 'News only', "Victim's own statement only"]);

// diverging: cold (blue) <- gray -> hot (red)
const GI = {3: [235, 70, 70, 210], 2: [240, 120, 100, 175], 1: [245, 170, 150, 140], 0: [90, 98, 110, 0],
  '-1': [150, 190, 245, 140], '-2': [90, 150, 235, 175], '-3': [40, 110, 225, 210]};
const HEAT = [[255, 237, 160], [254, 178, 76], [253, 141, 60], [240, 59, 32], [189, 0, 38]].map(c => [...c]);
const HEX = [[95, 25, 70], [160, 20, 60], [215, 45, 40], [245, 110, 45], [253, 170, 70], [255, 230, 140]];
const SEQ = [[22, 44, 82], [20, 62, 120], [23, 87, 172], [35, 112, 205], [51, 140, 237]];

const INITIAL = {longitude: 20, latitude: 28, zoom: 1.35, pitch: 0, bearing: 0};
// deck.gl ignores a click that takes over 250 ms. When a device draws slowly even a quick tap takes longer, so allow more time.
const EVENTS = {click: {time: 700}};
// dots are small, so each has a larger clickable disc (radius in pixels); a blinking ring is clickable all over
const HIT = {dot: 11, ring: 18};

export default function MapPanel({world, incidents, positions, layers, mode, gi, clusters, risk, riskSource, selected, onSelect, recentIds, choropleth, flyTo, groupBy = 'family'}) {
  const [view, setView] = useState(INITIAL);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (flyTo) setView(v => ({...v, longitude: flyTo[0], latitude: flyTo[1], zoom: Math.max(v.zoom, flyTo[2] || 3.5), transitionDuration: 1200, transitionInterpolator: new FlyToInterpolator()}));
  }, [flyTo]);
  useEffect(() => { if (layers.hex || layers.risk) setView(v => ({...v, pitch: 45, transitionDuration: 800})); else setView(v => ({...v, pitch: 0, transitionDuration: 600})); }, [layers.hex, layers.risk]);

  const geo = useMemo(() => incidents.filter(d => d.lon != null), [incidents]);
  const pos = d => positions.get(d.id) || [d.lon, d.lat];
  const recent = useMemo(() => geo.filter(d => recentIds.has(d.id)), [geo, recentIds]);
  const blinking = layers.points && recent.length > 0;
  useEffect(() => { // ring animation; runs only while there are rings to draw
    if (!blinking) return;
    let raf, last = 0, prev = 0, wait = 40;
    // when drawing a frame is slow (no graphics card, old phone), pulse less often so the page stays responsive
    const loop = t => { const gap = t - prev; prev = t; if (gap > 100 && gap < 5000) wait = gap * 8; else if (gap < 30) wait = Math.max(40, wait * 0.98);
      if (t - last > wait) { setTick(t / 1000); last = t; } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [blinking]);
  const globe = mode === 'globe';
  const maxChoro = choropleth ? Math.max(1, ...choropleth.values()) : 1;

  const L = [];
  if (globe) L.push(new SolidPolygonLayer({id: 'ocean', data: [[[-180, 90], [0, 90], [180, 90], [180, -90], [0, -90], [-180, -90]]], getPolygon: d => d, getFillColor: [20, 30, 50]}));
  L.push(new GeoJsonLayer({
    id: 'countries', data: world, stroked: true, filled: true, lineWidthMinPixels: 0.6,
    getFillColor: f => {
      const land = globe ? [0, 0, 0, 0] : [24, 33, 52];
      if (!layers.choropleth || !choropleth) return land;
      const v = choropleth.get(f.properties.name) || 0;
      if (!v) return land;
      const t = Math.min(SEQ.length - 1, Math.floor(Math.log1p(v) / Math.log1p(maxChoro) * (SEQ.length - 0.001)));
      return [...SEQ[t], 235];
    },
    getLineColor: [70, 86, 115, 200], pickable: layers.choropleth,
    updateTriggers: {getFillColor: [layers.choropleth, choropleth, globe]},
  }));
  if (layers.heat && !globe) L.push(new HeatmapLayer({id: 'heat', data: geo, getPosition: d => [d.lon, d.lat], getWeight: d => d.severity === 'Major' ? 3 : 1, radiusPixels: 45, intensity: 1.2, threshold: 0.04, colorRange: HEAT}));
  if (layers.hex && !globe) L.push(new HexagonLayer({id: 'hex', data: geo, getPosition: d => [d.lon, d.lat], radius: 160000, elevationScale: 700, extruded: true, coverage: 0.85, pickable: true, colorRange: HEX, upperPercentile: 100, material: {ambient: 0.6, diffuse: 0.6, shininess: 40}}));
  if (layers.gistar && gi) L.push(new PolygonLayer({
    id: 'gistar', data: gi.cells.filter(c => c.cls !== 0), pickable: true, stroked: true, filled: true,
    getPolygon: c => { const h = gi.size / 2; return [[c.lon - h, c.lat - h], [c.lon + h, c.lat - h], [c.lon + h, c.lat + h], [c.lon - h, c.lat + h]]; },
    getFillColor: c => GI[c.cls], getLineColor: c => c.cls > 0 ? [255, 120, 100, 255] : [120, 170, 255, 255], lineWidthMinPixels: 1,
  }));
  if (layers.clusters && clusters) {
    L.push(new PolygonLayer({id: 'clusters', data: clusters.filter(c => c.hull.length >= 3), getPolygon: c => c.hull, filled: true, stroked: true,
      getFillColor: [242, 166, 0, 35], getLineColor: [242, 166, 0, 230], lineWidthMinPixels: 2, pickable: true}));
    L.push(new TextLayer({id: 'cluster-labels', data: clusters, getPosition: c => [c.lon, c.lat], getText: c => `C${c.id + 1} (${c.n})`, getSize: 13, getColor: [255, 220, 140], fontWeight: 700, outlineWidth: 3, outlineColor: [10, 15, 25], fontSettings: {sdf: true}, billboard: true}));
  }
  if (layers.risk && risk) L.push(new ColumnLayer({
    id: 'risk', data: risk, diskResolution: 24, radius: 90000, extruded: true, pickable: true,
    getPosition: r => [r.lon, r.lat], getElevation: r => r.prob * (globe ? 7e5 : 1.4e6),
    getFillColor: r => [235, 70 + (1 - r.prob) * 150, 70, 220], updateTriggers: {getElevation: [riskSource, globe]},
  }));
  if (layers.points) {
    // invisible disc under each dot, so a click close to it, or anywhere on its blinking ring, opens the incident
    L.push(new ScatterplotLayer({
      id: 'dot-hit', data: geo, getPosition: pos, radiusUnits: 'pixels', getRadius: d => recentIds.has(d.id) ? HIT.ring : HIT.dot, getFillColor: [0, 0, 0, 0], pickable: true,
      updateTriggers: {getPosition: positions, getRadius: recentIds},
    }));
    L.push(new ScatterplotLayer({
      id: 'points', data: geo, pickable: true, stroked: true, radiusUnits: 'pixels',
      getPosition: pos, getRadius: d => d.severity === 'Major' ? 6 : 3.6, radiusMinPixels: 2.5,
      getFillColor: d => [...groupColor(d, groupBy), selected && selected.id === d.id ? 255 : THIN.has(d.strength) ? 40 : 215],
      getLineColor: d => selected && selected.id === d.id ? [255, 255, 255, 255] : THIN.has(d.strength) ? [...groupColor(d, groupBy), 255] : [8, 14, 26, 200],
      lineWidthUnits: 'pixels', getLineWidth: d => selected && selected.id === d.id ? 2 : 1,
      updateTriggers: {getFillColor: [selected, groupBy], getLineColor: [selected, groupBy], getLineWidth: selected, getPosition: positions},
      transitions: {getPosition: 500},
    }));
    const ph = tick % 1.6 / 1.6;
    L.push(new ScatterplotLayer({
      id: 'pulse', data: recent, getPosition: pos, radiusUnits: 'pixels', stroked: true, filled: false,
      getRadius: 5 + ph * 22, getLineColor: d => [...groupColor(d, groupBy), Math.round(255 * (1 - ph))], lineWidthUnits: 'pixels', getLineWidth: 2,
      updateTriggers: {getRadius: ph, getLineColor: [ph, groupBy]},
    }));
  }

  // Incident text comes from outside feeds: escape it before it goes into tooltip HTML.
  const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  // Incident under the pointer, or null. Discs overlap in busy places, so take the one whose dot is nearest.
  const incidentAt = ({object, layer, viewport, x, y}) => {
    if (!object || layer?.id === 'points') return object || null;
    if (layer?.id !== 'dot-hit') return null;
    if (globe || !viewport) return object;
    let best = object, min = Infinity;
    for (const d of geo) {
      const [px, py] = viewport.project(pos(d)), dist = Math.hypot(px - x, py - y);
      if (dist < min) { min = dist; best = d; }
    }
    return best;
  };
  const tooltip = info => {
    const {layer} = info, object = layer?.id === 'dot-hit' ? incidentAt(info) : info.object;
    if (!object || !layer) return null;
    const box = html => ({html, style: {background: 'rgba(10,16,30,0.96)', color: '#e8edf5', border: '1px solid rgba(255,255,255,.12)', borderRadius: '8px', fontSize: '12px', padding: '8px 10px', maxWidth: '320px'}});
    if (layer.id === 'points' || layer.id === 'dot-hit') return box(`<b>${e(object.victim)}</b><br/>${e(object.date)} · ${e(object.place)}<br/><span style="color:#8d99ae">${e(object.sectorGroup)} · ${e(object.vector)}<br/>${e(object.strength || '')}</span><br/>${e(object.what.slice(0, 140))}`);
    if (layer.id === 'hex') return box(`<b>${object.count ?? object.points?.length}</b> incidents in this hexagon`);
    if (layer.id === 'gistar') return box(`<b>${object.cls > 0 ? 'Hot' : 'Cold'} spot</b> (${object.conf}% confidence, FDR-corrected)<br/>Gi* z = ${object.z.toFixed(2)} · ${object.n} incidents in cell${object.label ? `<br/>Trend: <b>${e(object.label)}</b>` : ''}`);
    if (layer.id === 'clusters') return box(`<b>Cluster C${object.id + 1}</b>: ${object.n} incidents<br/>${e(object.sectors.map(s => s[0] + ' ' + s[1]).join(', '))}`);
    if (layer.id === 'risk') return box(`<b>${e(object.place)}</b> · ${e(object.sector)}<br/>Chance of ≥1 reported incident in next 30 days: <b>${Math.round(object.prob * 100)}%</b>`);
    if (layer.id === 'countries' && choropleth) return box(`<b>${e(object.properties.name)}</b>: ${choropleth.get(object.properties.name) || 0} incidents`);
    return null;
  };

  const views = globe ? new GlobeView({id: 'globe', resolution: 8}) : new MapView({id: 'map', repeat: true});
  const animate = {transitionDuration: 300, transitionInterpolator: new FlyToInterpolator()};
  const zoomBy = step => setView(v => ({...v, zoom: Math.min(18, Math.max(-3, v.zoom + step)), ...animate}));
  // Full extent. Flat map: fit the whole world width to the map window at any size (phone or desktop).
  // Globe: go to the smallest globe the 3D view allows, centred on the world.
  const fullExtent = e => {
    const box = e?.currentTarget?.closest('.mapwrap')?.getBoundingClientRect();
    const w = box ? box.width : 1000;
    const zoom = globe ? -10 : Math.log2(w / 512);
    setView(v => ({...v, longitude: 0, latitude: globe ? 0 : 15, zoom, bearing: 0, transitionDuration: 800, transitionInterpolator: new FlyToInterpolator()}));
  };
  return (
    <DeckGL views={views} viewState={view} onViewStateChange={e => setView(e.viewState)} controller={{dragRotate: !globe, inertia: true}}
      layers={L} getTooltip={tooltip} eventRecognizerOptions={EVENTS} onClick={(info, ev) => { if (!ev?.srcEvent?.target?.closest?.('.mapzoom')) onSelect(incidentAt(info)); }}
      parameters={{clearColor: [5, 9, 18, 1]}}>
      <MapZoomControls onIn={() => zoomBy(1)} onOut={() => zoomBy(-1)} onFull={fullExtent} />
    </DeckGL>
  );
}
