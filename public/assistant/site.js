// Starts the agent runtime in the "Ask the monitor" panel in index.html.
// Adapted from templates/site.js in https://github.com/cognizant-ai-labs/agentic-web (Apache License 2.0).
const GREETING = 'Ask me what has been reported, where and in which sector. I can also read the 30-day prediction and hot spots, and set up the map for you.';

const needsKey = engine => !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === 'demo');

async function providerName(engine) {
  const {providerForApiKey} = await import('../runtime/ui.js');
  return providerForApiKey(engine.byokKey)?.name || 'AI';
}

// Without a key, the key form comes before the chat. With one, the visitor can change or remove it.
async function keyControls(engine, waiting) {
  const app = document.querySelector('#agent-app'), slot = name => app.querySelector(`[data-ns-slot="${name}"]`);
  if (waiting) return slot('chat').before(slot('settings'));
  const byok = await import('../runtime/byok.js');
  const change = document.querySelector('#assistant-key'), remove = document.querySelector('#assistant-key-remove');
  change.hidden = remove.hidden = false;
  change.addEventListener('click', () => {
    app.querySelector('.ns-settings').open = true;
    const field = app.querySelector('#ns-key');
    field.scrollIntoView({block: 'center'});
    field.focus();
    field.select();
  });
  remove.addEventListener('click', () => {
    for (const p of byok.loadByokStore().profiles) byok.deleteByokProfile(p.id);
    byok.saveTabByokSetup(null);
    location.reload(); // the running assistant still holds the key until the page reloads
  });
}

async function start() {
  const status = document.querySelector('#assistant-status');
  const siteBase = new URL('../', import.meta.url).href; // the folder with agent-manifest.json
  try {
    const {boot} = await import('../runtime/index.js');
    const {engine} = await boot('#agent-app', {originUrl: siteBase, sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', siteBase).href});
    const waiting = needsKey(engine);
    await keyControls(engine, waiting);
    status.textContent = waiting ? 'This assistant runs on your own AI key. Add one below to start.' : `Running on your own ${await providerName(engine)} key.`;
    const first = document.querySelector('#ns-msgs .ns-msg.bot');
    if (!waiting && first) first.textContent = GREETING;
  } catch (error) {
    status.textContent = 'The assistant could not load. The rest of the dashboard still works.';
    console.error('Assistant startup failed', error);
  }
}

// Resize by dragging the left edge, the bottom edge or the corner between them, or with the arrow keys on an edge.
// The size is remembered in this browser. On small screens the panel fills the width and CSS hides the edges.
function sizing(section) {
  const KEY = 'assistant-size', gap = 18, small = () => innerWidth <= 900;
  const clamp = (v, low, high) => Math.round(Math.max(low, Math.min(v, Math.max(low, high))));
  let size = {};
  try { size = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage may be blocked */ }
  const apply = () => {
    for (const [side, px] of [['w', size.w && clamp(size.w, 340, innerWidth - 2 * gap)], ['h', size.h && clamp(size.h, 320, innerHeight - 64 - gap)]]) {
      if (px) section.style.setProperty(`--as-${side}`, `${px}px`); else section.style.removeProperty(`--as-${side}`);
    }
    section.classList.toggle('sized', !!size.h);
  };
  const set = (w, h) => {
    if (w) size.w = clamp(w, 340, innerWidth - 2 * gap);
    if (h) size.h = clamp(h, 320, innerHeight - 64 - gap);
    apply();
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(size)); } catch { /* storage may be blocked */ } };
  for (const edge of section.querySelectorAll('.as-size')) {
    const wide = edge.dataset.size.includes('w'), high = edge.dataset.size.includes('h');
    edge.addEventListener('pointerdown', e => {
      if (small()) return;
      e.preventDefault();
      edge.setPointerCapture(e.pointerId);
      const box = section.getBoundingClientRect(), x = e.clientX, y = e.clientY;
      const move = m => set(wide && box.width + x - m.clientX, high && box.height + m.clientY - y);
      const end = () => { edge.removeEventListener('pointermove', move); save(); };
      edge.addEventListener('pointermove', move);
      edge.addEventListener('lostpointercapture', end, {once: true});
    });
    edge.addEventListener('keydown', e => {
      const step = {ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowDown: [0, 24], ArrowUp: [0, -24]}[e.key];
      if (!step || (step[0] && !wide) || (step[1] && !high)) return;
      e.preventDefault();
      const box = section.getBoundingClientRect();
      set(step[0] && box.width + step[0], step[1] && box.height + step[1]);
      save();
    });
  }
  addEventListener('resize', apply);
  apply();
}

function panel() {
  const section = document.querySelector('#assistant'), opener = document.querySelector('#assistant-open');
  const remember = v => { try { sessionStorage.setItem('assistant-open', v); } catch { /* storage may be blocked */ } };
  const show = open => {
    section.classList.toggle('open', open);
    opener.hidden = open;
    opener.setAttribute('aria-expanded', String(open));
    remember(open ? '1' : '0');
  };
  const min = document.querySelector('#assistant-min'), max = document.querySelector('#assistant-max');
  // Minimised, only the title bar stays; an answer in progress carries on.
  const minimise = on => {
    section.classList.toggle('min', on);
    min.textContent = on ? '▢' : '–';
    min.title = on ? 'Restore' : 'Minimise';
    min.setAttribute('aria-label', on ? 'Restore the assistant' : 'Minimise the assistant');
  };
  min.addEventListener('click', () => minimise(!section.classList.contains('min')));
  max.addEventListener('click', () => {
    const on = section.classList.toggle('max');
    minimise(false);
    max.title = on ? 'Normal size' : 'Bigger';
    max.setAttribute('aria-label', on ? 'Return the assistant to normal size' : 'Make the assistant bigger');
    max.setAttribute('aria-pressed', String(on));
  });
  sizing(section);
  const close = () => { show(false); opener.focus(); };
  opener.addEventListener('click', () => { minimise(false); show(true); section.focus(); });
  document.querySelector('#assistant-close').addEventListener('click', close);
  section.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close(); });
  // saving a key reloads the page, so open the panel again if it was open in this tab
  let wasOpen = false;
  try { wasOpen = sessionStorage.getItem('assistant-open') === '1'; } catch { /* storage may be blocked */ }
  if (wasOpen || location.hash === '#assistant') show(true);
}

panel();
await start(); // the actions look for the dashboard's data when they run, so the chat need not wait for it
