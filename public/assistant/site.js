// Starts the agent runtime in the "Ask the monitor" panel in index.html.
// Adapted from templates/site.js in https://github.com/cognizant-ai-labs/agentic-web (Apache License 2.0).
const GREETING = 'Ask me what has been reported, where and in which sector. I can also read the 30-day prediction and hot spots, and set up the map for you.';

const needsKey = engine => !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === 'demo');

async function start() {
  const status = document.querySelector('#assistant-status');
  const siteBase = new URL('../', import.meta.url).href; // the folder with agent-manifest.json
  try {
    const {boot} = await import('../runtime/index.js');
    const {engine} = await boot('#agent-app', {originUrl: siteBase, sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', siteBase).href});
    const waiting = needsKey(engine);
    status.textContent = waiting ? 'Add your AI provider key in the settings below to start.' : 'Connected to this dashboard.';
    const first = document.querySelector('#ns-msgs .ns-msg.bot');
    if (!waiting && first) first.textContent = GREETING;
  } catch (error) {
    status.textContent = 'The assistant could not load. The rest of the dashboard still works.';
    console.error('Assistant startup failed', error);
  }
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
  const close = () => { show(false); opener.focus(); };
  opener.addEventListener('click', () => { show(true); section.focus(); });
  document.querySelector('#assistant-close').addEventListener('click', close);
  section.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close(); });
  // saving a key reloads the page, so open the panel again if it was open in this tab
  let wasOpen = false;
  try { wasOpen = sessionStorage.getItem('assistant-open') === '1'; } catch { /* storage may be blocked */ }
  if (wasOpen || location.hash === '#assistant') show(true);
}

panel();
await start(); // the actions look for the dashboard's data when they run, so the chat need not wait for it
