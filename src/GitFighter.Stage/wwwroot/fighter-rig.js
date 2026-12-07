// Fighter rigs. The stage talks to a fighter only through this small interface, which mirrors
// a Rive state machine (step 4 swaps in Rive artboards named in player.json "stage"):
//
//   triggers  serve, swing, miss, win, lose     rig.fire(name)
//   number    speed (0 = slow return, 1 = instant)   rig.setNumber('speed', v)
//   rig.advance(dtSeconds)      move the state machine on
//   rig.draw(ctx, box)          box = { x, y (feet), scale, facing: 1 right | -1 left }
//
// player.json:  "stage": { "riv": "", "artboard": "Zip", "stateMachine": "Fighter" }
// With "riv" empty (today) createRig returns the placeholder drawn in code below. A Rive rig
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
    // Step 4: return new RiveRig(player) here. Until then a named file still gets the placeholder.
    console.warn(`Rive file ${s.riv} for ${player.id} is not wired up yet; using the placeholder.`);
  }
  return new PlaceholderRig(player);
}

const ONE_SHOT = { serve: 0.6, miss: 0.9 };

// A fighter drawn with canvas strokes: head, body, legs, and a paddle arm. Its states follow
// the same inputs a Rive state machine would get.
export class PlaceholderRig {
  constructor(player) {
    this.color = stageColor(player && player.color);
    this.dim = stageColor(player && player.dimColor, '#666666');
    this.label = player ? player.name.toUpperCase() : '?';
    this.state = 'idle';
    this.t = 0;          // time in the current state
    this.clock = 0;      // always running, for idle bob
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

  draw(ctx, box) {
    const { x, y, scale = 1, facing = 1 } = box;
    const st = this.state, t = this.t;
    let lift = Math.sin(this.clock * 3) * 3;          // idle bob
    let lean = 0;                                     // body lean, radians (+ = forward)
    let arm = -0.6;                                   // paddle arm angle from forward-horizontal
    let off = 1.9;                                    // the other arm
    let flash = 0;
    if (st === 'serve') {
      const p = Math.min(1, t / ONE_SHOT.serve);
      off = 1.9 - 2.9 * Math.sin(Math.PI * Math.min(1, p * 1.4));   // toss the ball up
      arm = -0.6 - 1.2 * Math.sin(Math.PI * p);
    } else if (st === 'swing') {
      const p = Math.min(1, t / this.swingTime());
      arm = -1.6 + 2.4 * easeOut(p);
      lean = 0.18 * Math.sin(Math.PI * p);
    } else if (st === 'miss') {
      const p = Math.min(1, t / ONE_SHOT.miss);
      lean = -0.35 * Math.sin(Math.PI * Math.min(1, p * 1.5));
      arm = 1.2; flash = 1 - p;
    } else if (st === 'win') {
      lift = -Math.abs(Math.sin(t * 6)) * 26;
      arm = -2.4; off = -2.4;
    } else if (st === 'lose') {
      lean = 0.45; arm = 1.3; off = 1.4; lift = 6;
    }

    ctx.save();
    ctx.translate(x, y + lift);
    ctx.scale(facing * scale, scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, -lift / scale + 2, 46, 9, 0, 0, Math.PI * 2); ctx.fill();
    // legs
    ctx.strokeStyle = this.dim; ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-6, -58); ctx.lineTo(10, 0); ctx.stroke();
    // body
    ctx.save();
    ctx.translate(-6, -58);
    ctx.rotate(lean);
    ctx.strokeStyle = this.color; ctx.lineWidth = 20;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -62); ctx.stroke();
    // head
    ctx.fillStyle = this.color;
    ctx.beginPath(); ctx.arc(0, -88, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(8, -91, 3.4, 0, Math.PI * 2); ctx.fill();   // eye, facing forward
    if (st === 'lose') { ctx.fillRect(2, -80, 12, 2); }
    // other arm
    ctx.strokeStyle = this.dim; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(0, -54); ctx.lineTo(Math.cos(off) * 34, -54 + Math.sin(off) * 34); ctx.stroke();
    // paddle arm and paddle
    const hx = Math.cos(arm) * 40, hy = -54 + Math.sin(arm) * 40;
    ctx.strokeStyle = this.color; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(0, -54); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy); ctx.rotate(arm);
    ctx.fillStyle = '#d8d8d8'; ctx.fillRect(0, -3, 14, 6);
    ctx.fillStyle = this.color;
    ctx.beginPath(); ctx.ellipse(26, 0, 15, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    if (flash > 0) {
      ctx.strokeStyle = `rgba(255,70,70,${flash})`; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, -88, 27, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }
}

function easeOut(p) { return 1 - (1 - p) * (1 - p); }
