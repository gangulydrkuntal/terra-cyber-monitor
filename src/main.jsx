import {StrictMode, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {feature} from 'topojson-client';
import App from './App.jsx';
import AgentOps from './AgentOps.jsx';
import './styles.css';
import {countVisit} from './visits.js';

const POLL_MS = 5 * 60 * 1000; // the daily job and merges redeploy the data; open pages check every 5 minutes
const j = u => fetch(u, {cache: 'no-store'}).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

// Unwrap rings that cross the antimeridian (Russia, Fiji…) so they don't smear across the map; drop Antarctica.
function prepWorld(fc) {
  const unwrap = ring => { const out = [ring[0].slice()]; for (let i = 1; i < ring.length; i++) { let [x, y] = ring[i]; const px = out[i - 1][0]; while (x - px > 180) x -= 360; while (x - px < -180) x += 360; out.push([x, y]); } return out; };
  fc.features = fc.features.filter(f => f.properties.name !== 'Antarctica').map(f => {
    const g = f.geometry; if (!g) return f;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    const fixed = polys.map(p => p.map(unwrap));
    return {...f, geometry: {type: 'MultiPolygon', coordinates: fixed}};
  });
  return fc;
}

function Root() {
  const [state, setState] = useState(null);
  const [err, setErr] = useState(null);
  const [newIds, setNewIds] = useState(new Set());
  const known = useRef(null);
  const [agentsOpen, setAgentsOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = async first => {
      try {
        const [data, model, topo] = await Promise.all([j('data/incidents.json'), j('data/model.json'), first ? j('data/countries.json') : null]);
        if (!alive) return;
        if (known.current) {
          const fresh = data.filter(d => !known.current.has(d.id)).map(d => d.id);
          if (fresh.length) setNewIds(s => new Set([...s, ...fresh]));
        }
        known.current = new Set(data.map(d => d.id));
        setState(s => ({data, model, world: first ? prepWorld(feature(topo, topo.objects.countries)) : s.world, lastLoaded: new Date()}));
      } catch (e) { if (first) setErr(String(e)); }
    };
    load(true);
    const h = setInterval(() => load(false), POLL_MS);
    return () => { alive = false; clearInterval(h); };
  }, []);
  if (err) return <div className="loading">Could not load data: {err}</div>;
  if (!state) return <div className="loading"><span className="pulse" /> Loading incidents…</div>;
  return <>
    <App {...state} newIds={newIds} />
    <button className="ao-launch" onClick={() => setAgentsOpen(true)}><span className="ao-dot" /> Agents at work</button>
    {agentsOpen && <AgentOps data={state.data} world={state.world} onClose={() => setAgentsOpen(false)} />}
  </>;
}
countVisit();
createRoot(document.getElementById('root')).render(<StrictMode><Root /></StrictMode>);
