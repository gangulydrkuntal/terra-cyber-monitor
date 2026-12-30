// Counts visits with GitHub alone: the page asks for a tiny file attached to this repo's "visit-counter" release,
// and GitHub counts its downloads. That number is public. Each browser asks at most once a day (UTC). No cookies
// are sent, nothing about the visitor is added to the request, and no outside script runs on this page.
export const COUNTER = 'https://github.com/gangulydrkuntal/terra-cyber-monitor/releases/download/visit-counter/visit.txt';
const LIVE_HOST = 'gangulydrkuntal.github.io'; // local copies, previews and forks are not counted
const OFF = 'visits:off', LAST = 'visits:last-day';

// True the first time it is asked on a given day. Without storage it can't tell, so every opening counts.
export function firstToday(store, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  try {
    if (store.getItem(LAST) === today) return false;
    store.setItem(LAST, today);
  } catch { /* storage blocked */ }
  return true;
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
  let store = null;
  try { store = window.localStorage; } catch { /* storage blocked */ }
  if (!firstToday(store)) return;
  // The answer can't be read from here and isn't needed: asking for the file is what counts.
  fetch(COUNTER, {mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'}).catch(() => {});
}
