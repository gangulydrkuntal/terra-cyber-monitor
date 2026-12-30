// Counts one visit when the page opens, using GoatCounter (https://www.goatcounter.com). No cookies and no
// personal profile. It only asks for a one-pixel image: no outside script runs on this page, because the
// assistant keeps the visitor's own AI key in this browser.
export const COUNTER = 'https://terra-cyber-monitor.goatcounter.com/count';
const LIVE_HOST = 'gangulydrkuntal.github.io'; // local copies, previews and forks are not counted
const OFF = 'visits:off';

export function visitUrl({referrer = '', host = LIVE_HOST, screen, now = Date.now()} = {}) {
  let from = '';
  try { const u = new URL(referrer); if (/^https?:$/.test(u.protocol) && u.host !== host) from = u.origin + u.pathname; } catch { /* opened directly */ }
  const q = new URLSearchParams({p: '/', t: 'Global Cyber Attack Monitor', rnd: String(now)});
  if (from) q.set('r', from);
  if (screen) q.set('s', [screen.width, screen.height, window.devicePixelRatio || 1].join(','));
  return `${COUNTER}?${q}`;
}

// Opening the site once with #dont-count-me leaves this browser out from then on; #count-me undoes it.
// The owner uses this so that their own visits don't count. A short message confirms the choice.
function readChoice() {
  const off = location.hash === '#dont-count-me', on = location.hash === '#count-me';
  try {
    if (off) localStorage.setItem(OFF, '1');
    if (on) localStorage.removeItem(OFF);
    const left = localStorage.getItem(OFF) === '1';
    if (off || on) say(left ? 'Your visits from this browser are not counted.' : 'Your visits from this browser are counted.');
    return left;
  } catch {
    if (off) say('This browser blocks saved settings, so only this visit is left out.');
    return off;
  }
}

function say(text) {
  const note = document.createElement('div');
  note.setAttribute('role', 'status');
  note.style.cssText = 'position:fixed;z-index:9999;top:16px;left:16px;right:16px;margin:auto;max-width:420px;padding:14px 18px;border-radius:10px;background:#fff;color:#101418;font:600 16px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 4px 20px #0008';
  note.textContent = text;
  document.body.append(note);
  setTimeout(() => note.remove(), 8000);
}

export function countVisit() {
  addEventListener('hashchange', readChoice);
  if (readChoice() || location.hostname !== LIVE_HOST || navigator.webdriver) return;
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.src = visitUrl({referrer: document.referrer, screen: window.screen});
}
