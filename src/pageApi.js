import {useEffect, useRef} from 'react';
import {flushSync} from 'react-dom';

// Lets the assistant (public/assistant/site-actions.js) read and steer the dashboard through the same
// state the page's own controls use. App.jsx calls usePageApi() once with its current state and setters.
const settle = () => new Promise(r => setTimeout(r, 80)); // let React render before reading the new state

export default function usePageApi(state) {
  const live = useRef(state);
  live.current = state;
  useEffect(() => {
    const api = {
      data: () => live.current.enriched,
      shown: () => live.current.filtered, // the incidents behind the numbers and charts on the page now
      model: () => live.current.model,
      view() {
        const s = live.current;
        const filters = {};
        for (const [k, v] of Object.entries(s.sel)) if (v && v.size) filters[k] = [...v];
        return {
          from: s.from, to: s.to, search: s.q, filters, mode: s.mode,
          layers: Object.keys(s.layers).filter(k => s.layers[k]),
          incidentsShown: s.filtered.length, openIncident: s.selected ? s.selected.id : null,
        };
      },
      hotSpots() {
        const {gi} = live.current;
        return {moran: gi.moran, cells: gi.emerging.filter(c => c.cls > 0).sort((a, b) => b.z - a.z)};
      },
      /** next: {reset, from, to, search, filters: {field: [values]}, mode, layers: [names], flyTo: [lon, lat, zoom]} */
      async setView(next) {
        const s = live.current;
        // render at once, so the view and counts returned are the new ones even on a slow device
        flushSync(() => {
          s.setPlaying(false);
          if (next.reset) s.clearAll();
          if (next.filters) s.setSel(old => {
            const out = next.reset ? {} : {...old};
            for (const [k, v] of Object.entries(next.filters)) out[k] = new Set(v);
            return out;
          });
          if (next.from) s.setFrom(next.from);
          if (next.to) s.setTo(next.to);
          if (next.search != null) s.setQ(next.search);
          if (next.mode) s.setMode(next.mode);
          if (next.layers) s.setLayers(old => Object.fromEntries(Object.keys(old).map(k => [k, next.layers.includes(k)])));
          if (next.flyTo) s.setFlyTo([...next.flyTo, Date.now()]);
        });
        await settle();
        return api.view();
      },
      async openIncident(id) {
        const d = live.current.enriched.find(x => x.id === id);
        if (!d) return null;
        live.current.select(d);
        await settle();
        return d;
      },
    };
    window.CyberMonitor = api;
    return () => { if (window.CyberMonitor === api) delete window.CyberMonitor; };
  }, []);
}
