// Settings menu: an arcade fighter select. Pick two fighters, then start or stop their match.
// Opens by itself when the page loads and no match is on (and gets out of the way if one starts
// elsewhere), and from the Settings button or the S key; Esc or Close shuts it. Choices (fighters,
// first to, pace, who plays) are kept in localStorage. The server (/api/control) decides whether
// matches can start here: Linux, localhost, lan off. Once a match starts, stage.js follows it.
// Michael v Ashley can be played from browsers: FIGHT! then opens a lobby with each person's join
// link (GET /api/control/seats), and the match starts when both press READY on their own page.
// The leaderboard (trophy button, or L) shows wins and losses from the finished matches.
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
const PEOPLE = ['michael', 'ashley'];   // the fighters who can play from a browser (an agent can face them)
const QUIET_MS = 15000;   // a match elsewhere counts as on while its last event is newer than this

const $ = (id) => document.getElementById(id);
const dlg = $('settings'), openBtn = $('open-settings'), form = $('choices'), roster = $('roster');
const startBtn = $('start'), stopBtn = $('stop'), msg = $('msg'), why = $('why'), title = $('settings-title');
const lobbyEl = $('lobby'), seatsEl = $('seats'), lobbyNote = $('lobby-note'), boardEl = $('board'), boardBtn = $('open-board');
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
let boardOn = false;    // the leaderboard is showing instead of the fighter select
let standings = [];     // the last /api/leaderboard answer
let links = null;       // the lobby's join links: { lobby, playPort, seats }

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
    const rec = document.createElement('span');
    rec.className = 'rec'; rec.setAttribute('aria-hidden', 'true');
    b.append(document.createElement('canvas'), rec);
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
    const st = standings.find((x) => x.id === id), rec = st && st.played ? `${st.wins}-${st.losses}` : '';
    b.querySelector('.rec').textContent = rec;
    b.setAttribute('aria-label', label(id) + (side ? `, ${SIDES[side]}` : '') + (rec ? `, record ${st.wins} won ${st.losses} lost` : ''));
    b.title = label(id) + (rec ? `: ${st.wins} won, ${st.losses} lost` : '');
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
  form.querySelector(`input[name=mode][value="${saved.mode === 'duel' ? 'duel' : 'rally'}"]`).checked = true;
  form.querySelector(`input[name=rounds][value="${['1', '2', '3'].includes(String(saved.rounds)) ? saved.rounds : 2}"]`).checked = true;
  const known = (id) => Object.hasOwn(FIGHTERS, id);
  if (known(saved.left) && known(saved.right) && saved.left !== saved.right) picks = { left: saved.left, right: saved.right };
  form.querySelector(`input[name=browser][value="${saved.browser ? 'yes' : 'no'}"]`).checked = true;
}
const people = () => PEOPLE.includes(picks.left) || PEOPLE.includes(picks.right);
const duel = () => form.elements.mode.value === 'duel';
function choices() {
  return { firstTo: Number(duel() ? form.elements.rounds.value : form.elements.firstTo.value), pace: form.elements.pace.value, ...picks,
    browser: people() && form.elements.browser.value === 'yes', mode: duel() ? 'duel' : 'rally' };
}
// How a match's length reads: "first to 5" or "2 rounds to win".
const matchLength = (s) => (s.mode === 'duel' ? `${s.firstTo} round${s.firstTo === 1 ? '' : 's'} to win` : `First to ${s.firstTo}`);
function saveChoices() {
  const c = { ...choices(), firstTo: Number(form.elements.firstTo.value), browser: form.elements.browser.value === 'yes', rounds: Number(form.elements.rounds.value) };   // remembered even while a pick makes it moot
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode: not remembered */ }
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

let refreshing = false;
async function refresh() {
  if (refreshing) return;   // never apply an older answer after a newer one
  refreshing = true;
  try { await refreshNow(); } finally { refreshing = false; }
}
let actions = 0;   // Start and Stop bump this: a poll sent before one must not undo its answer
async function refreshNow() {
  const asked = actions;
  const r = await call('GET', '/api/control');
  if (asked !== actions) return;
  if (r.message === LOST) { render(); return; }
  const wasWaiting = !!(state && state.waiting);
  state = r;
  if (error === LOST) error = '';   // the server is back: that one message no longer holds
  if (state.waiting) await loadLinks(); else links = null;
  render();
  if (wasWaiting && state.running && dlg.open && !boardOn) { dlg.close(); return; }   // both pressed READY: watch it
  if (auto && dlg.open && !busy && await matchOn() && auto && !busy) dlg.close();   // never cover a match
}

// The join links carry keys, so the server gives them only to this page on this computer.
async function loadLinks() {
  if (links && state.lobby && links.lobby === state.lobby.id) return;
  const r = await call('GET', '/api/control/seats');
  links = r.ok ? { lobby: state.lobby && state.lobby.id, playPort: r.playPort, seats: r.seats } : null;
}

async function loadBoard() {
  try {
    const res = await fetch('/api/leaderboard', { cache: 'no-store' });
    if (res.ok) standings = await res.json();
  } catch { /* keep the last one */ }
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
  const hiddenBefore = form.hidden;
  renderNow();
  // Tiles drawn while the form was hidden (lobby, leaderboard) have no size: draw them again.
  if (hiddenBefore && !form.hidden && dlg.open) requestAnimationFrame(drawTiles);
}
function renderNow() {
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
  boardBtn.setAttribute('aria-pressed', String(boardOn));
  boardEl.hidden = !boardOn;
  if (boardOn) {
    title.textContent = 'LEADERBOARD';
    why.hidden = true; form.hidden = true; lobbyEl.hidden = true;
    drawBoard();
    say('');
    return;
  }
  const waiting = !!state.waiting && !running;
  title.textContent = !state.available ? 'SETTINGS' : running ? 'MATCH ON!' : waiting ? 'GET READY!' : 'SELECT YOUR FIGHTER';
  if (!state.available) {
    why.textContent = state.reason || 'Matches cannot be started from this stage.';
    why.hidden = false; form.hidden = true; lobbyEl.hidden = true;
    return;
  }
  why.hidden = true;
  form.hidden = waiting; lobbyEl.hidden = !waiting;
  if (waiting) { drawLobby(); if (!busy) say(error || notice || '', error ? 'bad' : ''); return; }
  const both = people();
  const who = $('who-plays');
  who.title = both ? '' : 'Browser play is for people: pick Michael or Ashley';
  $('first-to').hidden = duel(); $('rounds').hidden = !duel();
  if (!both) form.querySelector('input[name=browser][value=no]').checked = true;
  startBtn.hidden = running; stopBtn.hidden = !running;
  startBtn.disabled = busy; stopBtn.disabled = busy;
  for (const i of form.querySelectorAll('input')) i.disabled = running || busy;
  who.querySelector('input[value=yes]').disabled = !both || running || busy;
  if (busy) return;
  if (error) say(error, 'bad');
  else if (running) say(`${matchLength(state)}, ${state.pace} pace. Close this to watch.`);
  else if (notice) say(notice);
  else if (/exit code|failed/.test(state.lastResult || '')) say(`Last match: ${state.lastResult}`, 'bad');
  else if (form.elements.browser.value === 'yes' && both) say(PEOPLE.includes(picks.left) && PEOPLE.includes(picks.right)
    ? 'FIGHT! makes a join link for each of you.' : 'FIGHT! makes your join link. The agent plays at human speed.');
  else say(`Choose ${SIDES[active]}`);
}

function drawBoard() {
  const rows = $('board-rows');
  rows.replaceChildren();
  standings.forEach((s, i) => {
    const tr = document.createElement('tr');
    if (i === 0 && s.wins > 0) tr.className = 'top';
    const cells = [String(i + 1), FIGHTERS[s.id] ? label(s.id) : s.id, String(s.wins), String(s.losses), (s.pointsFor - s.pointsAgainst > 0 ? '+' : '') + (s.pointsFor - s.pointsAgainst)];
    cells.forEach((text, n) => {
      const td = document.createElement('td');
      td.textContent = text;
      if (n === 1) { td.className = 'f'; td.style.setProperty('--c', `var(--${s.id})`); }
      tr.append(td);
    });
    rows.append(tr);
  });
  $('board-note').textContent = standings.some((s) => s.played)
    ? 'Finished matches in this stage\'s outbox. Stopped matches don\'t count.'
    : 'No finished matches yet. Play one and it shows up here.';
}

let lobbyDrawn = '';
function drawLobby() {
  const seats = (state.lobby && state.lobby.seats) || [];
  // Rebuilt only when something changed, so a selection or a click on a link is not lost.
  const sig = JSON.stringify([seats, links, state.firstTo, state.pace, state.mode]);
  if (sig === lobbyDrawn) return;
  lobbyDrawn = sig;
  const keep = seatsEl.querySelector(':focus') ? seatsEl.querySelector(':focus').dataset.k : null;
  seatsEl.replaceChildren();
  for (const s of seats) {
    const link = links && links.seats.find((x) => x.side === s.side);
    const li = document.createElement('li');
    li.style.setProperty('--c', `var(--${s.id})`);
    const who = document.createElement('span'); who.className = 'who'; who.textContent = `${SIDES[s.side]} ${s.name}`;
    const st = document.createElement('span');
    st.className = 'st' + (s.ready ? ' ready' : s.joined ? ' joined' : '');
    st.textContent = s.agent ? 'AGENT, READY' : s.ready ? 'READY' : s.joined ? 'joined' : 'not joined';
    li.append(who, st);
    if (link) {
      const shown = link.network || link.local;
      const code = document.createElement('code'); code.className = 'link'; code.textContent = shown;
      const acts = document.createElement('div'); acts.className = 'acts';
      const copy = document.createElement('button'); copy.type = 'button'; copy.dataset.k = `copy-${s.side}`;
      copy.textContent = `Copy ${s.name}'s link`;
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(shown); notice = `Copied ${s.name}'s link.`; }
        catch { notice = 'Could not copy: select the link and copy it.'; }
        error = ''; render();
      });
      const here = document.createElement('a'); here.href = link.local; here.target = '_blank'; here.rel = 'noopener noreferrer'; here.dataset.k = `open-${s.side}`;
      here.textContent = `Play as ${s.name} here`;
      acts.append(copy, here);
      li.append(code, acts);
    }
    seatsEl.append(li);
  }
  if (keep) { const el = seatsEl.querySelector(`[data-k="${keep}"]`); if (el) el.focus(); }
  const remote = links && links.seats.some((x) => x.network);
  const all = seats.length && seats.every((x) => x.ready);
  const humans = seats.filter((x) => !x.agent);
  const when = humans.length === 1 ? `The match starts when ${humans[0].name} presses READY on their page. ` : 'The match starts when both press READY on their page. ';
  lobbyNote.textContent = (all ? 'Everyone ready: starting ... ' : `${matchLength(state)}, ${state.pace} pace. ${when}`)
    + (remote ? 'Links work on this network only.' : 'These links work on this computer only. To play from another device, start the stage with --playPort 5122.');
}

function showBoard(on) {
  boardOn = on;
  clearMessages();
  render();
  if (on) loadBoard().then(() => { drawTiles(); render(); });
}

// ---- Actions -----------------------------------------------------------------------------
async function start(ev) {
  ev.preventDefault();
  if (busy) return;
  saveChoices();
  clearMessages();
  actions++;
  busy = true; say('Get ready ...'); render();
  const asked = opened;
  const r = await call('POST', '/api/control/start', choices());
  actions++;
  busy = false;
  if (r.state) state = r.state;
  if (asked === opened && dlg.open && !r.ok) error = r.message || 'The match did not start.';
  render();
  if (r.ok) setTimeout(() => { if (asked === opened && dlg.open && state && state.running && !error) dlg.close(); }, 500);   // straight to the match
}

async function stop() {
  if (busy) return;
  clearMessages();
  actions++;
  busy = true; say('Stopping the match ...'); render();
  const asked = opened;
  const r = await call('POST', '/api/control/stop');
  actions++;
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
  loadBoard().then(render);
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
form.addEventListener('change', () => { saveChoices(); render(); });
stopBtn.addEventListener('click', stop);
$('call-off').addEventListener('click', stop);
boardBtn.addEventListener('click', () => showBoard(!boardOn));
openBtn.addEventListener('click', () => open());
for (const side of Object.keys(SIDES)) corners[side].addEventListener('click', () => { active = side; clearMessages(); render(); });
$('close-settings').addEventListener('click', () => dlg.close());
dlg.addEventListener('close', () => { clearMessages(); boardOn = false; openBtn.focus(); });
window.addEventListener('resize', () => { if (dlg.open) drawTiles(); });
window.addEventListener('keydown', (k) => {
  if (k.ctrlKey || k.metaKey || k.altKey) return;
  const l = k.key === 'l' || k.key === 'L';
  if (dlg.open) {
    if (l && !(k.target instanceof HTMLInputElement)) { k.preventDefault(); showBoard(!boardOn); }
    return;
  }
  if (k.key === 's' || k.key === 'S') { k.preventDefault(); open(); }
  if (l) { k.preventDefault(); open(); showBoard(true); }
});
openFirst();
// Every 2.5 s, or every half second while a lobby waits for its players.
let ticks = 0;
setInterval(() => { ticks++; if ((state && state.waiting) || ticks % 5 === 0) refresh(); }, 500);
