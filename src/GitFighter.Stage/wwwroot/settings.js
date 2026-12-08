// Settings menu: an arcade fighter select. Pick two fighters, then start or stop their match.
// Opens by itself when the page loads and no match is on (and gets out of the way if one starts
// elsewhere), and from the Settings button or the S key; Esc or Close shuts it. Choices (fighters,
// first to, pace) are kept in localStorage. The server (/api/control) decides whether matches can
// start here: Linux, localhost, lan off. Once a match starts, stage.js follows it by itself.
import { createRig } from './fighter-rig.js';

const KEY = 'gitfighter.settings';
const FIRST_TO = ['3', '5', '11'];
const PACES = ['normal', 'fast'];
// The same ids as MatchChoices.Fighters on the server, in roster order.
const FIGHTERS = {
  michael: { name: 'Michael', agent: 'Human', color: 'Blue' },
  ashley: { name: 'Ashley', agent: 'Human', color: 'Red' },
  zip: { name: 'Zip', agent: 'Codex', color: 'Magenta' },
  bolt: { name: 'Bolt', agent: 'Grok', color: 'Yellow' },
  yoyo: { name: 'Yoyo', agent: 'Claude', color: 'Green' },
};
const SIDES = { left: '1P', right: '2P' };
const QUIET_MS = 15000;   // a match elsewhere counts as on while its last event is newer than this

const $ = (id) => document.getElementById(id);
const dlg = $('settings'), openBtn = $('open-settings'), form = $('choices'), roster = $('roster');
const startBtn = $('start'), stopBtn = $('stop'), msg = $('msg'), why = $('why'), title = $('settings-title');
const corners = { left: $('left'), right: $('right') };
const still = matchMedia('(prefers-reduced-motion: reduce)');

let state = null;      // the last /api/control answer
let busy = false;
let lost = false;
let error = '';         // the last error: kept until the next action or until the menu closes
let notice = '';        // the last pick or success message, until the next action
let opened = 0;         // counts menu openings: a reply to an earlier opening says nothing
let auto = false;       // the menu opened by itself, so a match starting elsewhere closes it
let picks = { left: 'michael', right: 'ashley' };
let active = 'left';    // the side the next pick is for

// ---- Fighters ----------------------------------------------------------------------------
const rigs = {};        // the two big fighters, by side: { id, rig }
const label = (id) => `${FIGHTERS[id].name} (${FIGHTERS[id].agent})`;
const makeRig = (id) => createRig({ id, ...FIGHTERS[id] });

// Sizes a canvas to its box and returns a cleared context, in CSS pixels.
function surface(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

function buildRoster() {
  for (const id of Object.keys(FIGHTERS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tile'; b.dataset.id = id;
    b.style.setProperty('--c', `var(--${id})`);
    b.append(document.createElement('canvas'));
    b.addEventListener('click', () => pick(id));
    roster.append(b);
  }
  // Arrow keys move along the roster; Enter or Space picks.
  roster.addEventListener('keydown', (k) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[k.key];
    const all = [...roster.children], i = all.indexOf(document.activeElement);
    if (step && i >= 0) { k.preventDefault(); all[(i + step + all.length) % all.length].focus(); }
  });
}
function drawTiles() {
  for (const b of roster.children) {
    const { c, w, h } = surface(b.firstChild);
    const rig = makeRig(b.dataset.id);
    rig.clock = 1;
    rig.draw(c, { x: w * 0.48, y: h * 1.36, scale: h / 125, shadow: false });
  }
}

let last = 0;
let looping = false;
function animate(now) {
  if (!dlg.open) { last = 0; looping = false; return; }
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  for (const side of Object.keys(SIDES)) {
    const r = rigs[side];
    if (!r || form.hidden) continue;
    if (!still.matches) r.rig.advance(dt);
    if (r.rig.state === 'win' && r.rig.t > 1.1) { r.rig.state = 'idle'; r.rig.t = 0; }   // cheer once when picked
    const { c, w, h } = surface(corners[side].firstChild);
    const scale = Math.min(h / 205, w / 198), away = side === 'left' ? -8 : 8;
    r.rig.draw(c, { x: w / 2 + away * scale, y: h - 10 * scale, scale, facing: side === 'left' ? 1 : -1 });
  }
  requestAnimationFrame(animate);
}

// Shows who is on each side: this page's picks, or the fighters of a running match.
function showFighters() {
  const locked = busy || !!(state && state.running);
  const who = state && state.running && FIGHTERS[state.left] && FIGHTERS[state.right] ? state : picks;
  for (const [side, tag] of Object.entries(SIDES)) {
    const id = who[side], el = corners[side], on = !locked && side === active;
    if (!rigs[side] || rigs[side].id !== id) rigs[side] = { id, rig: makeRig(id) };
    el.style.setProperty('--c', `var(--${id})`);
    el.querySelector('b').textContent = FIGHTERS[id].name;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
    el.setAttribute('aria-label', `${tag}: ${label(id)}. Choose for this side`);
    el.disabled = locked;
  }
  for (const b of roster.children) {
    const id = b.dataset.id, side = id === who.left ? 'left' : id === who.right ? 'right' : null;
    b.classList.toggle('p1', side === 'left'); b.classList.toggle('p2', side === 'right');
    b.setAttribute('aria-label', label(id) + (side ? `, ${SIDES[side]}` : ''));
    b.title = label(id);
    b.disabled = locked;
  }
}

// A fighter cannot play itself: picking the one on the other side swaps the two.
function pick(id) {
  if (busy || (state && state.running)) return;
  const side = active, other = side === 'left' ? 'right' : 'left';
  const swap = picks[other] === id;
  if (swap) picks[other] = picks[side];
  picks[side] = id;
  active = other;
  clearMessages();
  notice = `${SIDES[side]}: ${label(id)}.${swap ? ` Swapped: ${SIDES[other]} is now ${label(picks[other])}.` : ''}`;
  saveChoices();
  render();
  if (!still.matches) rigs[side].rig.fire('win');
}

// ---- Remembered choices ------------------------------------------------------------------
function loadChoices() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
  const f = FIRST_TO.includes(String(saved.firstTo)) ? String(saved.firstTo) : '5';
  const p = PACES.includes(saved.pace) ? saved.pace : 'normal';
  form.querySelector(`input[name=firstTo][value="${f}"]`).checked = true;
  form.querySelector(`input[name=pace][value="${p}"]`).checked = true;
  const known = (id) => Object.hasOwn(FIGHTERS, id);
  if (known(saved.left) && known(saved.right) && saved.left !== saved.right) picks = { left: saved.left, right: saved.right };
}
function choices() {
  return { firstTo: Number(form.elements.firstTo.value), pace: form.elements.pace.value, ...picks };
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
  render();
  if (auto && dlg.open && !busy && await matchOn() && auto && !busy) dlg.close();   // never cover a match
}

// Is any match on: this server's, or one started elsewhere that the stage is following?
async function matchOn() {
  if (state && state.running) return true;
  const m = await call('GET', '/api/match');
  const e = m.events && m.events.length ? m.events[m.events.length - 1].data : null;
  return !!e && e.type !== 'final' && Date.now() - Date.parse(e.t) < QUIET_MS;
}

// ---- Drawing the menu --------------------------------------------------------------------
function say(text, kind = '') {
  if (msg.textContent !== text) msg.textContent = text;
  msg.className = `msg ${kind}`;
}
// A new action (a pick, Start, Stop, closing the menu) clears what the last one said.
function clearMessages() { error = ''; notice = ''; }

function render() {
  const running = !!(state && state.running);
  openBtn.classList.toggle('running', running);
  openBtn.setAttribute('aria-label', running ? 'Settings: a match is running' : 'Settings');
  showFighters();
  if (lost) {
    why.hidden = true; form.hidden = false;
    startBtn.hidden = false; stopBtn.hidden = true;
    say(error || LOST, 'bad');
    return;
  }
  if (!state) return;
  title.textContent = !state.available ? 'SETTINGS' : running ? 'MATCH ON!' : 'SELECT YOUR FIGHTER';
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
  else if (running) say(`First to ${state.firstTo}, ${state.pace} pace. Close this to watch.`);
  else if (notice) say(notice);
  else if (/exit code|failed/.test(state.lastResult || '')) say(`Last match: ${state.lastResult}`, 'bad');
  else say(`Choose ${SIDES[active]}`);
}

// ---- Actions -----------------------------------------------------------------------------
async function start(ev) {
  ev.preventDefault();
  if (busy) return;
  saveChoices();
  clearMessages();
  busy = true; say('Get ready ...'); render();
  const asked = opened;
  const r = await call('POST', '/api/control/start', choices());
  busy = false;
  if (r.state) state = r.state;
  if (asked === opened && dlg.open && !r.ok) error = r.message || 'The match did not start.';
  render();
  if (r.ok) setTimeout(() => { if (asked === opened && dlg.open && state && state.running && !error) dlg.close(); }, 500);   // straight to the match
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

function open(byItself = false) {
  if (dlg.open) return;
  opened++;
  auto = byItself;
  active = 'left';
  dlg.showModal();
  render();
  drawTiles();
  if (!looping) { looping = true; requestAnimationFrame(animate); }
  refresh();
  const first = !form.hidden && !startBtn.hidden ? roster.querySelector('.p1') : $('close-settings');
  first && first.focus();
}

async function openFirst() {
  await refresh();
  if (state && state.available && !opened && !await matchOn() && !opened) open(true);
}

// ---- Wiring ------------------------------------------------------------------------------
buildRoster();
loadChoices();
form.addEventListener('submit', start);
form.addEventListener('change', saveChoices);
stopBtn.addEventListener('click', stop);
openBtn.addEventListener('click', () => open());
for (const side of Object.keys(SIDES)) corners[side].addEventListener('click', () => { active = side; clearMessages(); render(); });
$('close-settings').addEventListener('click', () => dlg.close());
dlg.addEventListener('close', () => { clearMessages(); openBtn.focus(); });
window.addEventListener('resize', () => { if (dlg.open) drawTiles(); });
window.addEventListener('keydown', (k) => {
  if (k.ctrlKey || k.metaKey || k.altKey || dlg.open) return;
  if (k.key === 's' || k.key === 'S') { k.preventDefault(); open(); }
});
openFirst();
setInterval(refresh, 2500);
