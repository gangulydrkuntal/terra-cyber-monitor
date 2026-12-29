// "Agent operations" pop-up: how the collection agents find, check and map attack events.
// Self-contained: it reads the same incidents the dashboard loads, plus data/agents.json
// (the agents' run log), and does not touch the dashboard's own state or visuals.
import {useEffect, useMemo, useRef, useState} from 'react';
import {geoAzimuthalEquidistant, geoPath, geoGraticule10} from 'd3-geo';
import './agentops.css';

const FAM = {'Ransomware': '#e76624', 'Data breach': '#338ced', 'Supply chain': '#00a888', 'Other attack': '#a0aab8'};
const family = d => d.vector === 'Ransomware' ? 'Ransomware' : d.vector.startsWith('Supply chain') ? 'Supply chain'
  : d.type === 'Data breach' ? 'Data breach' : 'Other attack';

// Pipeline layout in a 1000 x 360 box
const N = {
  news: {x: 70, y: 70, label: 'News & regulators', sub: 'breach portals, filings, press', kind: 'src'},
  rss: {x: 70, y: 180, label: 'CyberOutages feed', sub: 'RSS, source-linked records', kind: 'src'},
  csis: {x: 70, y: 290, label: 'CSIS / CM-Alliance', sub: 'significant incidents lists', kind: 'src'},
  collector: {x: 300, y: 95, label: 'Collector agent', sub: 'daily at 07:41 London', kind: 'agent', hour: 7, minute: 41},
  live: {x: 300, y: 265, label: 'Live feed job', sub: 'GitHub Action, daily at 10:17 UTC', kind: 'agent', hour: 10, minute: 17, utc: true},
  validator: {x: 520, y: 95, label: 'Validator agent', sub: 'daily at 08:41 London', kind: 'agent', hour: 8, minute: 41},
  geo: {x: 700, y: 180, label: 'Geocoder', sub: 'head office / city / country', kind: 'step'},
  reg: {x: 540, y: 255, label: 'Public registers', sub: 'NPPES, US Census, Wikidata', kind: 'src'},
  hq: {x: 430, y: 298, label: 'Head-office finder', sub: 'GitHub Action, run by hand', kind: 'agent', event: 'run by hand'},
  guard: {x: 780, y: 298, label: 'PR guard agent', sub: 'checks every pull request', kind: 'agent', event: 'on every pull request'},
  ml: {x: 850, y: 180, label: 'Spatial + ML', sub: 'Gi*, DBSCAN, risk model', kind: 'step'},
  map: {x: 950, y: 300, label: 'Map', sub: 'dashboard', kind: 'out'},
};
const EDGES = [['news', 'collector'], ['csis', 'collector'], ['rss', 'collector'], ['rss', 'live'], ['collector', 'validator'],
  ['validator', 'geo'], ['live', 'geo'], ['geo', 'ml'], ['ml', 'map'],
  ['hq', 'reg'], ['reg', 'geo'], ['guard', 'map']];
const routeFor = d => {
  if (d.live) return ['rss', 'live', 'geo', 'ml', 'map'];
  const src = /CSIS|CM-Alliance/.test(d.compiledBy) ? 'csis' : /CyberOutages/.test(d.compiledBy) ? 'rss' : 'news';
  return [src, 'collector', 'validator', 'geo', 'ml', 'map'];
};
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
// Next run: hourly jobs have only a minute; daily agents run at hour:minute London time (handles GMT/BST).
const londonOffsetMin = d => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}).formatToParts(d).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(d.getTime() / 6e4) * 6e4) / 6e4; };
const nextRun = (n, now) => {
  if (n.event) return null;
  if (n.utc) { const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), n.hour, n.minute)); if (t <= now) t.setUTCDate(t.getUTCDate() + 1); return t; }
  if (n.hour == null) { const t = new Date(now); t.setUTCSeconds(0, 0); t.setUTCMinutes(n.minute); if (t <= now) t.setUTCHours(t.getUTCHours() + 1); return t; }
  for (let add = 0; add < 3; add++) {
    const day = new Date(now.getTime() + add * 864e5);
    const guess = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), n.hour, n.minute));
    const t = new Date(guess.getTime() - londonOffsetMin(guess) * 6e4);
    if (t > now) return t;
  }
  return now;
};
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')} m` : `${m}:${String(s % 60).padStart(2, '0')}`; };
const esc = s => String(s);

export default function AgentOps({data, world, onClose}) {
  const [log, setLog] = useState([]);
  const [now, setNow] = useState(new Date());
  const [caught, setCaught] = useState([]);
  const [paused, setPaused] = useState(false);
  const pipe = useRef(null), radar = useRef(null), st = useRef({parts: [], blips: [], i: 0, last: 0, sweep: 0});

  useEffect(() => { fetch('data/agents.json', {cache: 'no-store'}).then(r => r.ok ? r.json() : null).then(j => j && setLog(j.log || [])).catch(() => {}); }, []);
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(h); }, []);
  useEffect(() => { const k = e => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);

  const recent = useMemo(() => data.filter(d => d.date).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80).reverse(), [data]);
  const maxD = recent.length ? recent[recent.length - 1].date : '';
  const stats = useMemo(() => {
    const lags = data.filter(d => d.start && d.date >= d.start).map(d => days(d.start, d.date)).sort((a, b) => a - b);
    const q = p => lags.length ? lags[Math.floor(p * (lags.length - 1))] : null;
    const bins = [['Same day', 0, 0], ['1–7 days', 1, 7], ['8–30 days', 8, 30], ['31–90 days', 31, 90], ['Over 90 days', 91, 1e9]]
      .map(([l, a, b]) => [l, lags.filter(v => v >= a && v <= b).length]);
    const last = n => data.filter(d => d.date && days(d.date, maxD) < n).length;
    const daily = [];
    for (let i = 29; i >= 0; i--) { const dt = new Date(new Date(maxD).getTime() - i * 864e5).toISOString().slice(0, 10); daily.push([dt, data.filter(d => d.date === dt).length]); }
    const src = {};
    data.forEach(d => { const k = d.live ? 'Live feed job' : /CSIS/.test(d.compiledBy) ? 'CSIS' : /CM-Alliance/.test(d.compiledBy) ? 'CM-Alliance' : /CyberOutages/.test(d.compiledBy) ? 'CyberOutages' : 'Other news'; src[k] = (src[k] || 0) + 1; });
    return {median: q(0.5), p25: q(0.25), p75: q(0.75), n: lags.length, bins, d1: last(1), d7: last(7), daily, src: Object.entries(src).sort((a, b) => b[1] - a[1])};
  }, [data, maxD]);

  // ---------- pipeline animation
  useEffect(() => {
    const cv = pipe.current, ctx = cv.getContext('2d');
    let raf;
    const size = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio; };
    size(); const ro = new ResizeObserver(size); ro.observe(cv);
    const S = st.current;
    let prev = 0;
    const draw = t => {
      const dt = Math.min(100, prev ? t - prev : 16); prev = t;
      const W = cv.width, H = cv.height, sx = W / 1000, sy = H / 360, k = Math.min(sx, sy);
      const P = n => [N[n].x * sx, N[n].y * sy];
      ctx.clearRect(0, 0, W, H);
      // edges
      ctx.lineWidth = 2 * k; ctx.setLineDash([4 * k, 6 * k]); ctx.lineDashOffset = -t / 40;
      EDGES.forEach(([a, b]) => { const [x1, y1] = P(a), [x2, y2] = P(b); ctx.strokeStyle = 'rgba(120,150,200,0.35)'; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2); ctx.stroke(); });
      ctx.setLineDash([]);
      // spawn
      if (!paused && t - S.last > 650 && recent.length) {
        S.last = t; const d = recent[S.i % recent.length]; S.i++;
        S.parts.push({d, route: routeFor(d), seg: 0, p: 0, col: FAM[family(d)]});
      }
      // move particles; only the newest one at an agent gets a name label, so labels never pile up
      const labelled = [...S.parts].reverse().find(q => !q.done && ['collector', 'live'].includes(q.route[q.seg]));
      S.parts.forEach(q => {
        if (!paused) q.p += dt / 1100;  // about 1.1 s per hop
        if (q.p >= 1) { q.seg++; q.p = 0; if (q.seg >= q.route.length - 1) { q.done = true; S.blips.push({d: q.d, t}); setCaught(c => [q.d, ...c.filter(x => x.id !== q.d.id)].slice(0, 14)); } }
        if (q.done) return;
        const [x1, y1] = P(q.route[q.seg]), [x2, y2] = P(q.route[q.seg + 1]);
        const u = q.p, mx = (x1 + x2) / 2;
        const bx = (1 - u) ** 3 * x1 + 3 * (1 - u) ** 2 * u * mx + 3 * (1 - u) * u * u * mx + u ** 3 * x2;
        const by = (1 - u) ** 3 * y1 + 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3 * y2;
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, 14 * k); g.addColorStop(0, q.col); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, 14 * k, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, by, 2.6 * k, 0, 7); ctx.fill();
        if (q === labelled) {
          ctx.font = `${11 * k}px Inter, system-ui, sans-serif`; ctx.fillStyle = 'rgba(232,237,245,0.85)';
          ctx.fillText(esc(q.d.victim).slice(0, 26), bx + 8 * k, by - 8 * k);
        }
      });
      S.parts = S.parts.filter(q => !q.done);
      // nodes
      Object.entries(N).forEach(([id, n]) => {
        const [x, y] = P(id), r = (n.kind === 'agent' ? 30 : n.kind === 'src' ? 20 : 24) * k;
        const busy = S.parts.some(q => q.route[q.seg + 1] === id && q.p > 0.85);
        if (n.kind === 'agent') { // spinning work ring
          ctx.strokeStyle = 'rgba(51,140,237,0.25)'; ctx.lineWidth = 5 * k; ctx.beginPath(); ctx.arc(x, y, r + 7 * k, 0, 7); ctx.stroke();
          ctx.strokeStyle = '#6aabf1'; ctx.beginPath(); const a = t / 500; ctx.arc(x, y, r + 7 * k, a, a + 1.4); ctx.stroke();
        }
        ctx.fillStyle = n.kind === 'src' ? '#1a2740' : n.kind === 'out' ? '#3a1b22' : n.kind === 'agent' ? '#12305e' : '#183a35';
        ctx.strokeStyle = busy ? '#ffffff' : n.kind === 'out' ? '#eb6263' : n.kind === 'step' ? '#00a888' : '#338ced';
        ctx.lineWidth = (busy ? 3 : 1.5) * k; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.textAlign = 'center'; ctx.fillStyle = '#e8edf5'; ctx.font = `600 ${12 * k}px Inter, system-ui, sans-serif`;
        ctx.fillText(n.label, x, y + r + 18 * k);
        ctx.fillStyle = '#8d99ae'; ctx.font = `${10.5 * k}px Inter, system-ui, sans-serif`; ctx.fillText(n.sub, x, y + r + 32 * k);
        ctx.textAlign = 'left';
      });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [recent, paused]);

  // ---------- radar (north-polar azimuthal projection of the world)
  useEffect(() => {
    const cv = radar.current, ctx = cv.getContext('2d');
    let raf;
    const S = st.current;
    const D = () => cv.width;
    const size = () => { const r = cv.getBoundingClientRect(); cv.width = cv.height = r.width * devicePixelRatio; };
    size(); const ro = new ResizeObserver(size); ro.observe(cv);
    const all = data.filter(d => d.lon != null && d.date && days(d.date, maxD) <= 30);
    const draw = t => {
      const W = D(), R = W / 2 - 4;
      const proj = geoAzimuthalEquidistant().rotate([0, -90]).scale(R / Math.PI).translate([W / 2, W / 2]).clipAngle(179.9);
      const path = geoPath(proj, ctx);
      ctx.clearRect(0, 0, W, W);
      ctx.save(); ctx.beginPath(); ctx.arc(W / 2, W / 2, R, 0, 7); ctx.clip();
      ctx.fillStyle = '#04101c'; ctx.fillRect(0, 0, W, W);
      ctx.strokeStyle = 'rgba(0,200,140,0.12)'; ctx.lineWidth = 1; ctx.beginPath(); path(geoGraticule10()); ctx.stroke();
      if (world) { ctx.fillStyle = 'rgba(0,168,136,0.16)'; ctx.strokeStyle = 'rgba(0,200,150,0.35)'; ctx.beginPath(); path(world); ctx.fill(); ctx.stroke(); }
      if (!paused) S.sweep = (t / 2600) % (2 * Math.PI);
      const sw = S.sweep;
      const grd = ctx.createConicGradient ? ctx.createConicGradient(sw - 0.9, W / 2, W / 2) : null;
      if (grd) { grd.addColorStop(0, 'rgba(0,255,170,0)'); grd.addColorStop(0.14, 'rgba(0,255,170,0.28)'); grd.addColorStop(0.1433, 'rgba(0,255,170,0)'); ctx.fillStyle = grd; ctx.fillRect(0, 0, W, W); }
      ctx.strokeStyle = 'rgba(0,255,170,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W / 2, W / 2); ctx.lineTo(W / 2 + R * Math.cos(sw), W / 2 + R * Math.sin(sw)); ctx.stroke();
      // blips: light up when the sweep passes, fade afterwards
      all.forEach(d => {
        const p = proj([d.lon, d.lat]); if (!p) return;
        const ang = (Math.atan2(p[1] - W / 2, p[0] - W / 2) + 2 * Math.PI) % (2 * Math.PI);
        const since = ((sw - ang) + 4 * Math.PI) % (2 * Math.PI);
        const a = Math.max(0.18, 1 - since / 4.5);
        const fresh = days(d.date, maxD) <= 3;
        ctx.fillStyle = FAM[family(d)]; ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(p[0], p[1], (fresh ? 4 : 2.6) * devicePixelRatio, 0, 7); ctx.fill();
        if (since < 0.35) { ctx.strokeStyle = FAM[family(d)]; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p[0], p[1], (4 + since * 30) * devicePixelRatio, 0, 7); ctx.stroke(); }
        ctx.globalAlpha = 1;
      });
      ctx.restore();
      ctx.strokeStyle = 'rgba(0,255,170,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W / 2, W / 2, R, 0, 7); ctx.stroke();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [data, world, maxD, paused]);

  const agents = ['collector', 'validator', 'live', 'guard', 'hq'].map(id => ({id, ...N[id], next: nextRun(N[id], now)}));
  const lastFor = id => log.find(l => l.agent.toLowerCase().includes(id === 'live' ? 'live' : id));
  const maxBin = Math.max(1, ...stats.bins.map(b => b[1]));
  const maxDay = Math.max(1, ...stats.daily.map(d => d[1]));

  return (
    <div className="ao-back" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="ao" role="dialog" aria-modal="true" aria-label="Agent operations">
        <div className="ao-top">
          <div>
            <div className="ao-title"><span className="ao-dot" /> Agent operations</div>
            <div className="ao-sub">How the agents find, check and map attack events. Each moving light is a real incident from the log, replayed through the steps it went through.</div>
          </div>
          <div className="ao-actions">
            <button onClick={() => setPaused(p => !p)}>{paused ? '▶ Resume' : '❚❚ Pause'}</button>
            <button className="ao-x" onClick={onClose} aria-label="Close">×</button>
          </div>
        </div>

        <div className="ao-agents">
          {agents.map(a => {
            const l = lastFor(a.id);
            return (
              <div key={a.id} className="ao-agent">
                <div className="ao-a-h"><span className="ao-led" />{a.label}</div>
                <div className="ao-a-next">{a.next ? <>next run in <b>{mmss(a.next - now)}</b></> : <b>{a.event}</b>}</div>
                <div className="ao-a-sub">{a.sub}</div>
                <div className="ao-a-log">{l ? <>{l.time.slice(11)}: {l.text}</> : a.id === 'collector' ? 'Adds new incidents as Unverified rows' : a.id === 'validator' ? 'Cross-checks sources, marks Confirmed / Partly / Single source / Disputed' : a.id === 'guard' ? 'Scores each pull request for secrets, injected prompts, risky workflow changes and AI-bot patterns; blocks high risk' : a.id === 'hq' ? 'Looks up victim head offices in public registers; 72 street addresses found so far' : 'Reads the RSS feed and redeploys the site with new incidents'}</div>
              </div>
            );
          })}
        </div>

        <div className="ao-main">
          <div className="ao-card ao-pipe"><canvas ref={pipe} /></div>
          <div className="ao-card ao-radar">
            <canvas ref={radar} />
            <div className="ao-cap">Sweep of the last 30 days, seen from above the North Pole. Bigger blips are the last 3 days.</div>
          </div>
        </div>

        <div className="ao-row">
          <div className="ao-card">
            <div className="ao-h">Just caught</div>
            <div className="ao-feed">
              {caught.length === 0 && <div className="ao-muted">Waiting for the first incident to reach the map…</div>}
              {caught.map(d => (
                <div key={d.id} className="ao-item">
                  <i style={{background: FAM[family(d)]}} />
                  <span className="ao-v">{d.victim}</span>
                  <span className="ao-muted">{d.place}</span>
                  <span className="ao-lag">{d.start && d.date >= d.start ? `${days(d.start, d.date)} d after it began` : d.date}</span>
                </div>))}
            </div>
          </div>
          <div className="ao-card">
            <div className="ao-h">Time to catch <span className="ao-muted">from incident start to first public report</span></div>
            <div className="ao-big">{stats.median ?? '–'} <small>days median</small></div>
            <div className="ao-muted">Middle half: {stats.p25}–{stats.p75} days · {stats.n} incidents with a known start</div>
            <div className="ao-bars">{stats.bins.map(([l, v]) => (
              <div key={l} className="ao-bar"><span>{l}</span><div><i style={{width: `${(v / maxBin) * 100}%`}} /></div><b>{v}</b></div>))}</div>
          </div>
          <div className="ao-card">
            <div className="ao-h">Catch rate <span className="ao-muted">incidents logged per day, last 30 days</span></div>
            <div className="ao-big">{stats.d7} <small>in 7 days · {stats.d1} on {maxD}</small></div>
            <div className="ao-spark">{stats.daily.map(([dt, v]) => <i key={dt} title={`${dt}: ${v}`} style={{height: `${(v / maxDay) * 100}%`}} />)}</div>
            <div className="ao-h2">Where they came from</div>
            <div className="ao-src">{stats.src.map(([k, v]) => <span key={k}>{k} <b>{v}</b></span>)}</div>
          </div>
        </div>

        <div className="ao-card ao-logcard">
          <div className="ao-h">Agent run log</div>
          {log.length === 0 ? <div className="ao-muted">No runs logged in this build yet.</div> :
            log.slice(0, 12).map((l, i) => <div key={i} className="ao-log"><span className="ao-muted">{l.time}</span> <b>{l.agent}</b> {l.text}</div>)}
        </div>
      </div>
    </div>
  );
}
