// Settings menu: start or stop a Zip (Codex) v Bolt (Grok) match from the stage.
// Opens from the Settings button or the S key; Esc or Close shuts it. Choices (first to, pace)
// are kept in localStorage. The server (/api/control) decides whether matches can start here:
// Linux, localhost, lan off. Once a match starts, stage.js follows it by itself.
const KEY = 'gitfighter.settings';
const FIRST_TO = ['3', '5', '11'];
const PACES = ['normal', 'fast'];

const dlg = document.getElementById('settings');
const openBtn = document.getElementById('open-settings');
const form = document.getElementById('choices');
const startBtn = document.getElementById('start');
const stopBtn = document.getElementById('stop');
const msg = document.getElementById('msg');
const why = document.getElementById('why');

let state = null;      // the last /api/control answer
let busy = false;
let lost = false;
let error = '';         // the last error: kept until the next action or until the menu closes
let notice = '';        // the last success message, until the next status refresh
let opened = 0;         // counts menu openings: a reply to an earlier opening says nothing

// ---- Remembered choices ------------------------------------------------------------------
function loadChoices() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
  const f = FIRST_TO.includes(String(saved.firstTo)) ? String(saved.firstTo) : '5';
  const p = PACES.includes(saved.pace) ? saved.pace : 'normal';
  form.querySelector(`input[name=firstTo][value="${f}"]`).checked = true;
  form.querySelector(`input[name=pace][value="${p}"]`).checked = true;
}
function choices() {
  return { firstTo: Number(form.elements.firstTo.value), pace: form.elements.pace.value };
}
function saveChoices() {
  try { localStorage.setItem(KEY, JSON.stringify(choices())); } catch { /* private mode: not remembered */ }
}

// ---- Talking to the server ---------------------------------------------------------------
const LOST = 'Lost the stage server. Start it again, then reload this page.';

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    lost = true;
    return { ok: false, message: LOST };
  }
  lost = false;
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!data) return { ok: false, message: `The server answered ${res.status} without details.` };
  return data;
}

async function refresh() {
  const r = await call('GET', '/api/control');
  if (r.message === LOST) { render(); return; }
  state = r;
  if (error === LOST) error = '';   // the server is back: that one message no longer holds
  notice = '';         // successes give way to the live status; errors stay (see clearMessages)
  render();
}

// ---- Drawing the menu --------------------------------------------------------------------
function say(text, kind = '') {
  if (msg.textContent !== text) msg.textContent = text;
  msg.className = `msg ${kind}`;
}
// A new action (Start, Stop, closing the menu) clears what the last one said.
function clearMessages() { error = ''; notice = ''; }

function render() {
  const running = !!(state && state.running);
  openBtn.classList.toggle('running', running);
  openBtn.setAttribute('aria-label', running ? 'Settings: a match is running' : 'Settings');
  if (lost) {
    why.hidden = true; form.hidden = false;
    startBtn.hidden = false; stopBtn.hidden = true;
    say(error || LOST, 'bad');
    return;
  }
  if (!state) return;
  if (!state.available) {
    why.textContent = state.reason || 'Matches cannot be started from this stage.';
    why.hidden = false; form.hidden = true;
    return;
  }
  why.hidden = true; form.hidden = false;
  startBtn.hidden = running; stopBtn.hidden = !running;
  startBtn.disabled = busy; stopBtn.disabled = busy;
  for (const i of form.querySelectorAll('input')) i.disabled = running || busy;
  if (busy) return;
  if (error) say(error, 'bad');
  else if (notice) say(notice, 'good');
  else if (running) say(`Match on: ${state.game}, first to ${state.firstTo}, ${state.pace} pace. Close this to watch.`, 'good');
  else say(state.lastResult ? `Last match: ${state.lastResult}` : '');
}

// ---- Actions -----------------------------------------------------------------------------
async function start(ev) {
  ev.preventDefault();
  if (busy) return;
  saveChoices();
  clearMessages();
  busy = true; say('Starting the match ...'); render();
  const asked = opened;
  const r = await call('POST', '/api/control/start', choices());
  busy = false;
  if (r.state) state = r.state;
  if (asked === opened && dlg.open) { if (r.ok) notice = r.message; else error = r.message || 'The match did not start.'; }
  render();
  if (r.ok) setTimeout(() => { if (dlg.open && state && state.running && !error) dlg.close(); }, 900);   // straight to the match
}

async function stop() {
  if (busy) return;
  clearMessages();
  busy = true; say('Stopping the match ...'); render();
  const asked = opened;
  const r = await call('POST', '/api/control/stop');
  busy = false;
  if (r.state) state = r.state;
  if (asked === opened && dlg.open) { if (r.ok) notice = r.message; else error = r.message || 'Could not stop the match.'; }
  render();
  if (r.ok) startBtn.focus();
}

function open() {
  if (dlg.open) return;
  opened++;
  dlg.showModal();
  refresh();
  const first = !form.hidden && !startBtn.hidden ? form.querySelector('input:checked') : document.getElementById('close-settings');
  first && first.focus();
}

// ---- Wiring ------------------------------------------------------------------------------
loadChoices();
form.addEventListener('submit', start);
form.addEventListener('change', saveChoices);
stopBtn.addEventListener('click', stop);
openBtn.addEventListener('click', open);
document.getElementById('close-settings').addEventListener('click', () => dlg.close());
dlg.addEventListener('close', () => { clearMessages(); openBtn.focus(); });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });   // a tap on the backdrop
window.addEventListener('keydown', (k) => {
  if (k.ctrlKey || k.metaKey || k.altKey || dlg.open) return;
  if (k.key === 's' || k.key === 'S') { k.preventDefault(); open(); }
});
refresh();
setInterval(refresh, 2500);
