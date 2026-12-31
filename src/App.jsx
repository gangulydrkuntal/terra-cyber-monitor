import {useEffect, useMemo, useState, useCallback, useRef} from 'react';
import MapPanel, {FAMILY_COLORS, SECTOR_COLORS, family} from './MapPanel.jsx';
import Chart, {esc, barOption, axisStyle, INK} from './Chart.jsx';
import {getisOrd, emerging, dbscan, hawkes, association, spread, monthsBetween} from './analysis.js';
import usePageApi from './pageApi.js';

// Country names as they appear in the India-view Natural Earth boundaries (pipeline/countries-india-view.topo.json)
const ALIAS = {'South Korea': 'Republic of Korea', 'Türkiye': 'Turkey', 'Congo - Brazzaville': 'Republic of the Congo'};
const rgb = c => `rgb(${c.join(',')})`;
const count = (arr, f) => { const m = {}; arr.forEach(d => { const k = typeof f === 'function' ? f(d) : d[f]; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const pct = v => `${Math.round(v * 100)}%`;
const FILTER_FIELDS = [
  ['region', 'Region'], ['country', 'Country'], ['sectorGroup', 'Sector'], ['family', 'Attack family'], ['vector', 'Attack vector'],
  ['type', 'Incident type'], ['severity', 'Severity'], ['outage', 'Service outage'], ['precision', 'Location precision'], ['actor', 'Threat actor'], ['strength', 'Source strength'],
];
const PRESETS = [['Last 7 days', 7], ['Last 30 days', 30], ['Last 90 days', 90], ['Last 6 months', 182], ['All time', 0]];
const LAYER_LABELS = {points: 'Incidents', heat: 'Heatmap (KDE)', hex: '3D hex density', choropleth: 'Country totals', gistar: 'Hot & cold spots (Gi*)', clusters: 'Clusters (DBSCAN)', risk: 'Predicted risk (next 30 d)'};

export default function App({data, model, world, lastLoaded, newIds}) {
  const dates = useMemo(() => data.map(d => d.date).filter(Boolean).sort(), [data]);
  const minD = dates[0], maxD = dates[dates.length - 1];
  const [from, setFrom] = useState(minD), [to, setTo] = useState(maxD);
  const [sel, setSel] = useState({});           // field -> Set
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('map');
  const [layers, setLayers] = useState({points: true, heat: false, hex: false, choropleth: true, gistar: false, clusters: false, risk: false});
  const [tab, setTab] = useState('overview');
  const [selected, setSelected] = useState(null);
  const [flyTo, setFlyTo] = useState(null);
  const [params, setParams] = useState({size: 4, band: 1500, pad: false, eps: 350, minPts: 6, halfLife: 21});
  const [riskSource, setRiskSource] = useState('model');
  const [playing, setPlaying] = useState(false);
  const [spreadOn, setSpreadOn] = useState(true);
  const [topicSel, setTopicSel] = useState(null);
  const [legendOpen, setLegendOpen] = useState(() => typeof innerWidth === 'undefined' || innerWidth > 900);
  const [groupBy, setGroupBy] = useState('family');
  const [mapMenu, setMapMenu] = useState(null);   // 'sectors' | 'dates' | 'layers' | null
  const [drawer, setDrawer] = useState(false);     // phone: filter panel slides in
  const toolsRef = useRef(null);
  // one menu at a time; a tap outside it or Escape closes it
  useEffect(() => {
    if (!mapMenu) return;
    const out = e => { if (toolsRef.current && !toolsRef.current.contains(e.target)) setMapMenu(null); };
    const esc = e => e.key === 'Escape' && setMapMenu(null);
    document.addEventListener('pointerdown', out); addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [mapMenu]);
  // The incident window closes on Escape or a click outside it. Clicks on the map itself are handled by onSelect, so
  // dragging the map keeps it open. Capture phase: a click on another incident closes this one first, then opens that one.
  const detailRef = useRef(null);
  useEffect(() => {
    if (!selected) return;
    const out = e => { if (!detailRef.current?.contains(e.target) && !e.target.matches?.('.mapwrap, #deckgl-wrapper, #deckgl-wrapper *')) setSelected(null); };
    const esc = e => e.key === 'Escape' && setSelected(null);
    document.addEventListener('click', out, true); addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', out, true); removeEventListener('keydown', esc); };
  }, [selected]);

  useEffect(() => { setTo(maxD); }, [maxD]);
  const months = useMemo(() => monthsBetween(minD.slice(0, 7), maxD.slice(0, 7)), [minD, maxD]);

  // time playback: step the end date month by month with a 3-month window
  useEffect(() => {
    if (!playing) return;
    let i = 0;
    const tickFn = () => {
      if (i >= months.length) { setPlaying(false); return; } // the last month stays up for a full step too
      const m = months[i];
      const start = months[Math.max(0, i - 2)];
      const [yy, mm] = m.split('-').map(Number); const last = new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
      setFrom(start + '-01'); setTo(i === months.length - 1 ? maxD : last);
      i++;
    };
    tickFn();
    const h = setInterval(tickFn, 1400);
    return () => clearInterval(h);
  }, [playing]);

  const enriched = useMemo(() => data.map(d => ({...d, family: family(d)})), [data]);
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return enriched.filter(d => {
      if (d.date < from || d.date > to) return false;
      for (const [f] of FILTER_FIELDS) {
        const s = sel[f]; if (!s || !s.size) continue;
        if (f === 'country') { if (!d.country.split(', ').some(c => s.has(c))) return false; }
        else if (!s.has(d[f])) return false;
      }
      if (topicSel != null && d.topic !== topicSel) return false;
      if (ql && !(d.victim + ' ' + d.what + ' ' + d.place + ' ' + d.actor + ' ' + d.sector).toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [enriched, from, to, sel, q, topicSel]);

  const toggle = useCallback((field, value) => setSel(s => {
    const n = new Set(s[field] || []); n.has(value) ? n.delete(value) : n.add(value); return {...s, [field]: n};
  }), []);
  const clearAll = () => { setSel({}); setQ(''); setFrom(minD); setTo(maxD); setTopicSel(null); };

  // ----- analysis (all of it follows the filters)
  const geo = useMemo(() => filtered.filter(d => d.lon != null), [filtered]);
  const positions = useMemo(() => spreadOn ? spread(geo, world) : new Map(), [geo, spreadOn, world]);
  const gi = useMemo(() => {
    const r = getisOrd(geo, {size: params.size, bandKm: params.band, pad: params.pad});
    const hot = r.cells.filter(c => c.cls !== 0 && c.n > 0);
    const em = emerging(hot, monthsBetween(from.slice(0, 7), to.slice(0, 7)));
    const byKey = new Map(em.map(c => [c.key, c]));
    r.cells.forEach(c => { if (byKey.has(c.key)) c.label = byKey.get(c.key).label; });
    return {...r, size: params.size, emerging: em};
  }, [geo, params.size, params.band, params.pad, from, to]);
  const clusterRes = useMemo(() => {
    const pts = geo.map(d => ({...d}));
    return dbscan(pts, params.eps, params.minPts);
  }, [geo, params.eps, params.minPts]);
  const hk = useMemo(() => hawkes(filtered, to, params.halfLife), [filtered, to, params.halfLife]);
  const choropleth = useMemo(() => {
    const m = new Map();
    filtered.forEach(d => d.country.split(', ').forEach(c => { const k = ALIAS[c] || c; m.set(k, (m.get(k) || 0) + 1); }));
    return m;
  }, [filtered]);
  const preds = model.predictions;
  const riskData = useMemo(() => {
    if (riskSource === 'model') {
      const sg = sel.sectorGroup;
      return sg && sg.size ? (() => { // aggregate selected sectors per place
        const m = new Map();
        preds.cells.filter(c => sg.has(c.sector)).forEach(c => { const o = m.get(c.place) || {...c, prob: 0, sector: [...sg].join(', ')}; o.prob = 1 - (1 - o.prob) * (1 - c.prob); m.set(c.place, o); });
        return [...m.values()];
      })() : preds.places.map(p => ({...p, sector: 'any sector'}));
    }
    const m = new Map();
    hk.forEach(c => { const o = m.get(c.place) || {place: c.place, lon: c.lon, lat: c.lat, prob: 0, sector: 'any sector (self-exciting)'}; o.prob = 1 - (1 - o.prob) * (1 - c.p30); m.set(c.place, o); });
    return [...m.values()];
  }, [riskSource, preds, hk, sel.sectorGroup]);

  // blinking rings: only during the month-by-month time-lapse, on the newest 3 days of the month being shown
  const recentIds = useMemo(() => {
    if (!playing) return new Set();
    const cut = new Date(new Date(to).getTime() - 3 * 864e5).toISOString().slice(0, 10);
    return new Set(filtered.filter(d => d.date >= cut).map(d => d.id));
  }, [filtered, to, playing]);

  const select = d => { setSelected(d); if (d && d.lon != null) setFlyTo([d.lon, d.lat, d.precision === 'hq' || d.precision === 'site' ? 7 : d.precision === 'city' ? 5 : 3.5, Date.now()]); };

  usePageApi({enriched, model, filtered, gi, sel, q, from, to, mode, layers, selected, setSel, setQ, setFrom, setTo, setMode, setLayers, setFlyTo, setPlaying, clearAll, select});

  // ----- options for charts
  const weekly = useMemo(() => {
    const m = {};
    filtered.forEach(d => { const t = new Date(d.date + 'T00:00:00Z'); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); const k = t.toISOString().slice(0, 10); (m[k] = m[k] || {}); m[k][d.family] = (m[k][d.family] || 0) + 1; });
    const weeks = Object.keys(m).sort();
    return {weeks, m};
  }, [filtered]);
  const anomalyWeeks = useMemo(() => new Set(model.weekly.filter(w => w.flag).map(w => w.week)), [model]);
  const timelineOpt = useMemo(() => ({
    grid: {left: 36, right: 12, top: 26, bottom: 24},
    legend: {top: 0, right: 0, textStyle: {color: INK.muted, fontSize: 11}, itemWidth: 10, itemHeight: 10},
    tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}},
    xAxis: {type: 'category', data: weekly.weeks, ...axisStyle, axisLabel: {...axisStyle.axisLabel, formatter: v => v.slice(5)}},
    yAxis: {type: 'value', ...axisStyle, name: 'per week', nameTextStyle: {color: INK.muted, fontSize: 10}},
    series: Object.keys(FAMILY_COLORS).map((f, i, arr) => ({
      name: f, type: 'bar', stack: 'w', barCategoryGap: '25%', itemStyle: {color: rgb(FAMILY_COLORS[f]), borderColor: '#0b1324', borderWidth: 1, borderRadius: i === arr.length - 1 ? [3, 3, 0, 0] : 0},
      data: weekly.weeks.map(w => weekly.m[w][f] || 0),
      markPoint: i === arr.length - 1 ? {symbol: 'pin', symbolSize: 26, itemStyle: {color: '#f2a600'}, label: {formatter: '!', color: '#111', fontWeight: 700},
        data: weekly.weeks.filter(w => anomalyWeeks.has(w)).map(w => ({coord: [w, Object.values(weekly.m[w]).reduce((a, b) => a + b, 0)], name: 'Unusual week'}))} : undefined,
    })),
  }), [weekly, anomalyWeeks]);

  const assoc = useMemo(() => association(filtered, 'sectorGroup', 'vector', 10, 8), [filtered]);
  const assocOpt = useMemo(() => ({
    grid: {left: 8, right: 10, top: 8, bottom: 8, containLabel: true},
    tooltip: {formatter: p => `${esc(assoc.A[p.value[1]])} × ${esc(assoc.B[p.value[0]])}<br/>Observed <b>${p.value[3]}</b>, expected ${p.value[4]}<br/>Adjusted residual ${p.value[2]} ${Math.abs(p.value[2]) > 1.96 ? '(significant, p<0.05)' : ''}`},
    xAxis: {type: 'category', data: assoc.B, ...axisStyle, axisLabel: {color: INK.muted, fontSize: 10, rotate: 35, width: 110, overflow: 'truncate'}},
    yAxis: {type: 'category', data: assoc.A, ...axisStyle, axisLabel: {color: INK.text, fontSize: 11}},
    visualMap: {min: -4, max: 4, dimension: 2, show: false, inRange: {color: ['#1757ac', '#519ced', '#383838', '#eb6263', '#b3261e']}},
    series: [{type: 'heatmap', data: assoc.cells, itemStyle: {borderColor: '#0b1324', borderWidth: 2, borderRadius: 3},
      label: {show: true, color: '#fff', fontSize: 10, formatter: p => p.value[3] || ''}}],
  }), [assoc]);

  const topics = model.topics;
  const topicName = t => t.terms.slice(0, 3).join(' · ');
  const embedOpt = useMemo(() => ({
    grid: {left: 4, right: 4, top: 4, bottom: 4},
    xAxis: {show: false, scale: true}, yAxis: {show: false, scale: true},
    tooltip: {formatter: p => `<b>${esc(p.data[2])}</b><br/>${esc(p.data[3])}`},
    series: [{type: 'scatter', symbolSize: 6, data: filtered.filter(d => d.emb).map(d => [d.emb[0], d.emb[1], d.victim, topicName(topics[d.topic]), d.topic, d.id]),
      itemStyle: {color: p => topicSel == null ? '#338ced' : (p.data[4] === topicSel ? '#e76624' : 'rgba(140,150,170,0.25)'), borderColor: '#0b1324', borderWidth: 1}}],
  }), [filtered, topicSel, topics]);

  const bt = preds.backtest;
  const used = bt.models.find(m => m.name === bt.used);
  const kpis = [
    ['Incidents', filtered.length.toLocaleString()],
    ['Countries', new Set(filtered.flatMap(d => d.country.split(', ')).filter(c => c !== 'Not stated' && !c.startsWith('Global'))).size],
    ['Major', filtered.filter(d => d.severity === 'Major').length],
    ['Caused outages', filtered.filter(d => d.outage === 'Yes').length],
    ['Ransomware', filtered.filter(d => d.vector === 'Ransomware').length],
    ['Hot spots', gi.cells.filter(c => c.cls > 0).length],
  ];

  // sector counts for the map's Sectors menu: inside the date range, before the sector filter itself
  const sectorCounts = useMemo(() => { const c = {}; enriched.forEach(d => { if (d.date >= from && d.date <= to) c[d.sectorGroup] = (c[d.sectorGroup] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]); }, [enriched, from, to]);
  const sectorN = sel.sectorGroup ? sel.sectorGroup.size : 0;
  const activeN = Object.values(sel).reduce((n, s) => n + (s ? s.size : 0), 0) + (from !== minD || to !== maxD ? 1 : 0) + (q ? 1 : 0);
  const datesOn = from !== minD || to !== maxD;
  const shortD = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
  const rangeLabel = `${shortD(from)} – ${shortD(to)}`;
  const back = n => new Date(new Date(maxD).getTime() - (n - 1) * 864e5).toISOString().slice(0, 10);
  const applyPreset = n => { setTo(maxD); setFrom(n ? back(n) : minD); };
  const presetOn = n => to === maxD && from === (n ? back(n) : minD);
  const facet = (field, title, n = 10, color) => {
    const e = count(filtered, field).slice(0, n);
    return (
      <div className="card">
        <div className="card-h">{title}<span className="hint">click to filter</span></div>
        <Chart height={Math.max(90, e.length * 22 + 10)} option={barOption(e, {color, selected: sel[field]})} onClick={p => toggle(field, p.name)} />
      </div>
    );
  };

  return (
    <div className="app">
      <header>
        <div className="brand"><span className="dot" /> Global Cyber Attack Monitor</div>
        <div className="live">
          <span className="pulse" /> Live · data to {maxD} · checked {lastLoaded.toLocaleTimeString()}
          {newIds.size > 0 && <span className="badge">{newIds.size} new</span>}
        </div>
        <button className={'filtbtn' + (activeN ? ' act' : '')} onClick={() => setDrawer(true)}>Filters{activeN ? <span className="badge">{activeN}</span> : null}</button>
        <div className="seg">
          {['map', 'globe'].map(m => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'map' ? '2D map' : '3D globe'}</button>)}
        </div>
      </header>

      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
      <aside className={'filters' + (drawer ? ' open' : '')}>
        <div className="sec-h">Filters <span><button className="link" onClick={clearAll}>Reset</button><button className="link drawer-x" onClick={() => setDrawer(false)}>Done</button></span></div>
        <input className="search" placeholder="Search victim, place, actor…" value={q} onChange={e => setQ(e.target.value)} />
        <div className="dates">
          <label>From<input type="date" value={from} min={minD} max={to} onChange={e => setFrom(e.target.value)} /></label>
          <label>To<input type="date" value={to} min={from} max={maxD} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <button className={'play' + (playing ? ' on' : '')} onClick={() => setPlaying(p => !p)}>{playing ? '■ Stop' : '▶ Play the year month by month'}</button>
        {FILTER_FIELDS.map(([f, label]) => {
          const opts = f === 'country' ? count(enriched.flatMap(d => d.country.split(', ').map(c => ({c}))), 'c') : count(enriched, f);
          const s = sel[f] || new Set();
          return (
            <details key={f} open={['region', 'sectorGroup', 'family'].includes(f) || s.size > 0}>
              <summary>{label}{s.size > 0 && <span className="badge">{s.size}</span>}</summary>
              <div className="chips">
                {opts.slice(0, f === 'actor' ? 20 : 40).map(([v, n]) => (
                  <button key={v} className={'chip' + (s.has(v) ? ' on' : '')} onClick={() => toggle(f, v)}>
                    {f === 'family' && <i style={{background: rgb(FAMILY_COLORS[v])}} />}{v} <em>{n}</em>
                  </button>
                ))}
              </div>
            </details>
          );
        })}
      </aside>

      <main>
        <section className="kpis">
          {kpis.map(([k, v]) => <div key={k} className="kpi"><b>{v}</b><span>{k}</span></div>)}
        </section>
        <section className="mapwrap">
          <MapPanel world={world} incidents={filtered} positions={positions} layers={layers} mode={mode} gi={gi} clusters={clusterRes.clusters}
            risk={riskData} riskSource={riskSource} selected={selected} onSelect={select} recentIds={recentIds} choropleth={choropleth} flyTo={flyTo} groupBy={groupBy} />
          <div className="maptools" ref={toolsRef}>
            <button className={'layerbtn' + (mapMenu === 'sectors' ? ' on' : '') + (sectorN ? ' act' : '')} onClick={() => setMapMenu(m => m === 'sectors' ? null : 'sectors')} aria-expanded={mapMenu === 'sectors'} aria-haspopup="true">
              Sectors{sectorN ? <span className="badge">{sectorN}</span> : null} <span className="car">▾</span>
            </button>
            <button className={'layerbtn' + (mapMenu === 'dates' ? ' on' : '') + (datesOn ? ' act' : '')} onClick={() => setMapMenu(m => m === 'dates' ? null : 'dates')} aria-expanded={mapMenu === 'dates'} aria-haspopup="true">
              {datesOn ? rangeLabel : 'Dates'} <span className="car">▾</span>
            </button>
            <button className={'layerbtn' + (mapMenu === 'layers' ? ' on' : '')} onClick={() => setMapMenu(m => m === 'layers' ? null : 'layers')} aria-expanded={mapMenu === 'layers'} aria-haspopup="true">
              Layers <span className="badge">{Object.values(layers).filter(Boolean).length}</span> <span className="car">▾</span>
            </button>
            {mapMenu === 'sectors' && <div className="layerbox mapmenu">
              <div className="sec-h">Sectors</div>
              {sectorCounts.map(([k, n]) => (
                <label key={k}><input type="checkbox" checked={!!(sel.sectorGroup && sel.sectorGroup.has(k))} onChange={() => toggle('sectorGroup', k)} /> {k} <em>{n}</em></label>
              ))}
              <div className="menu-foot"><button className="ghost" onClick={() => setSel(s => ({...s, sectorGroup: new Set()}))}>Clear</button><button className="primary" onClick={() => setMapMenu(null)}>Done · {filtered.length}</button></div>
            </div>}
            {mapMenu === 'dates' && <div className="layerbox mapmenu">
              <div className="sec-h">Date range</div>
              <div className="presets">{PRESETS.map(([l, n]) => (
                <button key={l} className={presetOn(n) ? 'on' : ''} onClick={() => { applyPreset(n); setMapMenu(null); }}>{l}</button>))}</div>
              <div className="sec-h sub">Custom</div>
              <label className="dl">From<input type="date" value={from} min={minD} max={to} onChange={e => e.target.value && setFrom(e.target.value)} /></label>
              <label className="dl">To<input type="date" value={to} min={from} max={maxD} onChange={e => e.target.value && setTo(e.target.value)} /></label>
              <div className="menu-foot"><button className="primary" onClick={() => setMapMenu(null)}>Done · {filtered.length}</button></div>
            </div>}
            {mapMenu === 'layers' && <div className="layerbox mapmenu">
              <div className="sec-h">Colour dots by</div>
              <div className="seg2">{[['family', 'Attack family'], ['sector', 'Sector']].map(([k, l]) => <button key={k} className={groupBy === k ? 'on' : ''} aria-pressed={groupBy === k} onClick={() => setGroupBy(k)}>{l}</button>)}</div>
              <div className="sec-h sub">Layers</div>
              {Object.keys(LAYER_LABELS).map(k => (
                <label key={k} className={(mode === 'globe' && (k === 'heat' || k === 'hex')) ? 'dis' : ''}>
                  <input type="checkbox" checked={layers[k]} onChange={() => setLayers(l => ({...l, [k]: !l[k]}))} /> {LAYER_LABELS[k]}
                </label>
              ))}
              <label><input type="checkbox" checked={spreadOn} onChange={() => setSpreadOn(s => !s)} /> Spread stacked points</label>
              {mode === 'globe' && <div className="note">Heatmap and hex layers work in 2D map view.</div>}
              <div className="menu-foot"><button className="primary" onClick={() => setMapMenu(null)}>Done</button></div>
            </div>}
          </div>
          <div className={'legend' + (legendOpen ? '' : ' closed')}>
            <button className="legbtn" onClick={() => setLegendOpen(o => !o)} aria-expanded={legendOpen} title={legendOpen ? 'Minimise legend' : 'Expand legend'}>{legendOpen ? '–' : '+ Legend'}</button>
            {legendOpen && <>
            {Object.entries(groupBy === 'sector' ? SECTOR_COLORS : FAMILY_COLORS).map(([k, c]) => <span key={k}><i style={{background: rgb(c)}} />{k}</span>)}
            {layers.gistar && <><span><i style={{background: '#eb4646'}} />Hot spot</span><span><i style={{background: '#286ee1'}} />Cold spot</span></>}
            <span className="muted">Big dots = major{playing ? ' · blinking = newest 3 days shown' : ''}</span>
            </>}
          </div>
          {selected && (
            <div className="detail" ref={detailRef} role="dialog" aria-label="Incident details">
              <button className="x" onClick={() => setSelected(null)} aria-label="Close" title="Close">×</button>
              <div className="d-h">{selected.victim}</div>
              <div className="d-sub">{selected.date} · {selected.place} <span className="tag">{PREC_LABEL[selected.precision] || selected.precision + '-level location'}</span></div>
              {selected.locSource && <div className="d-sub muted">Location from: {selected.locSource}{selected.locConfidence != null && selected.locConfidence < 1 ? ` (name match ${Math.round(selected.locConfidence * 100)}%)` : ''}</div>}
              <div className="d-tags"><span className="tag">{selected.sectorGroup}</span><span className="tag">{selected.vector}</span><span className="tag">{selected.severity}</span>{selected.outage === 'Yes' && <span className="tag warn">Outage</span>}{selected.actor !== 'Not named' && <span className="tag">{selected.actor}</span>}</div>
              <p>{selected.what}</p>
              {selected.impact && selected.impact !== selected.what && <p className="muted">{selected.impact}</p>}
              <div className="links">{selected.record && <a href={selected.record} target="_blank" rel="noreferrer">Record</a>}{selected.sources.map((s, i) => <a key={i} href={s} target="_blank" rel="noreferrer">Source {i + 1}</a>)}</div>
              {selected.sources.some(s => /^https:\/\/haveibeenpwned\.com\//.test(s)) && <div className="d-sub muted">Breach data: <a href="https://haveibeenpwned.com/" target="_blank" rel="noreferrer">Have I Been Pwned</a>, adapted under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></div>}
            </div>
          )}
        </section>

        <nav className="tabs">
          {[['overview', 'Overview'], ['spatial', 'Spatial analysis'], ['ml', 'ML & prediction'], ['feed', 'Incident feed'], ['methods', 'Methods & caveats']].map(([k, l]) =>
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </nav>

        {tab === 'overview' && (
          <div className="grid">
            <div className="card wide">
              <div className="card-h">Incidents per week, by attack family<span className="hint">pins = unusual weeks (robust z &gt; 3.5)</span></div>
              <Chart height={230} option={timelineOpt} onClick={p => { if (p.name && /^\d{4}-/.test(p.name)) { const s = p.name; const e = new Date(new Date(s).getTime() + 6 * 864e5).toISOString().slice(0, 10); setFrom(s); setTo(e); } }} />
              <div className="hint">Click a week to zoom the whole dashboard to it.</div>
            </div>
            {facet('sectorGroup', 'Sectors', 14, '#338ced')}
            {facet('vector', 'Attack vectors', 11, '#e76624')}
            {facet('country', 'Countries', 15, '#00a888')}
            {facet('region', 'Regions', 8, '#9887ef')}
            <div className="card">
              <div className="card-h">Time of day (where reported)</div>
              <Chart height={130} option={barOption(['Night (00–06)', 'Morning (06–12)', 'Afternoon (12–18)', 'Evening (18–24)'].map(k => [k, filtered.filter(d => d.timeOfDay === k).length]).reverse(), {color: '#d28e05'})} />
              <div className="hint">{filtered.filter(d => d.timeOfDay).length} of {filtered.length} incidents give a time of day.</div>
            </div>
            {facet('actor', 'Named threat actors', 10, '#e24d8b')}
          </div>
        )}

        {tab === 'spatial' && (
          <div className="grid">
            <div className="card wide">
              <div className="card-h">Hot spot analysis (Getis-Ord Gi*)</div>
              <div className="controls">
                <label>Grid cell <select value={params.size} onChange={e => setParams(p => ({...p, size: +e.target.value}))}>{[2, 3, 4, 6, 8].map(v => <option key={v} value={v}>{v}°</option>)}</select></label>
                <label>Neighbourhood <input type="range" min="300" max="2500" step="100" value={params.band} onChange={e => setParams(p => ({...p, band: +e.target.value}))} /> {params.band} km</label>
                <label>Study area <select value={params.pad ? 1 : 0} onChange={e => setParams(p => ({...p, pad: e.target.value === '1'}))}><option value={0}>Attacked areas only</option><option value={1}>Attacked areas + empty surroundings</option></select></label>
                <button className="mini" onClick={() => setLayers(l => ({...l, gistar: true, points: false, choropleth: false}))}>Show on map</button>
              </div>
              <p className="muted">Global Moran's I = <b>{gi.moran ? gi.moran.I.toFixed(3) : '–'}</b> (z {gi.moran ? gi.moran.z.toFixed(1) : '–'}, {gi.moran && gi.moran.p < 0.01 ? 'p < 0.01: incidents are spatially clustered' : 'not significant'}) across {gi.moran?.n} cells.
                {' '}{gi.cells.filter(c => c.cls > 0).length} hot-spot cells and {gi.cells.filter(c => c.cls < 0).length} cold-spot cells at ≥90% confidence after FDR correction.</p>
              <table className="tbl">
                <thead><tr><th>Hot spot</th><th>Incidents</th><th>Gi* z</th><th>Confidence</th><th>Trend (emerging hot spot)</th><th>Monthly</th></tr></thead>
                <tbody>
                  {gi.emerging.filter(c => c.cls > 0).sort((a, b) => b.z - a.z).slice(0, 12).map(c => (
                    <tr key={c.key} onClick={() => setFlyTo([c.lon, c.lat, 4, Date.now()])}>
                      <td>{count(c.items, 'place')[0]?.[0] || `${c.lat.toFixed(0)}°, ${c.lon.toFixed(0)}°`}</td><td>{c.n}</td><td>{c.z.toFixed(2)}</td><td>{c.conf}%</td>
                      <td><span className={'trend ' + c.label}>{c.label}</span></td>
                      <td><Spark s={c.series} /></td>
                    </tr>))}
                </tbody>
              </table>
              <p className="muted">{gi.cells.some(c => c.cls < 0)
                ? <>Cold spots (areas significantly quieter than the average attacked area): {count(gi.cells.filter(c => c.cls < 0).flatMap(c => c.items), 'place').slice(0, 6).map(x => x[0]).join(', ')}. Shown in blue on the map.</>
                : <>No statistically significant cold spots with these settings. Reported attacks are heavily skewed toward a few places, so "quiet" areas rarely pass the significance test; try a larger neighbourhood, or use the Diminishing trend label above to see places that are cooling down.</>}
                {' '}Tip: pick a sector or attack vector in the filters to get hot spots for just that sector.</p>
            </div>
            <div className="card wide">
              <div className="card-h">Spatial clusters (DBSCAN, great-circle distance)</div>
              <div className="controls">
                <label>Radius ε <input type="range" min="100" max="1500" step="50" value={params.eps} onChange={e => setParams(p => ({...p, eps: +e.target.value}))} /> {params.eps} km</label>
                <label>Min incidents <input type="range" min="3" max="25" value={params.minPts} onChange={e => setParams(p => ({...p, minPts: +e.target.value}))} /> {params.minPts}</label>
                <button className="mini" onClick={() => setLayers(l => ({...l, clusters: true}))}>Show on map</button>
              </div>
              <p className="muted">{clusterRes.clusters.length} clusters; {clusterRes.noise} incidents are isolated (noise).</p>
              <table className="tbl">
                <thead><tr><th>Cluster</th><th>Incidents</th><th>Spread</th><th>Main places</th><th>Main sectors</th><th>Main vectors</th></tr></thead>
                <tbody>{clusterRes.clusters.slice(0, 12).map(c => (
                  <tr key={c.id} onClick={() => setFlyTo([c.lon, c.lat, 3.5, Date.now()])}>
                    <td>C{c.id + 1}</td><td>{c.n}</td><td>{Math.round(c.radiusKm)} km</td>
                    <td>{c.places.map(x => x[0].split(',')[0]).join(', ')}</td><td>{c.sectors.map(x => `${x[0]} (${x[1]})`).join(', ')}</td><td>{c.vectors.map(x => x[0]).join(', ')}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'ml' && (
          <div className="grid">
            <div className="card wide">
              <div className="card-h">Where and which sector is likely to be hit next (next {preds.horizonDays} days from {preds.asOf})</div>
              <div className="controls">
                <label><input type="radio" checked={riskSource === 'model'} onChange={() => setRiskSource('model')} /> Trained model ({bt.used})</label>
                <label><input type="radio" checked={riskSource === 'hawkes'} onChange={() => setRiskSource('hawkes')} /> Self-exciting live score (follows filters)</label>
                {riskSource === 'hawkes' && <label>Half-life <input type="range" min="7" max="90" value={params.halfLife} onChange={e => setParams(p => ({...p, halfLife: +e.target.value}))} /> {params.halfLife} d</label>}
                <button className="mini" onClick={() => setLayers(l => ({...l, risk: true}))}>Show 3D risk columns on map</button>
              </div>
              <p className="readme">How to read this: each row is the chance that at least one attack on that sector in that place is <b>publicly reported</b> in the next {preds.horizonDays} days, based on recent activity there. Treat it as a watch list, not a forecast of specific attacks. Low scores mean quiet in the data, not safe. Places with heavy reporting (Japan, US) rank high partly because they report more.</p>
              <table className="tbl">
                <thead><tr><th>#</th><th>Place</th><th>Sector</th><th>Chance of ≥1 reported incident</th><th>Why</th></tr></thead>
                <tbody>{(riskSource === 'model'
                  ? preds.cells.filter(c => !(sel.sectorGroup && sel.sectorGroup.size) || sel.sectorGroup.has(c.sector)).slice(0, 20).map(c => ({...c, why: `${c.cell90} in this place+sector, ${c.place90} in place, ${c.sector90} in sector (last 90 d)${c.daysSince != null ? `; last ${c.daysSince} d ago` : ''}`}))
                  : hk.slice(0, 20).map(c => ({...c, prob: c.p30, why: `${c.n} incidents in window; recency-weighted burst ${c.excite.toFixed(2)}`}))
                ).map((c, i) => (
                  <tr key={c.place + c.sector} onClick={() => setFlyTo([c.lon, c.lat, 3.5, Date.now()])}>
                    <td>{i + 1}</td><td>{c.place}</td><td>{c.sector}</td>
                    <td><div className="pbar"><i style={{width: pct(c.prob)}} /><span>{pct(c.prob)}</span></div></td><td className="muted">{c.why}</td>
                  </tr>))}</tbody>
              </table>
              <p className="muted">Read these as "where reporting is most likely to show the next incident", not as a forecast of where attackers will strike: the data only holds incidents that were made public, and coverage grew a lot in Nov–Dec 2026.</p>
            </div>
            <div className="card">
              <div className="card-h">Backtest on held-out weeks (from {bt.testFrom})</div>
              <table className="tbl">
                <thead><tr><th>Model</th><th>ROC AUC</th><th>PR AUC</th><th>Hit rate in top 25</th></tr></thead>
                <tbody>{bt.models.map(m => <tr key={m.name} className={m.name === bt.used ? 'hl' : ''}><td>{m.name}</td><td>{m.rocAuc.toFixed(2)}</td><td>{m.prAuc.toFixed(2)}</td><td>{pct(m.precisionAt25)}</td></tr>)}</tbody>
              </table>
              <p className="muted">Base rate {pct(bt.positiveRate)} of place+sector cells see an incident in a 30-day window. Model picked by PR AUC. AUC 0.5 = guessing.</p>
            </div>
            <div className="card">
              <div className="card-h">What drives the prediction (permutation importance)</div>
              <Chart height={240} option={barOption(model.predictions.importance.slice(0, 10).map(f => [FEAT[f.feature] || f.feature, f.value]), {color: '#00a888', valueName: 'drop in PR AUC', fmt: v => (+v).toFixed(3)})} />
            </div>
            <div className="card wide">
              <div className="card-h">Sector × attack vector: which pairs occur more than chance<span className="hint">red = more than expected · blue = less · numbers = count</span></div>
              <Chart height={330} option={assocOpt} onClick={p => { toggle('sectorGroup', assoc.A[p.value[1]]); toggle('vector', assoc.B[p.value[0]]); }} />
            </div>
            <div className="card">
              <div className="card-h">Attack-pattern clusters (TF-IDF + k-means on incident text)</div>
              <div className="topics">{topics.map(t => (
                <button key={t.id} className={'topic' + (topicSel === t.id ? ' on' : '')} onClick={() => setTopicSel(s => s === t.id ? null : t.id)}>
                  <b>{topicName(t)}</b><em>{t.size}</em><span>{t.sectors.map(s => s[0]).join(', ')}</span>
                </button>))}</div>
            </div>
            <div className="card">
              <div className="card-h">Incident similarity map<span className="hint">each dot is an incident; click a pattern to highlight</span></div>
              <Chart height={300} option={embedOpt} onClick={p => { const d = filtered.find(x => x.id === p.data[5]); if (d) select(d); }} />
            </div>
          </div>
        )}

        {tab === 'feed' && (
          <div className="card wide feed">
            <div className="card-h">{filtered.length} incidents (newest first)</div>
            {filtered.slice(0, 300).map(d => (
              <div key={d.id} className={'row' + (selected?.id === d.id ? ' on' : '')} onClick={() => select(d)}>
                <i style={{background: rgb(FAMILY_COLORS[d.family])}} />
                <span className="date">{d.date}</span>
                <span className="who">{d.victim}{(newIds.has(d.id) || d.live) && <span className="badge">new</span>}</span>
                <span className="muted">{d.place}</span>
                <span className="muted">{d.sectorGroup}</span>
                <span className="muted">{d.vector}</span>
              </div>))}
          </div>
        )}

        {tab === 'methods' && <Methods model={model} data={data} />}
      </main>
    </div>
  );
}

const FEAT = {cell_30: 'Place+sector, last 30 d', cell_90: 'Place+sector, last 90 d', cell_365: 'Place+sector, all time', cell_decay: 'Place+sector, recency-weighted',
  days_since: 'Days since last in place+sector', major_share: 'Share of major incidents', place_30: 'Place, last 30 d', place_90: 'Place, last 90 d', place_decay: 'Place, recency-weighted',
  sector_30: 'Sector, last 30 d', sector_90: 'Sector, last 90 d', sector_decay: 'Sector, recency-weighted', global_30: 'Worldwide, last 30 d', global_ratio: 'Worldwide momentum'};

function Spark({s}) {
  const max = Math.max(1, ...s), w = 90, h = 20;
  const pts = s.map((v, i) => `${(i / Math.max(1, s.length - 1)) * w},${h - (v / max) * h}`).join(' ');
  return <svg width={w} height={h}><polyline points={pts} fill="none" stroke="#eb6263" strokeWidth="2" /></svg>;
}

const PREC_LABEL = { hq: 'Head-office address', site: 'Exact site', city: 'City-level location', state: 'State-level location', country: 'Country-level location' };

function Methods({model, data}) {
  const g = model.geocoding;
  return (
    <div className="card wide methods">
      <div className="card-h">How this works</div>
      <h4>Data</h4>
      <p>{data.length} publicly reported incidents from December 2025 to {model.generated}, compiled from CyberOutages incident records (each cites news or regulator sources), the CSIS Significant Cyber Incidents list and CM-Alliance. New incidents are added by daily agents that collect, check and publish them, and by a daily job (10:17 UTC) that reads the CyberOutages RSS feed.</p>
      <h4>Location precision</h4>
      <p>Locations are the victim organisation's site or headquarters as reported, not the attacker's location. Geocoded to a head-office or site address ({(g.hq || 0) + (g.site || 0)}), city ({g.city || 0}), US state ({g.state || 0}), country ({g.country || 0}), several countries ({g.multi || 0}, placed at the first) or not mappable ({g.none || 0}, global online services or unstated). Head-office addresses come from public registers: the US national provider register (NPPES) for healthcare providers, the US Census geocoder and Wikidata; only unambiguous name matches are used, and uncertain ones are held back for review. The source is shown when you click a point. Points sharing a state or country centre are spread in a small spiral for display only; analysis uses the real centre.</p>
      <h4>Spatial analysis</h4>
      <p><b>Hot and cold spots</b> use Getis-Ord Gi* on a lat/long grid with a fixed distance band and Benjamini–Hochberg false-discovery-rate correction, the method behind ArcGIS Pro's Hot Spot Analysis. <b>Emerging hot spots</b> add a Mann–Kendall trend test on each hot cell's monthly counts (New, Intensifying, Persistent, Diminishing, Sporadic), simplified from ESRI's Emerging Hot Spot Analysis. <b>Global Moran's I</b> tests whether incidents cluster at all. <b>DBSCAN</b> with great-circle distance finds dense clusters of any shape. All of these re-run in your browser whenever you change a filter.</p>
      <h4>Prediction</h4>
      <p>Each place (US state or country) × sector pair is scored for the chance of at least one reported incident in the next 30 days. Features are recent counts and recency-weighted counts for the pair, the place and the sector, which is the self-exciting (Hawkes) idea used in cyber-insurance risk models and in near-repeat crime forecasting: an attack raises the short-term chance of more in the same place and sector. A gradient-boosting model, a logistic regression and their average are trained on two-week snapshots and tested on the most recent held-out weeks; the one with the best PR AUC is used. The "self-exciting live score" is a transparent alternative that follows your filters.</p>
      <h4>Pattern mining</h4>
      <p>Our incident summaries (what happened, cause, vector) is turned into TF-IDF vectors, reduced with SVD and grouped with k-means into attack patterns. The sector × vector matrix shows adjusted standardised residuals of a chi-square test: cells beyond ±1.96 occur more or less often than chance at p &lt; 0.05. Unusual weeks are flagged when the count is over 3.5 robust z-scores above the rolling 8-week median.</p>
      <h4>Author and licence</h4>
      <p>Created by Dr. Kuntal Ganguly. For non-commercial use only: the code is under PolyForm Noncommercial 1.0.0, and the text, summaries and charts are under <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">CC BY-NC 4.0</a>. Credit "Dr. Kuntal Ganguly" with a link to <a href="https://github.com/gangulydrkuntal/terra-cyber-monitor" target="_blank" rel="noreferrer">github.com/gangulydrkuntal/terra-cyber-monitor</a>. Third-party data stays under its owners' terms.</p>
      <h4>Source credits</h4>
      <p>Incident facts: <a href="https://cyberoutages.com" target="_blank" rel="noreferrer">CyberOutages</a> (IT RoundTable), the <a href="https://www.csis.org/programs/strategic-technologies-program/significant-cyber-incidents" target="_blank" rel="noreferrer">CSIS Significant Cyber Incidents list</a>, <a href="https://www.cm-alliance.com" target="_blank" rel="noreferrer">CM-Alliance</a> and the reports linked from each incident. Breach data from <a href="https://haveibeenpwned.com/" target="_blank" rel="noreferrer">Have I Been Pwned</a> and city positions from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, both adapted under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Map outlines: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>. Summaries are written by this project from the facts in those reports; none of these sources endorses it.</p>
      <h4>Caveats</h4>
      <ul>
        <li>This is reported incidents, not all attacks. Reporting rules differ by country, so the US (breach-notification portals) and Japan (company disclosures) dominate.</li>
        <li>Coverage grows sharply in November–December 2026, so recent spikes partly reflect more sources, not only more attacks. The model inherits this bias.</li>
        <li>About 40% of US rows are healthcare breach filings to the HHS breach portal, which inflates US healthcare.</li>
        <li>Time of day and threat actor are rarely published.</li>
      </ul>
      <h4>References</h4>
      <ul>
        <li><a href="https://pro.arcgis.com/en/pro-app/latest/tool-reference/space-time-pattern-mining/emerginghotspots.htm" target="_blank" rel="noreferrer">ESRI: Emerging Hot Spot Analysis</a></li>
        <li><a href="https://arxiv.org/abs/2311.15701" target="_blank" rel="noreferrer">Cyber risk modelling using a two-phase Hawkes process with external excitation (arXiv 2311.15701)</a></li>
        <li><a href="https://www.cambridge.org/core/journals/annals-of-actuarial-science/article/multivariate-hawkes-process-for-cyber-insurance/6A007F9E2CCDA46919EDF79AC791A08D" target="_blank" rel="noreferrer">Multivariate Hawkes process for cyber insurance (Annals of Actuarial Science)</a></li>
        <li><a href="https://www.mdpi.com/2078-2489/12/1/2" target="_blank" rel="noreferrer">The spatial analysis of malicious URLs (Information, 2020): hot spot analysis of cyber threats</a></li>
      </ul>
    </div>
  );
}
