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

// The runtime's badge says "awaiting verification" until the first reply arrives, which reads as if something were
// still loading. Say what is really happening: nothing until a question is sent, then waiting for the AI provider.
function plainBadge(app) {
  const badge = app.querySelector('.ns-llmbadge.pending');
  if (!badge) return;
  const update = () => {
    if (!badge.classList.contains('pending')) return observer.disconnect();
    const text = app.querySelector('.ns-turn-status') ? 'Waiting for the AI provider…' : 'Key saved. Ask a question.';
    if (badge.textContent !== text) badge.textContent = text;
  };
  const observer = new MutationObserver(update);
  observer.observe(app, {childList: true, subtree: true});
  update();
}

async function start() {
  const status = document.querySelector('#assistant-status');
  const siteBase = new URL('../', import.meta.url).href; // the folder with agent-manifest.json
  try {
    const {boot} = await import('../runtime/index.js');
    const {engine} = await boot('#agent-app', {originUrl: siteBase, sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', siteBase).href});
    const waiting = needsKey(engine);
    await keyControls(engine, waiting);
    plainBadge(document.querySelector('#agent-app'));
    status.textContent = waiting ? 'This assistant runs on your own AI key. Add one below to start.' : `Running on your own ${await providerName(engine)} key.`;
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
