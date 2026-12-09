// Git Fighter stage. Receives the referee's events from the bridge (SignalR "replay" with the
// match so far, then "event" per new line; contract in docs/EVENTS.md) and plays them back at
// broadcast speed: each event becomes a few timed actions (serve, ball flight, swing, miss,
// score). Rallies are slowed so every hit time can be read; a backlog plays faster.
// Fighters are drawn only through the rig interface in fighter-rig.js. A duel (mode "duel") is a
// fight instead: the fighters face off in the middle, with health bars, strikes, blocks and KOs.
import { HubConnection } from './signalr-lite.js';
import { createRig, drawGem, stageColor } from './fighter-rig.js';

const W = 1280, H = 720;
const TABLE = { x0: 250, x1: 1030, y: 478 };
const PADDLE = { left: { x: 238, y: 448 }, right: { x: 1042, y: 448 } };
const FEET = { left: { x: 130, y: 600 }, right: { x: 1150, y: 600 } };
const GATE_X = { left: 330, right: 950 };
const GATE_Y = 404;   // where a rally ball's arc crosses GATE_X
const CENTER = { x: 640, y: 170 };
const FLOOR = 606;
const INK = '#1d1030';
const FAT = "'Arial Black', 'Segoe UI Black', 'Archivo Black', Impact, sans-serif";
const GEMS = ['#ff4d6d', '#ffd23f', '#52e0ff', '#7dff8a', '#c77dff'];
const DUEL_X = { left: 455, right: 825 };   // where the fighters stand in a duel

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
    thinking: { left: false, right: false }, holder: null, gems: [],
    hp: { left: 100, right: 100 }, maxHp: 100, round: 0, off: { left: 0, right: 0 }, shake: 0, sparks: [],
    stats: null, metric: null,   // a stat duel (statduel.py): what it compares, and the stat on now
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
  const starts = (d) => d.type === 'serve' || d.type === 'round' || (d.type === 'strike' && d.hit === 1);
  for (const [seq, d] of match.events) if (starts(d) && seq > lastServe) lastServe = seq;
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
  view.balls = []; view.labels = []; view.gems = []; view.title = null; view.shake = 0; view.sparks = [];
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
const duel = () => view.mode === 'duel';
const dirOf = (s) => (s === 'left' ? 1 : -1);
// Where a fighter stands: by the table in a rally, face to face in a duel (plus any lunge or knockback).
const feet = (s) => (duel() ? { x: DUEL_X[s] + view.off[s], y: FEET[s].y } : FEET[s]);
function spark(s, color) { if (!quiet) view.sparks.push({ x: feet(s).x, y: FEET[s].y - 190, color, age: 0 }); }

// Gems burst out of a fighter who misses, bounce, then fly to whoever won the point.
function burstGems(s, n = 16) {
  if (quiet) return;
  const dir = s === 'left' ? 1 : -1;
  for (let i = 0; i < n; i++) {
    view.gems.push({ x: feet(s).x, y: FEET[s].y - 130, vx: dir * (40 + Math.random() * 330), vy: -260 - Math.random() * 380,
      r: 9 + Math.random() * 9, color: GEMS[i % GEMS.length], rot: 0, spin: (Math.random() - 0.5) * 8, age: 0, to: null, rest: 0.8 + Math.random() * 0.7 });
  }
}
function moveGems(dt) {
  for (const g of view.gems) {
    g.age += dt;
    if (g.to && g.age > g.rest) {
      const tx = feet(g.to).x, ty = FEET[g.to].y - 150, k = Math.min(1, dt * 5);
      g.x += (tx - g.x) * k; g.y += (ty - g.y) * k;
      if (Math.hypot(tx - g.x, ty - g.y) < 40) g.age = 99;
    } else {
      g.vy += 1300 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.rot += g.spin * dt;
      if (g.y > FLOOR - g.r) { g.y = FLOOR - g.r; g.vy *= -0.5; g.vx *= 0.6; g.spin *= 0.4; }
    }
  }
  view.gems = view.gems.filter((g) => g.age < 6);
}

// A floating caption by a fighter. One per side and slot: a new one replaces the old.
function label(s, text, color, dy = 0, size = 26, slot = 'main') {
  const p = PADDLE[s];
  view.labels = view.labels.filter((l) => !(l.s === s && l.slot === slot));
  const x = duel() ? DUEL_X[s] + dirOf(s) * -40 : s === 'left' ? p.x + 190 : p.x - 190;
  view.labels.push({ s, slot, x, y: duel() ? 300 + dy : p.y - 130 + dy, text, color, size, age: 0, ttl: 1.6 });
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
        view.maxHp = e.hp || 100; view.hp = { left: view.maxHp, right: view.maxHp };
        view.ids = { left: e.left, right: e.right };
        if (e.stats) {
          // A stat duel's fighters are not on the roster: they come with the game, robot-bodied.
          for (const s of ['left', 'right']) {
            const id = e[s];
            if (!players.has(id) || players.get(id).fromGame) {
              players.set(id, { id, name: (e.names && e.names[s]) || id, agent: e.entity || '', color: (e.colors && e.colors[s]) || 'White', fromGame: true });
            }
          }
          view.stats = { entity: e.entity || 'fighter', scope: e.scope || '', asOf: e.as_of || null, rounds: e.rounds || 0 };
        }
        view.rigs = { left: createRig(players.get(e.left)), right: createRig(players.get(e.right)) };
        view.title = e.stats
          ? { text: 'STAT DUEL', sub: `${nameOf('left')}  vs  ${nameOf('right')}  -  ${e.rounds} stats${e.scope ? `, ${e.scope}` : ''}` }
          : e.mode === 'duel'
          ? { text: 'DUEL', sub: `${nameOf('left')}  vs  ${nameOf('right')}  -  ${e.target} round${e.target === 1 ? '' : 's'} to win` }
          : { text: 'GAME ON', sub: `${nameOf('left')}  vs  ${nameOf('right')}  -  first to ${e.target}, win by 2` };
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
            if (!missed && p >= 0.7) { missed = true; fire(s, 'miss'); burstGems(s); }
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
          if (winner) for (const g of view.gems) g.to = winner;
          view.gate = null;
          view.status = winner ? `Point ${e.point} to ${nameOf(winner)}: ${e.reason}` : `Point ${e.point} replayed: ${e.reason}`;
          view.title = winner ? { text: `POINT ${nameOf(winner)}`, color: colorOf(winner), small: true } : { text: 'REPLAY', small: true };
        },
        end() { view.title = null; },
      }));
      return steps;
    }

    case 'round': return [act(1500, {
      start() {
        view.round = e.round; view.hp = { ...e.hp }; view.scores = { ...e.scores }; view.hits = []; view.gate = null;
        view.off = { left: 0, right: 0 };
        view.title = { text: `ROUND ${e.round}`, sub: 'FIGHT!' };
        view.status = `Round ${e.round}: fight!`;
      },
      end() { view.title = null; },
    })];

    case 'strike': {
      if (view.stats) return statStrike(e);
      // e.attacker strikes e.player, who blocks (in time), counters (fast), or takes the hit.
      const a = side(e.attacker) || 'left', d = other(a);
      const dur = Math.min(1400, Math.max(520, 420 + (e.ms == null ? e.window_ms : e.ms) * 0.6));
      let answered = false;
      return [act(dur, {
        start() { if (e.hit === 1) view.hits = []; view.point = e.exchange; view.gate = { s: d, win: e.window_ms }; fire(a, 'swing'); },
        update(p) {
          view.off[a] = dirOf(a) * 130 * Math.sin(Math.PI * Math.min(1, p * 1.25));   // lunge in, then back
          if (!answered && p >= 0.55) {
            answered = true;
            if (e.result === 'counter') { fire(d, 'swing'); view.off[d] = dirOf(d) * 60; }
          }
        },
        end() {
          view.hp = { ...e.hp }; view.gate = null; view.off[a] = 0;
          const t = e.ms == null ? null : fmt(e.ms);
          if (e.result === 'hit') {
            fire(d, 'miss'); burstGems(d, 10); view.shake = 0.35; view.off[d] = -dirOf(d) * 70; spark(d, '#ff4d6d');
            label(d, `-${e.damage}`, '#ff6b6b', 0, 34);
            label(d, t == null ? 'NO BLOCK' : `TOO LATE ${t}`, '#bbb', 36, 20, 'sub');
          } else if (e.result === 'counter') {
            spark(a, '#ffe14d'); view.off[a] = -dirOf(a) * 40;
            label(d, `COUNTER ${t}`, '#ffe14d', 0, 28);
            label(a, `-${e.damage}`, '#ff6b6b', 36, 24, 'sub');
          } else {
            spark(d, '#7df0ff');
            label(d, `BLOCK ${t}`, colorOf(d), 0, 28);
          }
          view.hits.push({ hit: e.hit, s: d, ms: e.ms, win: e.window_ms, res: e.result });
          const what = e.result === 'hit' ? `lands on ${nameOf(d)} for ${e.damage}` : e.result === 'counter' ? `is countered by ${nameOf(d)} in ${t}` : `is blocked by ${nameOf(d)} in ${t}`;
          view.status = `Round ${e.round}, exchange ${e.exchange}, strike ${e.hit}: ${nameOf(a)}'s strike ${what} (window ${fmt(e.window_ms)})`;
        },
      })];
    }

    case 'clinch': return [act(900, {
      start() {
        view.hp = { ...e.hp };
        for (const s of ['left', 'right']) label(s, 'CLINCH', '#ccc', 0, 26);
        view.status = `Round ${e.round}: a clinch. Nobody gave way, both tire.`;
      },
    })];

    case 'ko': {
      const w = side(e.winner) || 'left', l = other(w);
      return [act(2400, {
        start() {
          view.hp = { ...e.hp }; view.scores = { ...e.scores }; view.gate = null; view.strip.push(w);
          fire(l, 'lose'); fire(w, 'win'); burstGems(l, 22); view.shake = 0.6;
          for (const g of view.gems) g.to = w;
          view.title = { text: 'K.O.!', color: '#ff4d6d', sub: `${nameOf(w)} takes round ${e.round}` };
          view.status = `K.O.! ${nameOf(w)} takes round ${e.round}. Rounds: ${nameOf('left')} ${e.scores.left} - ${e.scores.right} ${nameOf('right')}`;
        },
        end() { view.title = null; },
      })];
    }

    case 'final': return [act(600, {
      start() {
        const w = side(e.winner);
        view.scores = { ...e.scores }; view.gate = null; view.balls = []; view.hits = []; view.thinking = { left: false, right: false };
        if (e.hp) view.hp = { ...e.hp };
        if (w) { fire(w, 'win'); fire(other(w), 'lose'); }
        const sub = view.stats && e.hp
          ? `${nameOf('left')} ${e.hp.left} - ${e.hp.right} ${nameOf('right')} health, ${e.reason}${e.as_of ? `.  Data as of ${e.as_of}` : ''}`
          : `${nameOf('left')} ${e.scores.left} - ${e.scores.right} ${nameOf('right')}`;
        view.metric = null;
        view.banner = e.draw
          ? { text: 'DRAW', color: '#ffe14d', sub }
          : w
          ? { text: `${nameOf(w)} WINS`, color: colorOf(w), sub }
          : { text: 'GAME STOPPED', color: '#ccc', sub: `${e.reason}.  ${nameOf('left')} ${e.scores.left} - ${e.scores.right} ${nameOf('right')}` };
        view.status = `Final: ${e.reason}`;
      },
    })];

    default: return [];
  }
}

// A stat duel's exchange: one stat. The leader lunges; a clear lead lands, a small one is blocked
// for a little damage, an even stat is blocked by both, a missing one is skipped.
const num = (v) => (v == null ? 'n/a' : Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));
function statStrike(e) {
  const a = side(e.attacker) || 'left', d = other(a), m = e.metric || {};
  const lead = e.damage > 0;
  return [act(1800, {
    start() {
      view.point = e.exchange; view.gate = null;
      view.metric = { ...m, lead: lead ? a : null, result: e.result };
      view.status = `${m.label}: ${nameOf('left')} ${num(m.left)} v ${num(m.right)} ${nameOf('right')} ${m.unit || ''}${m.note ? `.  ${m.note}` : ''}`;
      if (e.result !== 'skip') fire(a, 'swing');
    },
    update(p) { if (e.result !== 'skip' && p > 0.3) view.off[a] = dirOf(a) * (lead ? 130 : 50) * Math.sin(Math.PI * Math.min(1, (p - 0.3) * 1.6)); },
    end() {
      view.hp = { ...e.hp }; view.off[a] = 0;
      const doubt = m.confidence === 'low' ? '?' : '';
      if (e.result === 'skip') {
        for (const s of ['left', 'right']) label(s, 'NO DATA', '#999', 0, 24);
      } else if (!lead) {
        for (const s of ['left', 'right']) { label(s, 'EVEN', '#ccc', 0, 26); spark(s, '#7df0ff'); }
      } else if (e.result === 'block') {
        spark(d, '#7df0ff');
        label(d, `-${e.damage}${doubt}`, '#ff6b6b', 0, 30);
        label(d, 'BLOCKED', '#7df0ff', 34, 20, 'sub');
      } else {
        fire(d, 'miss'); burstGems(d, e.critical ? 18 : 10); view.shake = e.critical ? 0.6 : 0.35; view.off[d] = -dirOf(d) * 70; spark(d, '#ff4d6d');
        label(d, `-${e.damage}${doubt}`, '#ff6b6b', 0, 34);
        if (e.critical) label(d, 'CRITICAL!', '#ffe14d', 36, 24, 'sub');
      }
    },
  })];
}

// The stat on now: its name, both values, and each side's 0-1 score as a bar.
function drawStatCard(m) {
  const x0 = 470, y0 = 124, w = 340;
  ctx.fillStyle = 'rgba(29,16,48,0.82)'; ctx.fillRect(x0, y0, w, 112);
  text(String(m.label || '').toUpperCase() + (m.confidence === 'low' ? '  ?' : ''), x0 + w / 2, y0 + 18, { size: 17, color: '#ffe14d', align: 'center', weight: 900 });
  for (const [s, i] of [['left', 0], ['right', 1]]) {
    const y = y0 + 48 + i * 30, n = s === 'left' ? m.left_norm : m.right_norm;
    const nm = nameOf(s);
    text(nm.length > 11 ? `${nm.slice(0, 10)}.` : nm, x0 + 12, y, { size: 14, color: colorOf(s), weight: 800 });
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x0 + 110, y - 6, 140, 12);
    if (n != null) { ctx.fillStyle = colorOf(s); ctx.fillRect(x0 + 110, y - 6, 140 * n, 12); }
    text(`${num(s === 'left' ? m.left : m.right)} ${m.unit || ''}`.trim(), x0 + w - 10, y, { size: 13, color: m.lead === s ? '#fff' : '#bbb', align: 'right', weight: m.lead === s ? 900 : 500 });
  }
  text('score among peers', x0 + 180, y0 + 102, { size: 10, color: '#9a90b8', align: 'center' });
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
  moveGems(dt);
  for (const s of ['left', 'right']) view.off[s] *= Math.exp(-dt * 6);   // knockback settles; a lunge sets it each frame
  view.shake = Math.max(0, view.shake - dt);
  for (const k of view.sparks) k.age += dt;
  view.sparks = view.sparks.filter((k) => k.age < 0.45);
  for (const l of view.labels) { l.age += dt; l.y -= dt * 18; }
  view.labels = view.labels.filter((l) => l.age < l.ttl);
}

// ---- Drawing -----------------------------------------------------------------------------
function text(str, x, y, { size = 20, color = '#ddd', align = 'left', weight = 600, font = 'Segoe UI, system-ui, sans-serif', ink = 0 } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (ink) { ctx.strokeStyle = INK; ctx.lineWidth = ink; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
  ctx.fillText(str, x, y);
}

// The arena never changes, so it is drawn once and kept.
let arena = null;
function drawBackground() {
  arena ??= paintArena();
  ctx.drawImage(arena, 0, 0, W, H);
}
function paintArena() {
  const out = document.createElement('canvas'); out.width = W * 2; out.height = H * 2;
  const c = out.getContext('2d'); c.scale(2, 2); c.lineJoin = 'round';
  const sky = c.createLinearGradient(0, 0, 0, 500);
  sky.addColorStop(0, '#3a1fb0'); sky.addColorStop(0.45, '#b23ad0'); sky.addColorStop(0.8, '#ff8a6b'); sky.addColorStop(1, '#ffd36b');
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,240,170,0.13)';
  for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9; c.beginPath(); c.moveTo(640, 400); c.arc(640, 400, 900, a, a + Math.PI / 18); c.fill(); }
  c.fillStyle = '#ffe98a'; c.beginPath(); c.arc(640, 400, 150, 0, Math.PI * 2); c.fill();
  // a skyline of server towers, lights on
  for (const [base, wall, lights, seed] of [[330, '#7a2fb5', '#ffb3e6', 3], [390, '#4b2392', '#7df0ff', 7]]) {
    for (let x = -20, i = seed; x < W; i++) {
      const w = 62 + (i * 37) % 48, top = base - (i * 53) % 110 + (Math.abs(x + w / 2 - 640) < 190 ? 90 : 0);
      c.fillStyle = wall; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.rect(x, top, w, 520 - top); c.fill(); c.stroke();
      c.fillStyle = lights;
      for (let y = top + 16; y < 480; y += 20) if ((i * 7 + y) % 3 > 0.9) c.fillRect(x + 12, y, (i * 11 + y) % (w - 30) + 6, 5);
      x += w;
    }
  }
  // the floor: big tiles, in perspective
  c.fillStyle = '#38c6b4'; c.fillRect(0, 486, W, H - 486);
  c.fillStyle = '#25a597';
  const at = (n, y) => 640 + n * (60 + (y - 486) * 0.75);
  for (let r = 0, y = 486, h = 14; y < H; r++, y += h, h *= 1.45) {
    for (let k = -14; k < 14; k++) {
      if ((k + r) & 1) continue;
      c.beginPath(); c.moveTo(at(k, y), y); c.lineTo(at(k + 1, y), y); c.lineTo(at(k + 1, y + h), y + h); c.lineTo(at(k, y + h), y + h); c.fill();
    }
  }
  c.fillStyle = INK; c.fillRect(0, 483, W, 5);
  return out;
}

function drawScoreboard() {
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, 104);
  ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(0, 104, W, 2);
  if (!view.mode) { text('GIT FIGHTER', W / 2, 52, { size: 44, align: 'center', weight: 900, color: '#ffe14d', font: FAT, ink: 12 }); return; }
  if (duel()) { drawHealth(); return; }
  for (const s of ['left', 'right']) {
    const p = players.get(view.ids[s]);
    const x = s === 'left' ? 40 : W - 40, al = s === 'left' ? 'left' : 'right';
    text(nameOf(s), x, 38, { size: 34, weight: 800, color: colorOf(s), align: al, font: FAT, ink: 8 });
    text(p ? `${p.agent}` : '', x, 76, { size: 18, color: '#fff', align: al });
    text(String(view.scores[s]), s === 'left' ? 560 : 720, 52, { size: 60, weight: 900, color: '#fff', align: 'center', font: FAT, ink: 12 });
  }
  text('-', 640, 50, { size: 44, color: '#777', align: 'center' });
  text(`${(view.mode || '').toUpperCase()}  |  FIRST TO ${view.target}  |  POINT ${view.point || '-'}`, 640, 94, { size: 14, color: '#fff', align: 'center', weight: 700 });
}

// A duel's header: names, health bars that drain toward the middle, and a star per round won.
function drawHealth() {
  for (const s of ['left', 'right']) {
    const p = players.get(view.ids[s]);
    const L = s === 'left', x = L ? 40 : W - 40, al = L ? 'left' : 'right';
    text(nameOf(s), x, 30, { size: 28, weight: 800, color: colorOf(s), align: al, font: FAT, ink: 7 });
    text(p ? `${p.agent}` : '', x, 86, { size: 15, color: '#fff', align: al });
    const bx = L ? 40 : 700, bw = 540, by = 50, bh = 24;
    const f = Math.max(0, Math.min(1, (view.hp[s] || 0) / Math.max(1, view.maxHp)));
    ctx.fillStyle = INK; ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    ctx.fillStyle = '#5a1020'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = f > 0.5 ? '#ffd23f' : f > 0.25 ? '#ff9a3f' : '#ff4d6d';
    const fw = bw * f;
    ctx.fillRect(L ? bx : bx + bw - fw, by, fw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(L ? bx : bx + bw - fw, by, fw, 6);
    text(String(view.hp[s] ?? 0), L ? bx + bw - 8 : bx + 8, by + bh / 2 + 1, { size: 16, weight: 900, color: '#fff', align: L ? 'right' : 'left', ink: 4 });
    for (let i = 0; i < view.target; i++) {
      const cx = L ? bx + bw - 14 - i * 30 : bx + 14 + i * 30;
      ctx.beginPath(); ctx.arc(cx, by + bh + 20, 10, 0, Math.PI * 2);
      ctx.fillStyle = i < (view.scores[s] || 0) ? '#ffe14d' : 'rgba(255,255,255,0.15)'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
    }
  }
  if (view.stats) {
    text(view.point ? `${view.point}/${view.stats.rounds}` : 'VS', 640, 62, { size: 26, weight: 900, color: '#fff', align: 'center', font: FAT, ink: 8 });
    text(`${view.stats.entity.toUpperCase()} STAT DUEL${view.stats.asOf ? `  |  AS OF ${view.stats.asOf}` : ''}`, 640, 94, { size: 13, color: '#fff', align: 'center', weight: 700 });
    return;
  }
  text(view.round ? `R${view.round}` : 'VS', 640, 62, { size: 30, weight: 900, color: '#fff', align: 'center', font: FAT, ink: 8 });
  text(`DUEL  |  ${view.target} TO WIN`, 640, 94, { size: 13, color: '#fff', align: 'center', weight: 700 });
}

// In a duel: the defender's block window, over their head, and the flash where a strike meets.
function drawGuard() {
  for (const k of view.sparks) {
    const r = 20 + k.age * 160;
    ctx.globalAlpha = Math.max(0, 1 - k.age / 0.45);
    ctx.strokeStyle = k.color; ctx.lineWidth = 10;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(k.x + Math.cos(a) * r * 0.4, k.y + Math.sin(a) * r * 0.4); ctx.lineTo(k.x + Math.cos(a) * r, k.y + Math.sin(a) * r); }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const g = view.gate;
  if (!g || !duel()) return;
  const x = feet(g.s).x, y = 236, w = 150 * Math.max(0.12, Math.min(1, g.win / Math.max(1, view.w0)));
  ctx.fillStyle = 'rgba(29,16,48,0.7)'; ctx.fillRect(x - 80, y - 10, 160, 20);
  ctx.fillStyle = colorOf(g.s); ctx.fillRect(x - w / 2, y - 6, w, 12);
  text(`BLOCK IN ${fmt(Math.round(g.win))}`, x, y - 24, { size: 15, color: colorOf(g.s), align: 'center', weight: 900, ink: 5 });
}

function drawTable() {
  if (duel()) return;   // a duel has no table
  const box = (x, y, w, h, fill) => { ctx.fillStyle = fill; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke(); };
  for (const x of [TABLE.x0 + 34, TABLE.x1 - 56]) box(x, TABLE.y + 14, 22, 118, '#f09a00');
  box(TABLE.x0, TABLE.y - 8, TABLE.x1 - TABLE.x0, 26, '#1c62e8');
  ctx.fillStyle = '#fff'; ctx.fillRect(TABLE.x0 + 3, TABLE.y - 5, TABLE.x1 - TABLE.x0 - 6, 6);
  box(634, TABLE.y - 50, 12, 42, '#fff');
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
  text(`window ${fmt(Math.round(g.win))}`, x, cy - half - 16, { size: 17, color: col, align: 'center', weight: 900, ink: 5 });
}

function drawGems() { for (const g of view.gems) drawGem(ctx, g.x, g.y, g.r, g.color, g.rot); }

function drawBalls() {
  for (const b of view.balls) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(b.x, TABLE.y - 10, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(b.x, b.y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();
  }
}

function drawFighters(now) {
  for (const s of ['left', 'right']) {
    const rig = view.rigs[s];
    if (!rig) continue;
    const at = feet(s);
    rig.draw(ctx, { x: at.x, y: at.y, scale: 1.75, facing: s === 'left' ? 1 : -1 });
    text(nameOf(s), at.x, at.y + 24, { size: 20, weight: 900, color: colorOf(s), align: 'center', font: FAT, ink: 6 });
    if (view.thinking[s]) {
      const n = 1 + Math.floor(now / 350) % 3;
      text('.'.repeat(n), FEET[s].x + (s === 'left' ? 60 : -60), FEET[s].y - 325, { size: 48, color: colorOf(s), align: 'center', weight: 900, ink: 8 });
    }
  }
}

function drawLabels() {
  for (const l of view.labels) {
    ctx.globalAlpha = Math.max(0, 1 - l.age / l.ttl);
    text(l.text, l.x, l.y, { size: l.size, weight: 900, color: l.color, align: 'center', font: FAT, ink: 7 });
  }
  ctx.globalAlpha = 1;
}

// Bottom panel: this point's hits (rally) or the last points' times (race/cli), and the status line.
function drawPanel() {
  ctx.fillStyle = 'rgba(29,16,48,0.72)'; ctx.fillRect(0, 640, W, 80);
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

  if (view.banner || (duel() && view.title)) return;   // the final banner (or a K.O.) covers the tables
  if (view.mode === 'rally' && view.hits.length) {
    const rows = view.hits.slice(-7);
    const x0 = 470, y0 = 128;
    ctx.fillStyle = 'rgba(29,16,48,0.78)'; ctx.fillRect(x0 - 10, y0 - 16, 360, 34 + rows.length * 22);
    text(`POINT ${view.point}  HITS`, x0, y0, { size: 13, color: '#ffe14d', weight: 800 });
    rows.forEach((h, i) => {
      const y = y0 + 22 + i * 22;
      text(`#${h.hit}`, x0, y, { size: 14, color: '#c8c2dc' });
      text(nameOf(h.s), x0 + 40, y, { size: 14, color: colorOf(h.s), weight: 800 });
      text(fmt(h.ms), x0 + 150, y, { size: 14, color: '#eee', align: 'right' });
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x0 + 165, y - 5, 120, 10);
      ctx.fillStyle = colorOf(h.s); ctx.fillRect(x0 + 165, y - 5, 120 * Math.min(1, h.ms / Math.max(1, h.win)), 10);
      text(`/ ${h.win}`, x0 + 340, y, { size: 13, color: '#c8c2dc', align: 'right' });
    });
  } else if (view.stats && view.metric) {
    drawStatCard(view.metric);
  } else if (duel() && view.hits.length) {
    const rows = view.hits.slice(-5);
    const x0 = 500, y0 = 128;
    ctx.fillStyle = 'rgba(29,16,48,0.78)'; ctx.fillRect(x0 - 10, y0 - 16, 300, 34 + rows.length * 22);
    text(`EXCHANGE ${view.point}`, x0, y0, { size: 13, color: '#ffe14d', weight: 800 });
    const word = { hit: 'HIT', block: 'BLOCK', counter: 'COUNTER' };
    rows.forEach((h, i) => {
      const y = y0 + 22 + i * 22;
      text(nameOf(h.s), x0, y, { size: 14, color: colorOf(h.s), weight: 800 });
      text(word[h.res] || h.res, x0 + 110, y, { size: 14, color: h.res === 'hit' ? '#ff6b6b' : h.res === 'counter' ? '#ffe14d' : '#7df0ff', weight: 800 });
      text(h.ms == null ? '-' : fmt(h.ms), x0 + 280, y, { size: 14, color: '#eee', align: 'right' });
    });
  } else if (view.mode && view.mode !== 'rally' && view.recent.length) {
    const rows = view.recent.slice(-6);
    const x0 = 450, y0 = 128;
    ctx.fillStyle = 'rgba(29,16,48,0.78)'; ctx.fillRect(x0 - 10, y0 - 16, 400, 34 + rows.length * 22);
    text('LAST POINTS', x0, y0, { size: 13, color: '#ffe14d', weight: 800 });
    rows.forEach((r, i) => {
      const y = y0 + 22 + i * 22;
      text(`P${r.point}`, x0, y, { size: 14, color: '#c8c2dc' });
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
    if (!t.small) { ctx.fillStyle = 'rgba(29,16,48,0.6)'; ctx.fillRect(0, 112, W, 140); }   // above the fighters' heads
    text(t.text, W / 2, t.small ? 558 : 170, { size: t.small ? 44 : 72, weight: 900, color: t.color || '#ffe14d', align: 'center', font: FAT, ink: t.small ? 11 : 18 });
    if (t.sub) text(t.sub, W / 2, 228, { size: 20, color: '#fff', align: 'center', weight: 800 });
  }
  const b = view.banner;
  if (b) {
    ctx.fillStyle = 'rgba(29,16,48,0.7)'; ctx.fillRect(0, 112, W, 146);
    ctx.fillStyle = b.color; ctx.fillRect(0, 112, W, 4); ctx.fillRect(0, 254, W, 4);
    text(b.text, W / 2, 170, { size: 76, weight: 900, color: b.color, align: 'center', font: FAT, ink: 18 });
    text(b.sub, W / 2, 230, { size: 24, color: '#fff', align: 'center' });
  }
  if (!view.mode) text('Waiting for a game. Press S (Settings) or run gitfighter.ps1; it appears here.', W / 2, 330, { size: 22, color: '#fff', align: 'center', weight: 800, ink: 6 });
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
  if (view.shake > 0 && !quiet) ctx.translate((Math.random() - 0.5) * 18 * view.shake, (Math.random() - 0.5) * 18 * view.shake);
  drawBackground(); drawScoreboard(); drawTable(); drawGate(); drawFighters(now); drawGuard(); drawGems(); drawBalls(); drawLabels(); drawPanel(); drawOverlays();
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
