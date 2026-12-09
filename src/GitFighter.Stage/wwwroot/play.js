// A player's page for browser play (PlayRoom on the server). The seat key comes from the link's
// #k=..., is sent only over /play-hub, and never goes into a URL the server sees. The score and
// each hit's time come from the stage feed (/hub), the same events the stage draws.
import { HubConnection } from './signalr-lite.js';
import { createRig, stageColor } from './fighter-rig.js';

const $ = (id) => document.getElementById(id);
const hitBtn = $('hit'), readyBtn = $('ready'), msg = $('msg'), flash = $('flash'), bar = $('bar'), hint = $('hint');
const key = new URLSearchParams(location.hash.slice(1)).get('k') || '';
// A new link pasted into this tab only changes the #: start again with its key.
window.addEventListener('hashchange', () => location.reload());
const still = matchMedia('(prefers-reduced-motion: reduce)');

let seat = null, other = null;       // { side, id, name, joined, ready }
let lobby = null;                    // the last LobbyView
let players = new Map();
let closed = '';                     // why the seat is gone, once it is
let ball = null;                     // { point, hit, windowMs, at }
const fresh = () => ({ id: null, left: null, right: null, scores: { left: 0, right: 0 }, final: null, target: 0, mode: 'rally', hp: null, maxHp: 100 });
let game = fresh();
const rigs = {};
// A duel (from the match, or before it starts, from the lobby): the button blocks strikes.
const isDuel = () => (game.id ? game.mode : lobby && lobby.mode) === 'duel';

// ---- Drawing -----------------------------------------------------------------------------------
function surface(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}
function rigFor(slot, id) {
  if (!id) return null;
  if (!rigs[slot] || rigs[slot].id !== id) rigs[slot] = { id, rig: createRig(players.get(id) || { id }) };
  return rigs[slot].rig;
}
let last = 0;
function frame(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  for (const [slot, who, facing] of [['me', seat, 1], ['them', other, -1]]) {
    const rig = rigFor(slot, who && who.id);
    const { c, w, h } = surface($(`${slot}-rig`));
    if (!rig || h < 40) continue;
    if (!still.matches) rig.advance(dt);
    if ((rig.state === 'win' || rig.state === 'lose') && rig.t > 2.5 && !game.final) { rig.state = 'idle'; rig.t = 0; }
    const scale = Math.min(h / 215, w / 190);
    rig.draw(c, { x: w / 2, y: h - 6 * scale, scale, facing });
  }
  // The window bar: how much of the window is left for the ball coming to you.
  if (ball) {
    const left = 1 - (performance.now() - ball.at) / ball.windowMs;
    bar.style.width = `${Math.max(0, left) * 100}%`;
    if (left <= 0) { ball = null; showHit(); }
  } else bar.style.width = '0';
  requestAnimationFrame(frame);
}
function fire(slot, name) { const r = rigs[slot]; if (r && !still.matches) r.rig.fire(name); }

let flashTimer = 0;
function pop(text, color = '#ffe14d', ms = 650) {
  flash.textContent = text; flash.style.color = color; flash.classList.add('on');
  clearTimeout(flashTimer); flashTimer = setTimeout(() => flash.classList.remove('on'), ms);
}
function say(text, bad = false) {
  if (msg.textContent !== text) msg.textContent = text;
  msg.className = bad ? 'bad' : '';
}

// ---- What the page shows -----------------------------------------------------------------------
function mySide() { return seat && game.left === seat.id ? 'left' : seat && game.right === seat.id ? 'right' : seat && seat.side; }
function render() {
  if (closed) { say(closed, true); hitBtn.disabled = true; readyBtn.hidden = true; return; }
  if (!seat) return;
  document.documentElement.style.setProperty('--me', stageColor((players.get(seat.id) || {}).color, '#4d8dff'));
  document.documentElement.style.setProperty('--them', stageColor((players.get(other.id) || {}).color, '#ff5a5a'));
  $('me-name').textContent = seat.name; $('them-name').textContent = other.name;
  if (game.left !== seat.id && game.right !== seat.id) game = fresh();
  const s = mySide(), o = s === 'left' ? 'right' : 'left';
  const dash = document.createElement('span'); dash.textContent = '-';
  $('score').replaceChildren(String(Number(game.scores[s]) || 0), dash, String(Number(game.scores[o]) || 0));
  $('score').setAttribute('aria-label', `You ${game.scores[s] ?? 0}, ${other.name} ${game.scores[o] ?? 0}${isDuel() ? ' rounds' : ''}`);
  for (const [el, side] of [[$('me-hp'), s], [$('them-hp'), o]]) {
    el.hidden = !(isDuel() && game.hp);
    if (el.hidden) continue;
    const f = Math.max(0, Math.min(1, (game.hp[side] || 0) / game.maxHp));
    el.firstChild.style.width = `${f * 100}%`;
    el.classList.toggle('low', f <= 0.25);
  }
  hitBtn.firstChild.textContent = isDuel() ? 'BLOCK!' : 'HIT!';
  const me = lobby && lobby.seats.find((x) => x.side === seat.side), them = lobby && lobby.seats.find((x) => x.side !== seat.side);
  const playing = !!(lobby && lobby.playing);
  $('me-state').textContent = playing ? '' : me && me.ready ? 'ready' : 'not ready';
  $('them-state').textContent = playing ? '' : them && them.agent ? 'agent, ready' : !them || !them.joined ? 'not here yet' : them.ready ? 'ready' : 'not ready';
  const vsAgent = !!(them && them.agent);
  readyBtn.hidden = playing;
  readyBtn.setAttribute('aria-pressed', String(!!(me && me.ready)));
  readyBtn.textContent = me && me.ready ? 'READY! (TAP TO WAIT)' : "I'M READY";
  hitBtn.disabled = !playing;
  showHit();
  if (playing) say(game.final ? finalText() : isDuel()
    ? `${game.target || '?'} round${game.target === 1 ? '' : 's'} to win. Block each strike in time; block fast to counter.`
    : `First to ${game.target || '?'}. Hit it back when it comes to you.`);
  else if (game.final && game.id) say(`${finalText()} Rematch? ${vsAgent ? 'Press' : 'Both press'} READY.`);
  else if (!them || !them.joined) say(`Waiting for ${other.name} to open their link.`);
  else if (me && me.ready && !them.ready) say(`Waiting for ${other.name} to press READY.`);
  else if (!(me && me.ready)) say(vsAgent ? `Press READY when you are set. ${other.name} plays at human speed.` : 'Press READY when you are set. The match starts when you both are.');
  else say('Starting ...');
}
function showHit() {
  const on = !!ball && !hitBtn.disabled;
  hitBtn.classList.toggle('live', on);
  hint.textContent = on ? 'NOW!' : hitBtn.disabled ? 'Waiting for the match' : isDuel() ? 'Wait for the strike' : 'Wait for the ball';
}
function finalText() {
  const f = game.final;
  if (!f) return '';
  if (f.stopped || !f.winner) return `Match stopped: ${f.reason || 'no winner'}.`;
  return f.winner === seat.id ? `You win ${game.scores[mySide()]}-${game.scores[mySide() === 'left' ? 'right' : 'left']}!` : `${other.name} wins this one.`;
}

// ---- Pressing HIT ------------------------------------------------------------------------------
let pressing = false;
async function press() {
  if (hitBtn.disabled || pressing || closed) return;
  pressing = true;
  hitBtn.classList.add('down'); setTimeout(() => hitBtn.classList.remove('down'), 90);
  try {
    const r = await play.invoke('Hit', key);
    if (!r.ok) { closed = r.message; render(); return; }
    if (r.result === 'hit') { ball = null; fire('me', 'swing'); showHit(); }
    else if (r.result === 'early') pop('TOO EARLY!', '#ff6b6b');
    else if (r.result === 'late') { ball = null; pop('TOO LATE!', '#ff6b6b'); showHit(); }
    else if (r.result === 'locked') pop('WAIT...', '#ff6b6b', 300);
  } catch { say('Lost the connection. Reconnecting ...', true); }
  finally { pressing = false; }
}
hitBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
hitBtn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') e.preventDefault(); });   // the window handler presses
window.addEventListener('keydown', (k) => {
  if (k.repeat || k.ctrlKey || k.metaKey || k.altKey) return;
  if (k.key === ' ' || k.key === 'Enter') {
    if (document.activeElement === readyBtn && !readyBtn.hidden) return;   // Enter on READY is READY
    k.preventDefault(); press();
  }
});
readyBtn.addEventListener('click', async () => {
  const me = lobby && lobby.seats.find((x) => x.side === seat.side);
  try {
    const r = await play.invoke('Ready', key, !(me && me.ready));
    if (!r.ok) { closed = r.message; } else lobby = r.lobby;
  } catch { say('Lost the connection. Reconnecting ...', true); return; }
  render();
});

// ---- The seat (/play-hub) ----------------------------------------------------------------------
const play = new HubConnection('/play-hub');
play.on('lobby', (v) => {
  const was = lobby && lobby.playing;
  lobby = v;
  if (v.playing && !was) {   // a new match (or a rematch): forget the last one's result
    ball = null;
    if (game.final) game = fresh();
    pop('FIGHT!', '#ffe14d', 900);
  }
  render();
});
// leftMs: what is left of the window when it gets here (the referee's clock started a little earlier).
play.on('incoming', (b) => { ball = { ...b, windowMs: Math.max(1, b.leftMs ?? b.windowMs), at: performance.now() }; fire('them', 'swing'); showHit(); });
play.on('closed', (why) => { closed = `${why} This link no longer works.`; render(); });
play.onStatus(async (s) => {
  if (s !== 'live') { if (seat && !closed) say(s === 'reconnecting' ? 'Lost the connection. Reconnecting ...' : 'Connecting ...', s === 'reconnecting'); return; }
  if (!key) { closed = 'This page needs the join link from the stage (it ends in #k=...).'; render(); return; }
  try {
    const r = await play.invoke('Join', key);
    if (!r.ok) { closed = r.message; render(); return; }
    seat = r.seat; other = r.other; lobby = r.lobby;
    document.title = `Git Fighter | ${seat.name}`;
    render();
  } catch { /* the next reconnect joins again */ }
});

// ---- The match (/hub): score, hit times and the result -----------------------------------------
function apply(e) {
  if (e.type === 'game_on') {
    game = { ...fresh(), id: e.game, left: e.left, right: e.right, target: e.target, mode: e.mode || 'rally' };
    if (e.mode === 'duel') { game.maxHp = e.hp || 100; game.hp = { left: game.maxHp, right: game.maxHp }; }
    return;
  }
  if (!seat || !game.id || (game.left !== seat.id && game.right !== seat.id)) return;   // someone else's game
  const mine = (id) => id === seat.id;
  if (e.scores) game.scores = e.scores;
  if (e.hp) game.hp = e.hp;
  if (e.type === 'round' && live) pop(`ROUND ${e.round}`, '#ffe14d', 900);
  if (e.type === 'strike' && live) {
    const ms = e.ms == null ? '' : ` ${e.ms} ms`;
    if (mine(e.player)) {   // a strike at me
      if (e.result === 'hit') { pop(`HIT! -${e.damage}`, '#ff6b6b', 800); fire('me', 'miss'); }
      else if (e.result === 'counter') { pop(`COUNTER!${ms}`, '#ffe14d', 700); fire('me', 'swing'); }
      else pop(`BLOCK${ms}`, '#7df0ff', 500);
    } else if (e.result === 'hit') { pop(`LANDED -${e.damage}`, '#7dff8a', 800); fire('them', 'miss'); }
    else if (e.result === 'counter') { pop(`COUNTERED -${e.damage}`, '#ff6b6b', 700); fire('them', 'swing'); }
  }
  if (e.type === 'ko' && live) { pop('K.O.!', mine(e.winner) ? '#7dff8a' : '#ff6b6b', 1400); fire(mine(e.winner) ? 'them' : 'me', 'lose'); }
  if (e.type === 'hit' && mine(e.player) && live) pop(`${e.ms} ms`, '#7dff8a', 500);
  if (e.type === 'point' && live) {
    if (e.miss && mine(e.miss.player)) { pop(e.miss.ms == null ? 'MISSED!' : 'TOO SLOW!', '#ff6b6b', 900); fire('me', 'miss'); }
    else if (mine(e.winner)) { pop('POINT!', '#7dff8a', 800); fire('them', 'miss'); }
  }
  if (e.type === 'final') {
    game.final = e;
    if (live && e.winner) { fire('me', mine(e.winner) ? 'win' : 'lose'); fire('them', mine(e.winner) ? 'lose' : 'win'); }
  }
}
let live = false;   // false while a replay is applied: no pop-ups for old points
const feed = new HubConnection('/hub');
feed.on('replay', (snap) => {
  live = false;
  game = fresh();
  for (const e of snap.events) apply(e.data);
  live = true;
  render();
});
feed.on('event', (m) => { apply(m.data); render(); });

async function main() {
  try { for (const p of await (await fetch('/api/players')).json()) players.set(p.id, p); } catch { /* names come from the seat */ }
  play.start();
  feed.start();
  requestAnimationFrame(frame);
}
main();
