// Fighter rigs. The stage talks to a fighter only through this small interface, which mirrors
// a Rive state machine (step 4 swaps in Rive artboards named in player.json "stage"):
//
//   triggers  serve, swing, miss, win, lose     rig.fire(name)
//   number    speed (0 = slow return, 1 = instant)   rig.setNumber('speed', v)
//   rig.advance(dtSeconds)      move the state machine on
//   rig.draw(ctx, box)          box = { x, y (feet), scale, facing: 1 right | -1 left }
//
// player.json:  "stage": { "riv": "", "artboard": "Zip", "stateMachine": "Fighter" }
// With "riv" empty (today) createRig returns the chibi fighter drawn in code below. A Rive rig
// must accept the same calls: fire -> stateMachineInputs(trigger).fire(), setNumber ->
// input.value, draw -> blit its artboard into box.

export const RIG_TRIGGERS = ['serve', 'swing', 'miss', 'win', 'lose'];
export const RIG_NUMBERS = ['speed'];

// Console colour names from player.json, as stage colours.
const COLORS = {
  Magenta: '#e04cf5', DarkMagenta: '#8e2a9e', Green: '#3ddc84', DarkGreen: '#1f7a49',
  Yellow: '#ffd23f', DarkYellow: '#a8861a', Cyan: '#2fe6f0', DarkCyan: '#168f96',
  Red: '#ff5a5a', DarkRed: '#a02a2a', Blue: '#4d8dff', DarkBlue: '#2649a0',
  White: '#f2f2f2', Gray: '#a0a0a0', DarkGray: '#5a5a5a',
};
export function stageColor(name, fallback = '#cccccc') { return COLORS[name] || fallback; }

export function createRig(player) {
  const s = (player && player.stage) || {};
  if (s.riv) {
    // Step 4: return new RiveRig(player) here. Until then a named file still gets the drawn fighter.
    console.warn(`Rive file ${s.riv} for ${player.id} is not wired up yet; using the drawn fighter.`);
  }
  return new ChibiRig(player);
}

// ---- Looks ---------------------------------------------------------------------------------
// One entry per player id. To change how someone looks, edit the colours here or their hair and
// extras below. A player without an entry gets Zip's robot in their own colour.
const INK = '#1d1030';
const LOOKS = {
  zip:     { kind: 'robot', skin: '#c63be0', skinDark: '#8e1fa8', top: '#f3e9ff', topDark: '#c9b4e6', legs: '#5b2a86', shoe: '#ff9df5', glove: '#f3e9ff', mark: 'Z', markColor: '#c63be0' },
  bolt:    { kind: 'bolt', skin: '#ffd9ae', skinDark: '#eeae7c', hair: '#ffd21f', hairDark: '#f09a00', eye: '#c25a00', top: '#26305e', topDark: '#171d40', legs: '#f5f5ff', shoe: '#ffb300', glove: '#ffb300', mark: 'bolt', markColor: '#ffd21f' },
  yoyo:    { kind: 'yoyo', skin: '#f3c79c', skinDark: '#d99c6c', hair: '#4b2d1a', hairDark: '#321c0f', eye: '#1f7a49', top: '#2fbf6b', topDark: '#1a8a4a', legs: '#3b4a6b', shoe: '#f5fff0', glove: null, mark: 'Y', markColor: '#eafff1' },
  michael: { kind: 'michael', skin: '#fbcfa4', skinDark: '#e3a273', hair: '#85502a', hairDark: '#5c3217', shine: '#b27a45', eye: '#2d5fb8', top: '#2f74f0', topDark: '#1d4fb8', legs: '#2b2f45', shoe: '#ffffff', glove: null, mark: 'loop', markColor: '#ffffff' },
  ashley:  { kind: 'ashley', skin: '#fbd5a8', skinDark: '#e5ab76', hair: '#33232f', hairDark: '#1f1420', shine: '#6f5068', eye: '#5a3218', top: '#f0344f', topDark: '#b81a38', legs: '#4a2038', shoe: '#ffd23f', glove: null, mark: 'gem', markColor: '#ffe27a' },
};

const ONE_SHOT = { serve: 0.6, miss: 0.9 };
const TAU = Math.PI * 2;

// A two-heads-tall arcade fighter drawn in code: thick ink outline, flat colour, one shade.
// Its states follow the same inputs a Rive state machine would get.
export class ChibiRig {
  constructor(player) {
    const color = stageColor(player && player.color);
    this.look = LOOKS[player && player.id] || { ...LOOKS.zip, skin: color, skinDark: stageColor(player && player.dimColor, '#666666'), mark: '', legs: '#333a55' };
    this.paddle = color;
    this.state = 'idle';
    this.t = 0;          // time in the current state
    this.clock = Math.random() * 3;   // always running, for breathing and blinking
    this.inputs = { speed: 0.5 };
  }

  fire(name) {
    if (!RIG_TRIGGERS.includes(name)) throw new Error(`unknown trigger ${name}`);
    this.state = name;
    this.t = 0;
  }

  setNumber(name, v) {
    if (!RIG_NUMBERS.includes(name)) throw new Error(`unknown number ${name}`);
    this.inputs[name] = Math.max(0, Math.min(1, Number(v) || 0));
  }

  swingTime() { return 0.5 - 0.32 * this.inputs.speed; }

  advance(dt) {
    this.t += dt;
    this.clock += dt;
    const len = this.state === 'swing' ? this.swingTime() : ONE_SHOT[this.state];
    if (len && this.t >= len) { this.state = 'idle'; this.t = 0; }
  }

  // Where everything is this frame. Angles are radians from forward-horizontal, down is +.
  pose() {
    const st = this.state, t = this.t;
    const breath = Math.sin(this.clock * 4);
    const p = { lift: 0, squash: breath * 0.018, lean: 0, arm: -0.35 + breath * 0.06, off: 2.3, step: 0, face: 'ready', headTilt: 0, flash: 0 };
    if (st === 'serve') {
      const q = Math.min(1, t / ONE_SHOT.serve);
      p.off = 2.3 - 3.2 * Math.sin(Math.PI * Math.min(1, q * 1.4)); p.arm = -0.4 - 1.3 * Math.sin(Math.PI * q);
      p.squash = -0.06 * Math.sin(Math.PI * q); p.face = 'grin';
    } else if (st === 'swing') {
      const q = Math.min(1, t / this.swingTime());
      p.arm = -1.9 + 2.6 * easeOut(q); p.lean = 0.2 * Math.sin(Math.PI * q); p.step = 10 * Math.sin(Math.PI * q);
      p.squash = 0.08 * Math.sin(Math.PI * q); p.face = 'shout';
    } else if (st === 'miss') {
      const q = Math.min(1, t / ONE_SHOT.miss);
      p.lean = -0.4 * Math.sin(Math.PI * Math.min(1, q * 1.4)); p.arm = 0.9; p.off = -2.2; p.lift = -14 * Math.sin(Math.PI * Math.min(1, q * 2));
      p.flash = 1 - q; p.face = 'ouch';
    } else if (st === 'win') {
      const j = Math.abs(Math.sin(t * 5.5));
      p.lift = -j * 30; p.squash = j < 0.25 ? 0.1 * (1 - j * 4) : -0.04; p.arm = -0.8; p.off = -2.45; p.face = 'joy'; p.headTilt = Math.sin(t * 5.5) * 0.06;
    } else if (st === 'lose') {
      p.lean = 0.16; p.arm = 1.35; p.off = 1.7; p.squash = 0.1; p.headTilt = 0.14 + Math.sin(t * 2) * 0.03; p.face = 'dizzy';
    } else if (this.clock % 3.4 < 0.12) p.face = 'blink';
    return p;
  }

  draw(ctx, box) {
    const { x, y, scale = 1, facing = 1, shadow = true } = box;
    const L = this.look, p = this.pose();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * scale, scale);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (shadow) {
      ctx.fillStyle = 'rgba(20,8,40,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 3, 46 + p.lift * 0.5, 9, 0, 0, TAU); ctx.fill();
    }
    ctx.translate(0, p.lift);
    ctx.scale(1 + p.squash, 1 - p.squash);

    // feet and legs
    limb(ctx, -12, -26, -16, -8, 15, L.legs); limb(ctx, 10, -26, 14 + p.step, -8, 15, L.legs);
    shoe(ctx, -15, L.shoe); shoe(ctx, 17 + p.step, L.shoe);

    ctx.translate(0, -24);
    ctx.rotate(p.lean);
    // Head parts are drawn around (0, 0) = the middle of the head.
    const atHead = (fn) => { ctx.save(); ctx.translate(2, -70); ctx.rotate(p.headTilt); fn(); ctx.restore(); };
    const sway = Math.sin(this.clock * 2.4) * 2 - p.lean * 22;
    atHead(() => hairBack(ctx, L, sway));
    this.arm(ctx, -15, -27, p.off, 22, L, false);
    // body
    part(ctx, () => { ctx.moveTo(-18, -34); ctx.quadraticCurveTo(0, -42, 18, -34); ctx.quadraticCurveTo(25, -14, 21, 4); ctx.quadraticCurveTo(0, 12, -21, 4); ctx.quadraticCurveTo(-25, -14, -18, -34); }, L.top, L.topDark, -9, 0);
    outfit(ctx, L);
    emblem(ctx, L);
    atHead(() => head(ctx, L, p, sway));
    this.arm(ctx, 15, -27, p.arm, 25, L, true);
    if (p.flash > 0) burst(ctx, 4, -70, 66 + (1 - p.flash) * 22, p.flash);
    if (p.face === 'dizzy') atHead(() => {
      for (let i = 0; i < 3; i++) { const a = this.clock * 3 + i * TAU / 3; star(ctx, Math.cos(a) * 42, -52 + Math.sin(a) * 9, 8, '#ffe14d'); }
    });
    ctx.restore();
  }

  arm(ctx, sx, sy, a, len, L, front) {
    const hx = sx + Math.cos(a) * len, hy = sy + Math.sin(a) * len;
    if (!front && L.kind === 'yoyo') yoyoToy(ctx, hx, hy, this.clock);
    if (front) {
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(a);
      part(ctx, () => ctx.rect(4, -4, 18, 8), '#e0a860', '#b87b38', 0, 4);
      part(ctx, () => ctx.ellipse(36, 0, 18, 20, 0, 0, TAU), this.paddle, 'rgba(0,0,0,0.22)', -7, 0);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(41, -8, 5, 3, 0.5, 0, TAU); ctx.fill();
      ctx.restore();
    }
    limb(ctx, sx, sy, hx, hy, 14, front ? L.top : L.topDark);
    part(ctx, () => ctx.arc(hx, hy, 11.5, 0, TAU), L.glove || L.skin, L.glove ? 'rgba(0,0,0,0.18)' : L.skinDark, -4, -4);
  }
}

// ---- Drawing helpers: everything is an inked shape with one flat shade ------------------------
// The shade covers the shape except a copy of it moved by (dx, dy) the other way.
function part(ctx, path, fill, shade, dx = 0, dy = 0, line = 4.5) {
  ctx.beginPath(); path();
  ctx.fillStyle = fill; ctx.fill();
  if (shade && (dx || dy)) {
    ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.rect(-400, -400, 800, 800);
    ctx.save(); ctx.translate(-dx, -dy); path(); ctx.restore();
    ctx.fillStyle = shade; ctx.fill('evenodd');
    ctx.restore();
    ctx.beginPath(); path();
  }
  ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke();
}
function limb(ctx, x0, y0, x1, y1, w, color) {
  for (const [c, lw] of [[INK, w + 8], [color, w]]) {
    ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
}
function line(ctx, w, color, path) { ctx.beginPath(); path(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); }
function shoe(ctx, x, color) {
  part(ctx, () => { ctx.moveTo(x - 13, 0); ctx.quadraticCurveTo(x - 16, -17, x, -16); ctx.quadraticCurveTo(x + 19, -14, x + 19, 0); ctx.closePath(); }, color, 'rgba(0,0,0,0.2)', 0, -5);
}
function star(ctx, x, y, r, color) {
  part(ctx, () => { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); }, color, null, 0, 0, 2.5);
}
function burst(ctx, x, y, r, alpha) {
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10; line(ctx, 5, i % 2 ? '#fff' : '#ff4d6d', () => { ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.lineTo(x + Math.cos(a) * (r + 13), y + Math.sin(a) * (r + 13)); }); }
  ctx.globalAlpha = 1;
}

// A cut gem, for emblems and for the ones that fly out on a point.
export function drawGem(ctx, x, y, r, color, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.lineJoin = 'round';
  part(ctx, () => { ctx.moveTo(-r * 0.6, -r * 0.7); ctx.lineTo(r * 0.6, -r * 0.7); ctx.lineTo(r, -r * 0.1); ctx.lineTo(0, r); ctx.lineTo(-r, -r * 0.1); ctx.closePath(); }, color, null, 0, 0, Math.max(2, r * 0.26));
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.55); ctx.lineTo(r * 0.1, -r * 0.55); ctx.lineTo(-r * 0.25, -r * 0.1); ctx.lineTo(-r * 0.75, -r * 0.1); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.moveTo(r * 0.3, -r * 0.05); ctx.lineTo(r * 0.9, -r * 0.05); ctx.lineTo(0, r * 0.9); ctx.fill();
  ctx.restore();
}

function yoyoToy(ctx, hx, hy, clock) {
  const drop = 12 + 26 * Math.abs(Math.sin(clock * 2.2));
  line(ctx, 2.5, '#fff', () => { ctx.moveTo(hx, hy); ctx.lineTo(hx - 3, hy + drop); });
  part(ctx, () => ctx.arc(hx - 3, hy + drop, 10, 0, TAU), '#ff5470', 'rgba(0,0,0,0.2)', -4, -4, 3.5);
  part(ctx, () => ctx.arc(hx - 3, hy + drop, 3.5, 0, TAU), '#ffe9a8', null, 0, 0, 2);
}

function outfit(ctx, L) {
  if (L.kind === 'michael' || L.kind === 'yoyo') {          // hoodie: pocket and drawstrings
    line(ctx, 3, L.topDark, () => { ctx.moveTo(-11, 5); ctx.lineTo(-8, -5); ctx.lineTo(12, -5); ctx.lineTo(15, 5); });
  } else if (L.kind === 'ashley') {                          // fighter's jacket with a gold sash
    part(ctx, () => { ctx.moveTo(-22, -4); ctx.quadraticCurveTo(0, 4, 22, -4); ctx.lineTo(21, 5); ctx.quadraticCurveTo(0, 13, -21, 5); ctx.closePath(); }, '#ffd23f', 'rgba(0,0,0,0.18)', 0, -4, 3.5);
  } else if (L.kind === 'bolt') {
    part(ctx, () => { ctx.moveTo(-22, -3); ctx.quadraticCurveTo(0, 5, 22, -3); ctx.lineTo(21, 4); ctx.quadraticCurveTo(0, 12, -21, 4); ctx.closePath(); }, '#e8334a', null, 0, 0, 3.5);
  }
}

function emblem(ctx, L) {
  const c = L.markColor, x = 7, y = -15;
  if (L.mark === 'loop') line(ctx, 3.6, c, () => { ctx.moveTo(x, y); ctx.bezierCurveTo(x + 5, y - 8, x + 13, y - 5, x + 12, y); ctx.bezierCurveTo(x + 13, y + 5, x + 5, y + 8, x, y); ctx.bezierCurveTo(x - 5, y - 8, x - 13, y - 5, x - 12, y); ctx.bezierCurveTo(x - 13, y + 5, x - 5, y + 8, x, y); });
  else if (L.mark === 'gem') drawGem(ctx, x, y - 1, 8, '#52e0ff');
  else if (L.mark === 'bolt') part(ctx, () => { ctx.moveTo(x + 4, y - 10); ctx.lineTo(x - 7, y + 2); ctx.lineTo(x, y + 2); ctx.lineTo(x - 3, y + 10); ctx.lineTo(x + 9, y - 3); ctx.lineTo(x + 2, y - 3); ctx.closePath(); }, c, null, 0, 0, 2);
  else if (L.mark) { ctx.save(); ctx.translate(x, y); ctx.font = '900 20px "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = c; ctx.fillText(L.mark, 0, 0); ctx.restore(); }
}

// ---- Heads ---------------------------------------------------------------------------------
function hairBack(ctx, L, sway) {
  if (L.kind === 'ashley') {                                 // long waves, down past the shoulders
    const w = sway;
    part(ctx, () => {
      ctx.moveTo(-6, -48); ctx.bezierCurveTo(-46, -50, -58, -26, -51, -8);
      ctx.bezierCurveTo(-46, 4, -66, 8, -62 + w * 0.4, 22); ctx.bezierCurveTo(-59 + w * 0.4, 33, -76 + w, 36, -71 + w, 50);
      ctx.bezierCurveTo(-68 + w, 60, -78 + w, 64, -84 + w, 63); ctx.bezierCurveTo(-72 + w, 78, -52 + w, 74, -46 + w, 64);
      ctx.bezierCurveTo(-38, 74, -20, 68, -18, 54); ctx.lineTo(8, 40); ctx.lineTo(34, 34);
      ctx.bezierCurveTo(40, 46, 54, 54, 66 + w * 0.5, 46); ctx.bezierCurveTo(54, 42, 64, 30, 55, 22); ctx.bezierCurveTo(48, 14, 56, 8, 51, 0);
      ctx.bezierCurveTo(54, -34, 28, -50, -6, -48);
    }, L.hair, L.hairDark, 10, 0);
    for (const [x, y] of [[-50, 14], [-38, 24]]) line(ctx, 3, L.shine, () => { ctx.moveTo(x, y); ctx.bezierCurveTo(x + 8, y + 10, x - 14 + w * 0.5, y + 16, x - 8 + w, y + 28); ctx.bezierCurveTo(x - 5 + w, y + 36, x - 14 + w, y + 38, x - 16 + w, y + 42); });
  } else if (L.kind === 'bolt') {                            // lightning spikes
    part(ctx, () => {
      ctx.moveTo(34, -30); ctx.lineTo(42 + sway, -62); ctx.lineTo(18, -48); ctx.lineTo(12 + sway, -84); ctx.lineTo(-8, -50); ctx.lineTo(-32 + sway, -76); ctx.lineTo(-32, -42);
      ctx.lineTo(-66 + sway, -46); ctx.lineTo(-46, -20); ctx.lineTo(-74 + sway, -8); ctx.lineTo(-46, 4); ctx.lineTo(-62 + sway, 26); ctx.lineTo(-28, 22); ctx.closePath();
    }, L.hair, L.hairDark, 8, -8);
    line(ctx, 6, INK, () => { ctx.moveTo(-40, -8); ctx.quadraticCurveTo(-60, -2, -72 + sway * 2, 12); });
    line(ctx, 11, INK, () => { ctx.moveTo(-42, -6); ctx.quadraticCurveTo(-62, 4, -78 + sway * 2, 2); });
    line(ctx, 5, '#e8334a', () => { ctx.moveTo(-42, -6); ctx.quadraticCurveTo(-62, 4, -78 + sway * 2, 2); });
  }
}

function skull(ctx) { ctx.moveTo(-42, -8); ctx.bezierCurveTo(-44, -52, 46, -54, 45, -6); ctx.bezierCurveTo(46, 18, 32, 37, 8, 38); ctx.bezierCurveTo(-22, 38, -41, 22, -42, -8); }

function head(ctx, L, p, sway) {
  if (L.kind === 'robot') { robotHead(ctx, L, p); return; }
  part(ctx, () => skull(ctx), L.skin, L.skinDark, 9, -5);
  // ear, on the side away from the opponent
  if (L.kind !== 'ashley') part(ctx, () => ctx.ellipse(-28, 6, 8, 10, 0, 0, TAU), L.skin, L.skinDark, 4, 0, 4);
  face(ctx, L, p);
  if (L.kind === 'michael') {
    curls(ctx, L);
  } else if (L.kind === 'ashley') {
    // centre parting, with a wave framing each side of the face
    part(ctx, () => {
      ctx.moveTo(14, -50); ctx.bezierCurveTo(-30, -58, -52, -34, -48, 4); ctx.bezierCurveTo(-40, 16, -58, 22, -50 + sway * 0.3, 36); ctx.bezierCurveTo(-46 + sway * 0.3, 46, -54 + sway * 0.4, 52, -58 + sway * 0.4, 52);
      ctx.bezierCurveTo(-42 + sway * 0.4, 62, -28, 48, -33, 36); ctx.bezierCurveTo(-37, 26, -20, 20, -26, 6); ctx.bezierCurveTo(-32, -10, -10, -22, 14, -50);
    }, L.hair, L.hairDark, 9, 0);
    part(ctx, () => { ctx.moveTo(14, -50); ctx.bezierCurveTo(40, -50, 54, -28, 49, 2); ctx.bezierCurveTo(48, 14, 56, 20, 52, 30); ctx.bezierCurveTo(42, 26, 41, 12, 42, 0); ctx.bezierCurveTo(42, -18, 28, -26, 14, -50); }, L.hair, L.hairDark, -5, 0);
    line(ctx, 3.5, L.shine, () => { ctx.moveTo(-8, -44); ctx.bezierCurveTo(-30, -40, -40, -22, -39, -6); });
    part(ctx, () => ctx.arc(-21, 27, 4.5, 0, TAU), '#ffd23f', null, 0, 0, 2.5);
  } else if (L.kind === 'bolt') {
    part(ctx, () => { ctx.moveTo(-44, -18); ctx.quadraticCurveTo(4, -32, 45, -20); ctx.lineTo(46, -9); ctx.quadraticCurveTo(4, -20, -44, -5); ctx.closePath(); }, '#e8334a', '#a81730', 0, -5, 4);
    part(ctx, () => { ctx.moveTo(-44, -18); ctx.lineTo(-46, -40); ctx.lineTo(-24, -54); ctx.lineTo(6, -58); ctx.lineTo(34, -50); ctx.lineTo(46, -22); ctx.lineTo(34, -30); ctx.lineTo(28, -14); ctx.lineTo(14, -30); ctx.lineTo(4, -12); ctx.lineTo(-10, -30); ctx.lineTo(-24, -10); ctx.lineTo(-30, -26); ctx.closePath(); }, L.hair, L.hairDark, 0, -6);
  } else if (L.kind === 'yoyo') {
    part(ctx, () => { ctx.moveTo(-40, -10); ctx.quadraticCurveTo(-24, -4, -22, -18); ctx.quadraticCurveTo(-8, -8, 4, -18); ctx.quadraticCurveTo(20, -8, 30, -18); ctx.quadraticCurveTo(38, -12, 45, -16); ctx.lineTo(40, -36); ctx.lineTo(-38, -36); ctx.closePath(); }, L.hair, L.hairDark, 0, 0, 4);
    part(ctx, () => { ctx.moveTo(-46, -20); ctx.bezierCurveTo(-48, -72, 48, -74, 48, -22); ctx.quadraticCurveTo(2, -36, -46, -20); }, L.top, L.topDark, 10, -4);
    part(ctx, () => { ctx.moveTo(-48, -26); ctx.quadraticCurveTo(2, -44, 50, -28); ctx.lineTo(49, -15); ctx.quadraticCurveTo(2, -30, -47, -12); ctx.closePath(); }, '#eafff1', '#b5e6c8', 0, -5, 4);
    part(ctx, () => ctx.arc(-4, -64, 10, 0, TAU), '#eafff1', '#b5e6c8', 4, -4, 4);
  }
}

// Short curly hair: cropped at the side, loose curls on top with a few falling on the forehead.
const CURLS = [[-32, -33, 9], [-21, -43, 10], [-7, -49, 11], [9, -51, 11], [24, -47, 11], [37, -37, 9], [43, -27, 6.5],
  [-20, -29, 8], [-6, -36, 10], [10, -38, 10], [26, -35, 9], [17, -28, 6.5], [33, -27, 6]];
function curls(ctx, L) {
  part(ctx, () => {
    ctx.moveTo(-31, -1); ctx.lineTo(-42, 2); ctx.bezierCurveTo(-49, -24, -38, -46, -16, -50); ctx.lineTo(30, -46); ctx.lineTo(34, -32);
    ctx.lineTo(-14, -28); ctx.quadraticCurveTo(-22, -24, -23, -8); ctx.closePath();
  }, L.hairDark);
  for (const [grow, color] of [[4.5, INK], [0, L.hairDark]]) {
    ctx.fillStyle = color;
    for (const [x, y, r] of CURLS) { ctx.beginPath(); ctx.arc(x, y, r + grow, 0, TAU); ctx.fill(); }
  }
  for (const [x, y, r] of CURLS) {
    ctx.fillStyle = L.hair; ctx.beginPath(); ctx.arc(x + 1, y - 1.2, r - 1.2, 0, TAU); ctx.fill();
    line(ctx, 2.8, L.hairDark, () => { ctx.arc(x + 1, y, r * 0.5, 0.4, 4.4); });
    line(ctx, 2.2, L.shine, () => { ctx.arc(x + 1, y - 1, r * 0.72, 4.4, 5.8); });
  }
}

function face(ctx, L, p) {
  const f = p.face, ex = [0, 29], ey = -2;
  const girl = L.kind === 'ashley', calm = L.kind === 'yoyo';
  ctx.fillStyle = 'rgba(255,90,90,0.32)';
  ctx.beginPath(); ctx.ellipse(-9, 15, 8, 5, 0, 0, TAU); ctx.ellipse(37, 14, 5, 5, 0, 0, TAU); ctx.fill();
  ex.forEach((x, i) => {
    const w = i ? 7 : 8.5, dir = i ? -1 : 1;
    if (f === 'joy') line(ctx, 5, INK, () => { ctx.moveTo(x - w, ey + 4); ctx.quadraticCurveTo(x, ey - 12, x + w, ey + 4); });
    else if (f === 'blink') line(ctx, 5, INK, () => { ctx.moveTo(x - w, ey + 2); ctx.quadraticCurveTo(x, ey + 7, x + w, ey + 2); });
    else if (f === 'ouch') line(ctx, 5, INK, () => { ctx.moveTo(x - 6 * dir, ey - 8); ctx.lineTo(x + 6 * dir, ey); ctx.lineTo(x - 6 * dir, ey + 8); });
    else if (f === 'dizzy') line(ctx, 4, INK, () => { ctx.moveTo(x - 6, ey - 6); ctx.lineTo(x + 6, ey + 6); ctx.moveTo(x + 6, ey - 6); ctx.lineTo(x - 6, ey + 6); });
    else {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(x, ey, w, 12, 0, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip();
      ctx.fillStyle = L.eye; ctx.beginPath(); ctx.ellipse(x + 2.5, ey + 1, w * 0.78, 10, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(x + 3, ey + 1, w * 0.45, 6.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 0.5, ey - 4, 3, 0, TAU); ctx.fill();
      if (calm) { ctx.fillStyle = L.skin; ctx.fillRect(x - 12, ey - 14, 24, 11); }   // half asleep
      ctx.restore();
      line(ctx, 4.5, INK, () => {
        if (calm) { ctx.moveTo(x - w - 1, ey - 3); ctx.lineTo(x + w + 1, ey - 3); } else { ctx.moveTo(x - w - 1, ey - 5); ctx.quadraticCurveTo(x, ey - 19, x + w + 1, ey - 5); }
        if (girl) { const s = i ? 1 : -1; ctx.moveTo(x + s * w, ey - 7); ctx.lineTo(x + s * (w + 7), ey - 12); ctx.moveTo(x + s * w, ey - 4); ctx.lineTo(x + s * (w + 6), ey - 6); }
      });
    }
    // brows: angry inwards when playing, worried when it goes wrong
    if (!calm && L.kind !== 'bolt') {
      const sad = f === 'ouch' || f === 'dizzy', d = sad ? -3 : f === 'joy' ? 0 : 3;
      line(ctx, girl ? 3.5 : 5.5, L.hairDark, () => { ctx.moveTo(x - 8, ey - 18 - d * dir); ctx.lineTo(x + 8, ey - 18 + d * dir); });
    }
  });
  line(ctx, 3, L.skinDark, () => { ctx.moveTo(18, 8); ctx.lineTo(21, 12); ctx.lineTo(17, 13); });
  const mx = 15, my = 22;
  if (f === 'joy' || f === 'shout' || f === 'grin') {
    const h = f === 'shout' ? 13 : 10;
    part(ctx, () => { ctx.moveTo(mx - 11, my - 3); ctx.quadraticCurveTo(mx, my, mx + 11, my - 3); ctx.quadraticCurveTo(mx + 8, my + h, mx, my + h); ctx.quadraticCurveTo(mx - 8, my + h, mx - 11, my - 3); }, '#a3213c', '#ff8095', 0, -5, 3.5);
  } else if (f === 'ouch' || f === 'dizzy') line(ctx, 4, INK, () => { ctx.moveTo(mx - 9, my + 4); ctx.quadraticCurveTo(mx - 4, my - 3, mx, my + 3); ctx.quadraticCurveTo(mx + 4, my + 8, mx + 9, my + 1); });
  else line(ctx, 4, girl ? '#b5213f' : INK, () => { ctx.moveTo(mx - 8, my); ctx.quadraticCurveTo(mx + 3, my + 8, mx + 10, my - 3); });
}

function robotHead(ctx, L, p) {
  line(ctx, 8, INK, () => { ctx.moveTo(-6, -44); ctx.lineTo(-12, -64); });
  part(ctx, () => ctx.arc(-13, -67, 8, 0, TAU), '#52e0ff', 'rgba(0,0,0,0.2)', 3, -3, 4);
  part(ctx, () => ctx.roundRect(-45, -46, 90, 82, 28), L.skin, L.skinDark, 10, -7);
  part(ctx, () => ctx.ellipse(-34, 0, 11, 16, 0, 0, TAU), L.top, L.topDark, 5, -4, 4);
  part(ctx, () => ctx.roundRect(-18, -24, 64, 42, 17), '#1a1036', '#2c1d57', 0, -14);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.ellipse(-18, -35, 12, 4, -0.25, 0, TAU); ctx.fill();
  const c = '#6cf3ff', f = p.face;
  for (const x of [2, 29]) line(ctx, 6, c, () => {
    if (f === 'joy') { ctx.moveTo(x - 7, 0); ctx.quadraticCurveTo(x, -14, x + 7, 0); }
    else if (f === 'blink') { ctx.moveTo(x - 6, -4); ctx.lineTo(x + 6, -4); }
    else if (f === 'ouch' || f === 'dizzy') { ctx.moveTo(x - 5, -9); ctx.lineTo(x + 5, 2); ctx.moveTo(x + 5, -9); ctx.lineTo(x - 5, 2); }
    else { ctx.moveTo(x, -11); ctx.lineTo(x, 2); }
  });
  line(ctx, 3.5, c, () => { if (f === 'ouch' || f === 'dizzy') { ctx.moveTo(8, 12); ctx.lineTo(22, 12); } else { ctx.moveTo(9, 8); ctx.quadraticCurveTo(15, 14, 22, 8); } });
}

function easeOut(p) { return 1 - (1 - p) * (1 - p); }
