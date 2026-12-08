// Git Fighter stage. Receives the referee's events from the bridge (SignalR "replay" with the
// match so far, then "event" per new line; contract in docs/EVENTS.md) and plays them back at
// broadcast speed: each event becomes a few timed actions (serve, ball flight, swing, miss,
// score). Rallies are slowed so every hit time can be read; a backlog plays faster.
// Fighters are drawn only through the rig interface in fighter-rig.js.
import { HubConnection } from './signalr-lite.js';
import { createRig, stageColor } from './fighter-rig.js';

const W = 1280, H = 720;
const TABLE = { x0: 250, x1: 1030, y: 478 };
const PADDLE = { left: { x: 238, y: 448 }, right: { x: 1042, y: 448 } };
const FEET = { left: { x: 160, y: 600 }, right: { x: 1120, y: 600 } };
const GATE_X = { left: 330, right: 950 };
const GATE_Y = 404;   // where a rally ball's arc crosses GATE_X
const CENTER = { x: 640, y: 170 };

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const players = new Map();
let conn = 'connecting';

// ---- Match data: events by seq, per epoch (the bridge bumps epoch when it moves to another game)
const match = { epoch: -1, game: null, events: new Map(), maxSeq: 0, next: 1 };
let view = newView();
let queue = [];        // actions waiting to play
let current = null;    // the action playing now
let quiet = false;     // skipping ahead (endNow): state changes apply, fighters do not animate
let manual = false;    // a manual replay (R) is playing: a reconnect must not cut it short

// Every fighter trigger goes through here, so skipped play never animates.
function fire(s, name) { const rig = view.rigs[s]; if (rig && !quiet) rig.fire(name); }

function newView() {
  return {
    mode: null, target: 0, ids: { left: null, right: null }, rigs: { left: null, right: null },
    scores: { left: 0, right: 0 }, point: 0, w0: 300, strip: [], status: 'Waiting for a game ...',
    balls: [], gate: null, hits: [], recent: [], labels: [], banner: null, title: null,
    thinking: { left: false, right: false }, holder: null,
  };
}

function resetMatch(epoch, game) {
  match.epoch = epoch; match.game = game; match.events = new Map(); match.maxSeq = 0; match.next = 1;
  view = newView(); queue = []; current = null; manual = false;
}

function addEvent(seq, data) {
  if (!match.events.has(seq)) match.events.set(seq, data);
  if (seq > match.maxSeq) match.maxSeq = seq;
}

// On connect, and whenever the bridge switches game: the whole match so far. Everything before
// the last serve is applied at once; the last point (and the final, if any) is played out.
function onReplay(snap) {
  if (snap.epoch === match.epoch && manual) {   // a reconnect while R plays: keep playing
    for (const e of snap.events) addEvent(e.seq, e.data);
    return;
  }
  if (snap.epoch !== match.epoch) resetMatch(snap.epoch, snap.game);
  for (const e of snap.events) addEvent(e.seq, e.data);
  let lastServe = 0;
  for (const [seq, d] of match.events) if (d.type === 'serve' && seq > lastServe) lastServe = seq;
  fastForward(lastServe - 1);
  if (isStopped(match.events.get(match.maxSeq))) endNow();
}

function onEvent(msg) {
  if (msg.epoch < match.epoch) return;
  if (msg.epoch > match.epoch) resetMatch(msg.epoch, msg.game);
  addEvent(msg.seq, msg.data);
  if (isStopped(msg.data)) endNow();
}

// A stopped game (Stop in the settings menu, a player leaving) shows GAME STOPPED at once
// instead of playing out the rally still queued. A normal final plays at its usual pace.
const isStopped = (d) => d && d.type === 'final' && d.stopped === true;
function endNow() {
  quiet = true;
  try {
    if (current) { current.update && current.update(1); current.end && current.end(); current = null; }
    for (const a of queue) { a.start && a.start(); a.update && a.update(1); a.end && a.end(); }
    queue = [];
    fastForward(match.maxSeq);
  } finally { quiet = false; }
}

// Apply events up to seq instantly (no animation).
function fastForward(seq) {
  if (seq < match.next) return;
  queue = []; current = null;
  while (match.next <= seq && match.events.has(match.next)) {
    for (const a of plan(match.events.get(match.next))) { a.start && a.start(); a.update && a.update(1); a.end && a.end(); }
    match.next++;
  }
  view.balls = []; view.labels = []; view.title = null;
}

// Replay the whole match from the first event at broadcast speed (key R).
function replayFromStart() {
  const { epoch, game, events, maxSeq } = match;
  resetMatch(epoch, game);
  match.events = events; match.maxSeq = maxSeq;
  manual = true;
}

// ---- Turning events into actions --------------------------------------------------------
const side = (id) => (id === view.ids.left ? 'left' : id === view.ids.right ? 'right' : null);
const other = (s) => (s === 'left' ? 'right' : 'left');
const nameOf = (s) => { const p = players.get(view.ids[s]); return p ? p.name.toUpperCase() : (view.ids[s] || s).toUpperCase(); };
const colorOf = (s) => { const p = players.get(view.ids[s]); return p ? stageColor(p.color) : '#ccc'; };
const fmt = (ms) => (ms == null ? '-' : ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`);
const act = (dur, o = {}) => ({ dur, t: 0, ...o });

// A floating caption by a fighter. One per side and slot: a new one replaces the old.
function label(s, text, color, dy = 0, size = 26, slot = 'main') {
  const p = PADDLE[s];
  view.labels = view.labels.filter((l) => !(l.s === s && l.slot === slot));
  view.labels.push({ s, slot, x: s === 'left' ? p.x + 190 : p.x - 190, y: p.y - 130 + dy, text, color, size, age: 0, ttl: 1.6 });
}
function arc(from, to, p, height = 120) {
  return { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p - height * Math.sin(Math.PI * p) };
}

function plan(e) {
  switch (e.type) {
    case 'game_on': return [act(1400, {
      start() {
        const keep = view.status;
        view = newView();
        view.status = keep;
        view.mode = e.mode; view.target = e.target; view.w0 = e.window_ms || 300;
        view.ids = { left: e.left, right: e.right };
        view.rigs = { left: createRig(players.get(e.left)), right: createRig(players.get(e.right)) };
        view.title = { text: 'GAME ON', sub: `${nameOf('left')}  vs  ${nameOf('right')}  -  first to ${e.target}, win by 2` };
        view.status = `${(e.mode || '').toUpperCase()} - ${e.game || ''}`;
      },
      end() { view.title = null; },
    })];

    case 'serve': {
      if (e.to === 'both') {
        // race / cli: the referee drops a ball to each side at the same moment.
        return [act(800, {
          start() {
            view.point = e.point; view.hits = []; view.gate = null;
            view.balls = [{ s: 'left', x: CENTER.x, y: CENTER.y }, { s: 'right', x: CENTER.x, y: CENTER.y }];
            view.status = `Point ${e.point}: served to both`;
          },
          update(p) { for (const b of view.balls) Object.assign(b, arc(CENTER, PADDLE[b.s], p, 60)); },
          end() { view.thinking = { left: true, right: true }; },
        })];
      }
      const recv = side(e.to) || 'left', srv = other(recv);
      return [act(750, {
        start() {
          view.point = e.point; view.hits = []; view.holder = srv;
          view.gate = { s: recv, win: view.w0 };
          fire(srv, 'serve');
          view.balls = [{ s: srv, ...PADDLE[srv] }];
          view.status = `Point ${e.point}: ${nameOf(srv)} serves`;
        },
        update(p) { const b = view.balls[0]; if (b) { b.x = PADDLE[srv].x; b.y = PADDLE[srv].y - 70 * Math.sin(Math.PI * p); } },
      })];
    }

    case 'hit': {
      // The ball goes to e.player, who returns it in e.ms inside a window of e.window_ms.
      const s = side(e.player) || 'left';
      const from = PADDLE[other(s)], to = PADDLE[s];
      const dur = Math.min(1500, Math.max(450, 380 + e.ms * 5));
      let swung = false;
      return [act(dur, {
        start() { view.gate = { s, win: e.window_ms }; view.balls = [{ s, ...from }]; },
        update(p) {
          Object.assign(view.balls[0] || {}, arc(from, to, p));
          const rig = view.rigs[s];
          if (!swung && p >= 0.72 && rig) { swung = true; rig.setNumber('speed', 1 - e.ms / Math.max(1, e.window_ms)); fire(s, 'swing'); }
        },
        end() {
          view.hits.push({ hit: e.hit, s, ms: e.ms, win: e.window_ms });
          view.status = `Point ${e.point}, hit ${e.hit}: ${nameOf(s)} returns in ${fmt(e.ms)} (window ${fmt(e.window_ms)})`;
          label(s, fmt(e.ms), colorOf(s), 0, 30);
          view.holder = s;
        },
      })];
    }

    case 'point': {
      const steps = [];
      const winner = side(e.winner);
      if (view.mode === 'rally' && e.miss) {
        const s = side(e.miss.player) || 'left';
        const from = PADDLE[other(s)], past = { x: s === 'left' ? 40 : 1240, y: PADDLE[s].y + 60 };
        let missed = false;
        steps.push(act(1150, {
          start() { view.gate = { s, win: e.miss.window_ms, late: true }; view.balls = [{ s, ...from }]; },
          update(p) {
            Object.assign(view.balls[0] || {}, arc(from, past, p, 100));
            if (!missed && p >= 0.7) { missed = true; fire(s, 'miss'); }
          },
          end() {
            label(s, e.miss.ms == null ? 'NO RETURN' : `LATE ${fmt(e.miss.ms)}`, '#ff6b6b', 0, 30);
            label(s, `window ${fmt(e.miss.window_ms)}`, '#bbb', 34, 20, 'sub');
            view.balls = [];
          },
        }));
      } else if (view.mode !== 'rally') {
        // race / cli: both returns, timed against each other; the slower takes the full beat.
        const ms = e.ms || {};
        const slow = Math.max(1, ms.left || 0, ms.right || 0);
        const fired = { left: false, right: false };
        steps.push(act(1700, {
          start() { view.thinking = { left: false, right: false }; },
          update(p) {
            for (const b of view.balls) {
              const m = ms[b.s];
              if (m == null) { b.y = Math.min(TABLE.y + 120, PADDLE[b.s].y + 200 * p); continue; }   // sat out: the ball drops
              const at = 0.15 + 0.7 * (m / slow);
              if (p >= at - 0.12 && !fired[b.s]) { fired[b.s] = true; view.rigs[b.s] && view.rigs[b.s].setNumber('speed', 1 - m / slow + 0.2); fire(b.s, 'swing'); }
              if (p >= at) Object.assign(b, arc(PADDLE[b.s], CENTER, Math.min(1, (p - at) / 0.25), 50));
            }
          },
          end() {
            for (const s of ['left', 'right']) {
              const mode = e.modes && e.modes[s];
              label(s, ms[s] == null ? `sat out${mode ? ` (${mode})` : ''}` : fmt(ms[s]), ms[s] == null ? '#999' : colorOf(s), 0, 28);
            }
            view.recent.push({ point: e.point, ms, winner });
            view.balls = [];
          },
        }));
      }
      steps.push(act(1500, {
        start() {
          view.scores = { ...e.scores };
          view.strip.push(winner);
          view.gate = null;
          view.status = winner ? `Point ${e.point} to ${nameOf(winner)}: ${e.reason}` : `Point ${e.point} replayed: ${e.reason}`;
          view.title = winner ? { text: `POINT ${nameOf(winner)}`, color: colorOf(winner), small: true } : { text: 'REPLAY', small: true };
        },
        end() { view.title = null; },
      }));
      return steps;
    }

    case 'final': return [act(600, {
      start() {
        const w = side(e.winner);
        view.scores = { ...e.scores }; view.gate = null; view.balls = []; view.hits = []; view.thinking = { left: false, right: false };
        if (w) { fire(w, 'win'); fire(other(w), 'lose'); }
        view.banner = w
          ? { text: `${nameOf(w)} WINS`, color: colorOf(w), sub: `${nameOf('left')} ${e.scores.left} - ${e.scores.right} ${nameOf('right')}` }
          : { text: 'GAME STOPPED', color: '#ccc', sub: `${e.reason}.  ${nameOf('left')} ${e.scores.left} - ${e.scores.right} ${nameOf('right')}` };
        view.status = `Final: ${e.reason}`;
      },
    })];

    default: return [];
  }
}

// ---- The clock ---------------------------------------------------------------------------
function advance(dt) {
  const backlog = match.maxSeq - match.next + 1 + queue.length;
  const mult = backlog > 10 ? 3 : backlog > 5 ? 1.8 : 1;
  let budget = dt * 1000 * mult;
  while (budget > 0) {
    if (!current) {
      if (!queue.length) {
        const e = match.events.get(match.next);
        if (!e) break;
        match.next++;
        queue.push(...plan(e));
        continue;
      }
      current = queue.shift();
      current.start && current.start();
    }
    const step = Math.min(budget, current.dur - current.t);
    current.t += step; budget -= step;
    current.update && current.update(Math.min(1, current.t / current.dur));
    if (current.t >= current.dur) { current.end && current.end(); current = null; }
  }
  if (manual && !current && !queue.length && match.next > match.maxSeq) manual = false;   // the replay caught up
  for (const s of ['left', 'right']) view.rigs[s] && view.rigs[s].advance(dt);
  for (const l of view.labels) { l.age += dt; l.y -= dt * 18; }
  view.labels = view.labels.filter((l) => l.age < l.ttl);
}

// ---- Drawing -----------------------------------------------------------------------------
function text(str, x, y, { size = 20, color = '#ddd', align = 'left', weight = 600, font = 'Segoe UI, system-ui, sans-serif' } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d1020'); g.addColorStop(0.62, '#161a33'); g.addColorStop(0.62, '#1d1a26'); g.addColorStop(1, '#0c0b10');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.04)'; ctx.lineWidth = 1;
  for (let x = -200; x < W + 200; x += 80) { ctx.beginPath(); ctx.moveTo(640 + (x - 640) * 0.4, 446); ctx.lineTo(x, H); ctx.stroke(); }
}

function drawScoreboard() {
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, 104);
  ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(0, 104, W, 2);
  if (!view.mode) { text('GIT FIGHTER', W / 2, 52, { size: 38, align: 'center', weight: 800, color: '#eee' }); return; }
  for (const s of ['left', 'right']) {
    const p = players.get(view.ids[s]);
    const x = s === 'left' ? 40 : W - 40, al = s === 'left' ? 'left' : 'right';
    text(nameOf(s), x, 38, { size: 34, weight: 800, color: colorOf(s), align: al });
    text(p ? `${p.agent}` : '', x, 76, { size: 18, color: '#aaa', align: al });
    text(String(view.scores[s]), s === 'left' ? 560 : 720, 52, { size: 64, weight: 800, color: '#fff', align: 'center' });
  }
  text('-', 640, 50, { size: 44, color: '#777', align: 'center' });
  text(`${(view.mode || '').toUpperCase()}  |  FIRST TO ${view.target}  |  POINT ${view.point || '-'}`, 640, 94, { size: 14, color: '#9aa', align: 'center', weight: 700 });
}

function drawTable() {
  ctx.fillStyle = '#123d2c'; ctx.fillRect(TABLE.x0, TABLE.y - 8, TABLE.x1 - TABLE.x0, 16);
  ctx.fillStyle = '#e8e8e8'; ctx.fillRect(TABLE.x0, TABLE.y - 8, TABLE.x1 - TABLE.x0, 3);
  ctx.fillStyle = '#0b261b'; ctx.fillRect(TABLE.x0, TABLE.y + 8, TABLE.x1 - TABLE.x0, 6);
  ctx.fillStyle = '#333'; for (const x of [TABLE.x0 + 30, TABLE.x1 - 40]) ctx.fillRect(x, TABLE.y + 14, 10, 120);
  ctx.fillStyle = '#ccc'; ctx.fillRect(637, TABLE.y - 46, 6, 40);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(627, TABLE.y - 46, 26, 3);
}

// The return window: two posts in front of the receiver; the opening is the window, narrowing
// every hit. Under it, the window in ms.
function drawGate() {
  const g = view.gate;
  if (!g || view.mode !== 'rally') return;
  const x = GATE_X[g.s], cy = GATE_Y, half = 110;
  const open = 16 + (2 * half - 16) * Math.min(1, g.win / Math.max(1, view.w0));
  const col = g.late ? '#ff6b6b' : colorOf(g.s);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(x - 2, cy - half, 4, 2 * half);   // the frame
  ctx.fillStyle = col;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(x - 7, cy - half, 14, half - open / 2);                                       // top jaw
  ctx.fillRect(x - 7, cy + open / 2, 14, half - open / 2);                                   // bottom jaw
  ctx.globalAlpha = 1;
  ctx.fillRect(x - 18, cy - open / 2 - 4, 36, 4);                                            // lips of the opening
  ctx.fillRect(x - 18, cy + open / 2, 36, 4);
  ctx.globalAlpha = 0.18; ctx.fillRect(x - 18, cy - open / 2, 36, open); ctx.globalAlpha = 1;
  text(`window ${fmt(Math.round(g.win))}`, x, cy - half - 16, { size: 16, color: col, align: 'center', weight: 700 });
}

function drawBalls() {
  for (const b of view.balls) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(b.x, TABLE.y - 10, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(b.x, b.y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,90,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  }
}

function drawFighters(now) {
  for (const s of ['left', 'right']) {
    const rig = view.rigs[s];
    if (!rig) continue;
    rig.draw(ctx, { x: FEET[s].x, y: FEET[s].y, scale: 1.25, facing: s === 'left' ? 1 : -1 });
    text(nameOf(s), FEET[s].x, FEET[s].y + 26, { size: 18, weight: 800, color: colorOf(s), align: 'center' });
    if (view.thinking[s]) {
      const n = 1 + Math.floor(now / 350) % 3;
      text('.'.repeat(n), FEET[s].x + (s === 'left' ? 60 : -60), FEET[s].y - 230, { size: 40, color: colorOf(s), align: 'center', weight: 800 });
    }
  }
}

function drawLabels() {
  for (const l of view.labels) {
    ctx.globalAlpha = Math.max(0, 1 - l.age / l.ttl);
    text(l.text, l.x, l.y, { size: l.size, weight: 800, color: l.color, align: 'center' });
  }
  ctx.globalAlpha = 1;
}

// Bottom panel: this point's hits (rally) or the last points' times (race/cli), and the status line.
function drawPanel() {
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 640, W, 80);
  text(view.status, 24, 662, { size: 17, color: '#d8d8d8', weight: 600 });
  // points strip
  let x = 24;
  for (const w of view.strip.slice(-40)) {
    ctx.fillStyle = w ? colorOf(w) : '#555';
    ctx.fillRect(x, 690, 22, 18);
    text(w ? nameOf(w)[0] : '-', x + 11, 700, { size: 12, color: '#111', align: 'center', weight: 800 });
    x += 26;
  }
  // Kept out of the bottom-right corner: the Settings button sits there.
  text(conn === 'live' ? (match.game || 'waiting for a game') : conn, W - 110, 652, { size: 12, color: conn === 'live' ? '#7a8' : '#d96', align: 'right' });

  if (view.banner) return;   // the final banner covers the tables
  if (view.mode === 'rally' && view.hits.length) {
    const rows = view.hits.slice(-7);
    const x0 = 470, y0 = 128;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x0 - 10, y0 - 16, 360, 24 + rows.length * 22);
    text(`POINT ${view.point}  HITS`, x0, y0, { size: 13, color: '#9aa', weight: 800 });
    rows.forEach((h, i) => {
      const y = y0 + 22 + i * 22;
      text(`#${h.hit}`, x0, y, { size: 14, color: '#888' });
      text(nameOf(h.s), x0 + 40, y, { size: 14, color: colorOf(h.s), weight: 800 });
      text(fmt(h.ms), x0 + 150, y, { size: 14, color: '#eee', align: 'right' });
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x0 + 165, y - 5, 120, 10);
      ctx.fillStyle = colorOf(h.s); ctx.fillRect(x0 + 165, y - 5, 120 * Math.min(1, h.ms / Math.max(1, h.win)), 10);
      text(`/ ${h.win}`, x0 + 340, y, { size: 13, color: '#999', align: 'right' });
    });
  } else if (view.mode && view.mode !== 'rally' && view.recent.length) {
    const rows = view.recent.slice(-6);
    const x0 = 450, y0 = 128;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x0 - 10, y0 - 16, 400, 24 + rows.length * 22);
    text('LAST POINTS', x0, y0, { size: 13, color: '#9aa', weight: 800 });
    rows.forEach((r, i) => {
      const y = y0 + 22 + i * 22;
      text(`P${r.point}`, x0, y, { size: 14, color: '#888' });
      text(fmt(r.ms.left), x0 + 140, y, { size: 14, color: colorOf('left'), align: 'right', weight: r.winner === 'left' ? 800 : 400 });
      text(fmt(r.ms.right), x0 + 260, y, { size: 14, color: colorOf('right'), align: 'right', weight: r.winner === 'right' ? 800 : 400 });
      text(r.winner ? nameOf(r.winner) : 'replay', x0 + 380, y, { size: 14, color: r.winner ? colorOf(r.winner) : '#999', align: 'right', weight: 800 });
    });
  }
}

function drawOverlays() {
  const t = view.title;
  if (t) {
    // Small captions (a point won) sit under the table, clear of the hit list.
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, t.small ? 520 : 220, W, t.small ? 76 : 150);
    text(t.text, W / 2, t.small ? 558 : 280, { size: t.small ? 44 : 72, weight: 900, color: t.color || '#fff', align: 'center' });
    if (t.sub) text(t.sub, W / 2, 340, { size: 20, color: '#bbb', align: 'center' });
  }
  const b = view.banner;
  if (b) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 210, W, 170);
    ctx.fillStyle = b.color; ctx.fillRect(0, 210, W, 4); ctx.fillRect(0, 376, W, 4);
    text(b.text, W / 2, 275, { size: 84, weight: 900, color: b.color, align: 'center' });
    text(b.sub, W / 2, 345, { size: 24, color: '#ddd', align: 'center' });
  }
  if (!view.mode) text('Waiting for a game. Press S (Settings) or run gitfighter.ps1; it appears here.', W / 2, 330, { size: 22, color: '#99a', align: 'center' });
}

function fit() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);   // a throttled (background) window still keeps time
  last = now;
  advance(dt);
  const s = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, (canvas.height - H * s) / 2);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  drawBackground(); drawScoreboard(); drawTable(); drawGate(); drawFighters(now); drawBalls(); drawLabels(); drawPanel(); drawOverlays();
  ctx.restore();
  requestAnimationFrame(frame);
}

// ---- Start -------------------------------------------------------------------------------
async function main() {
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('keydown', (k) => {
    if (document.querySelector('dialog[open]') || k.ctrlKey || k.metaKey || k.altKey) return;   // the settings menu has the keys
    if (k.key === 'r' || k.key === 'R') replayFromStart();
    if (k.key === 'f' || k.key === 'F') (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  });
  try {
    for (const p of await (await fetch('/api/players')).json()) players.set(p.id, p);
  } catch { /* names fall back to ids */ }
  const hub = new HubConnection('/hub');
  hub.on('replay', onReplay);
  hub.on('event', onEvent);
  hub.onStatus((s) => { conn = s; });
  hub.start();
  requestAnimationFrame(frame);
}

// For inspection from the console: window.gfStage.view, .match
window.gfStage = { get view() { return view; }, match, replayFromStart };
main();
