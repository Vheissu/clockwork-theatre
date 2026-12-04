// The inventory of reusable parts, the rules for placing them, and the
// compiler that turns a layout into a machine the engine can run.

import { STAGE, STRIKER_SLOTS, MALLET_R, MALLET_GAP, MARBLE_R } from './constants.js';

export const PART_TYPES = ['ramp', 'stop', 'lever', 'striker', 'linkage'];

export const PART_LABELS = {
  ramp: 'Ramp',
  stop: 'Stop',
  lever: 'Lever',
  striker: 'Striker',
  linkage: 'Pulley linkage',
};

export const DEFAULT_INVENTORY = { ramp: 2, stop: 2, lever: 2, striker: 2, linkage: 1 };

// Limits a layout has to stay inside. These are the "legal placement rules"
// handed to the model along with the cue.
export const RULES = {
  xMin: -7.7,
  xMax: 7.7,
  ramp: { runMin: 1.4, runMax: 6.5, dropMin: 0.35, dropMax: 3.4, yMin: 0.7, yMax: 4.3 },
  stop: { heightMin: 0.4, heightMax: 1.6, baseMin: 0, baseMax: 2.2 },
  lever: { lengthMin: 1.6, lengthMax: 3.2, yMin: 0.5, yMax: 4.2, tiltMax: 0.45 },
  clear: 0.18,
};

const seg = (ax, ay, bx, by, rad, partId, extra) => ({ kind: 'seg', ax, ay, bx, by, rad, partId, ...extra });

// --- part builders ----------------------------------------------------------

export function rampGeometry(p) {
  const dir = p.dir === 'left' ? -1 : 1;
  const top = { x: p.x, y: p.y };
  const bottom = { x: p.x + dir * p.run, y: p.y - p.drop };
  return { top, bottom, dir };
}

export function strikerGeometry(slotName) {
  const slot = STRIKER_SLOTS[slotName];
  return {
    slot: slotName,
    pivot: { x: slot.pivotX, y: slot.pivotY },
    armMin: slot.armMin,
    armMax: slot.armMax,
    mallet: { x: slot.pivotX + slot.mallet.x, y: slot.pivotY + slot.mallet.y },
    malletLocal: slot.mallet,
    zone: slot.zone,
  };
}

export function leverGeometry(p) {
  const dir = p.dir === 'left' ? -1 : 1;
  const tilt = Math.abs(p.tilt ?? 0.2) * (dir === 1 ? -1 : 1); // the low end is on the dir side
  const len = p.length;
  return { pivot: { x: p.x, y: p.y }, length: len, tilt, dir };
}

export function stopGeometry(p) {
  const w = 0.4;
  const base = p.base ?? 0;
  return { x: p.x, base, top: base + p.height, halfWidth: w / 2 };
}

function pointMass(list, m, x, y, selfI = 0) {
  list.push({ m, x, y, selfI });
}

function massProps(list) {
  let m = 0;
  let cx = 0;
  let cy = 0;
  for (const p of list) {
    m += p.m;
    cx += p.m * p.x;
    cy += p.m * p.y;
  }
  cx /= m;
  cy /= m;
  let I = 0;
  for (const p of list) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    I += p.m * (dx * dx + dy * dy) + p.selfI;
  }
  // shift to the pivot
  I += m * (cx * cx + cy * cy);
  return { m, comx: cx, comy: cy, I };
}

function buildStriker(part, out) {
  const g = strikerGeometry(part.slot);
  const len = g.armMax - g.armMin;
  const mid = (g.armMax + g.armMin) / 2;
  const masses = [];
  pointMass(masses, 0.3, mid, 0, 0.3 * (len * len) / 12);
  pointMass(masses, 0.2, g.malletLocal.x, g.malletLocal.y, 0.2 * MALLET_R * MALLET_R * 0.5);
  const props = massProps(masses);
  // A brass counterweight under the pivot brings the see-saw back to level.
  props.comx = 0;
  props.comy = -0.35;
  props.m = 0.5;
  out.bodies.push({
    id: part.id,
    partId: part.id,
    type: 'striker',
    px: g.pivot.x,
    py: g.pivot.y,
    th0: 0,
    minTh: -0.4,
    maxTh: 0.4,
    limitE: 0.1,
    damp: 1.6,
    ...props,
    shapes: [
      { kind: 'seg', ax: g.armMin, ay: 0, bx: g.armMax, by: 0, rad: 0.07, e: 0.22, mu: 0.6, tag: 'arm' },
      { kind: 'circ', cx: g.malletLocal.x, cy: g.malletLocal.y, r: MALLET_R, e: 0.15, mu: 0.3, tag: 'mallet' },
    ],
  });
  out.visuals.push({ id: part.id, type: 'striker', geometry: g });
}

function buildLever(part, out) {
  const g = leverGeometry(part);
  const half = g.length / 2;
  const comR = 0.35;
  out.bodies.push({
    id: part.id,
    partId: part.id,
    type: 'lever',
    px: g.pivot.x,
    py: g.pivot.y,
    th0: g.tilt,
    minTh: g.tilt - 0.34,
    maxTh: g.tilt + 0.34,
    limitE: 0.15,
    damp: 2.4,
    spring: 90, // a torsion spring keeps the plank near its rest angle
    m: 0.5,
    comx: -comR * Math.sin(g.tilt),
    comy: -comR * Math.cos(g.tilt),
    I: (0.5 * g.length * g.length) / 12 + 0.5 * comR * comR,
    shapes: [
      { kind: 'seg', ax: -half, ay: 0, bx: half, by: 0, rad: 0.07, e: 0.25, mu: 0.6 },
    ],
  });
  out.visuals.push({ id: part.id, type: 'lever', geometry: g });
}

function buildLinkage(part, out) {
  const c = STAGE.crank;
  const armLen = c.armLen;
  out.bodies.push({
    id: part.id,
    partId: part.id,
    type: 'linkage',
    px: c.x,
    py: c.y,
    th0: 0,
    minTh: 0,
    maxTh: c.maxAngle,
    limitE: 0,
    damp: 13, // a governor on the pulley keeps the moon's rise unhurried
    ratchet: { step: 0.045 },
    m: 0.8,
    comx: 0.15,
    comy: 0.9,
    I: 1.3,
    shapes: [
      { kind: 'seg', ax: 0, ay: 0, bx: -0.22, by: -0.62, rad: 0.05, e: 0.2, mu: 0.4 },
      { kind: 'seg', ax: -1.42, ay: -0.75, bx: -0.2, by: -0.75, rad: 0.04, e: 0.2, mu: 0.6, tag: 'bucket' },
      { kind: 'seg', ax: -1.42, ay: -0.75, bx: -1.42, by: -0.3, rad: 0.04, e: 0.2, mu: 0.4, tag: 'bucket' },
      { kind: 'seg', ax: -0.2, ay: -0.75, bx: -0.2, by: -0.3, rad: 0.04, e: 0.2, mu: 0.4, tag: 'bucket' },
      { kind: 'seg', ax: 0, ay: 0, bx: 0, by: armLen, rad: 0.05, e: 0.2, mu: 0.4, tag: 'arm' },
    ],
  });
  const restDist = Math.hypot(STAGE.pulley.x - c.x, STAGE.pulley.y - (c.y + armLen));
  out.thread = { bodyId: part.id, lx: 0, ly: armLen, restDist, slack: c.slack };
  out.catchBox = { x0: STAGE.well.x0, x1: STAGE.well.x1, y0: -STAGE.well.depth, y1: 0.25 };
  out.visuals.push({ id: part.id, type: 'linkage', geometry: { pivot: { x: c.x, y: c.y }, armLen } });
}

function buildRamp(part, out) {
  const g = rampGeometry(part);
  out.statics.push(seg(g.top.x, g.top.y, g.bottom.x, g.bottom.y, 0.07, part.id, { e: 0.28, mu: 0.6 }));
  out.visuals.push({ id: part.id, type: 'ramp', geometry: g });
}

function buildStop(part, out) {
  const g = stopGeometry(part);
  const x0 = g.x - g.halfWidth;
  const x1 = g.x + g.halfWidth;
  out.statics.push(seg(x0, g.base, x0, g.top, 0.03, part.id, { e: 0.45, mu: 0.4 }));
  out.statics.push(seg(x0, g.top, x1, g.top, 0.03, part.id, { e: 0.45, mu: 0.4 }));
  out.statics.push(seg(x1, g.top, x1, g.base, 0.03, part.id, { e: 0.45, mu: 0.4 }));
  out.visuals.push({ id: part.id, type: 'stop', geometry: g });
}

// Where the marble sits when a layout says it starts on a part.
export function marbleStartOn(part) {
  if (part.type === 'ramp') {
    const g = rampGeometry(part);
    const dx = g.bottom.x - g.top.x;
    const dy = g.bottom.y - g.top.y;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    // outward normal (pointing up)
    const nx = -uy * g.dir;
    const ny = ux * g.dir;
    const along = Math.min(0.45, len * 0.25);
    const off = MARBLE_R + 0.07;
    return {
      x: g.top.x + ux * along + nx * off,
      y: g.top.y + uy * along + ny * off,
    };
  }
  if (part.type === 'lever') {
    const g = leverGeometry(part);
    const half = g.length / 2 - 0.38;
    // the high end is the side away from dir
    const end = -g.dir;
    const c = Math.cos(g.tilt);
    const s = Math.sin(g.tilt);
    const lx = end * half;
    const ly = MARBLE_R + 0.07;
    return { x: g.pivot.x + lx * c - ly * s, y: g.pivot.y + lx * s + ly * c };
  }
  return null;
}

// --- compiling --------------------------------------------------------------

export function compileLayout(layout) {
  const out = { statics: [], bodies: [], visuals: [], thread: null, catchBox: null, marble: null, layout };
  const { well, bell } = STAGE;
  out.statics.push(
    seg(STAGE.xMin, 0, well.x0, 0, 0, 'stage', { e: 0.28, mu: 0.6 }),
    seg(well.x1, 0, STAGE.xMax, 0, 0, 'stage', { e: 0.28, mu: 0.6 }),
    seg(well.x0, 0, well.x0, -well.depth, 0, 'stage', { e: 0.2, mu: 0.4 }),
    seg(well.x0, -well.depth, well.x1, -well.depth, 0, 'stage', { e: 0.2, mu: 0.4 }),
    seg(well.x1, -well.depth, well.x1, 0, 0, 'stage', { e: 0.2, mu: 0.4 }),
    seg(STAGE.xMin, 0, STAGE.xMin, STAGE.ceilY, 0, 'stage', { e: 0.3, mu: 0.3 }),
    seg(STAGE.xMax, 0, STAGE.xMax, STAGE.ceilY, 0, 'stage', { e: 0.3, mu: 0.3 }),
    { kind: 'circ', x: bell.x, y: bell.y, r: bell.r, partId: 'bell', isBell: true, e: 0.42, eBody: 0.12, mu: 0.3 },
  );
  for (const part of layout.parts) {
    if (part.type === 'ramp') buildRamp(part, out);
    else if (part.type === 'stop') buildStop(part, out);
    else if (part.type === 'lever') buildLever(part, out);
    else if (part.type === 'striker') buildStriker(part, out);
    else if (part.type === 'linkage') buildLinkage(part, out);
  }
  const host = layout.parts.find((p) => p.id === layout.marble?.on);
  out.marble = host ? marbleStartOn(host) : null;
  return out;
}

// --- validation -------------------------------------------------------------

function segPointDist(ax, ay, bx, by, px, py) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 1e-12 ? ((px - ax) * abx + (py - ay) * aby) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

function segSegDist(a, b) {
  // sample-based: good enough for the placement rules and cheap to reason about
  let best = Infinity;
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = a.ax + (a.bx - a.ax) * t;
    const py = a.ay + (a.by - a.ay) * t;
    best = Math.min(best, segPointDist(b.ax, b.ay, b.bx, b.by, px, py));
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = b.ax + (b.bx - b.ax) * t;
    const py = b.ay + (b.by - b.ay) * t;
    best = Math.min(best, segPointDist(a.ax, a.ay, a.bx, a.by, px, py));
  }
  return best;
}

function partSegments(part) {
  if (part.type === 'ramp') {
    const g = rampGeometry(part);
    return [{ ax: g.top.x, ay: g.top.y, bx: g.bottom.x, by: g.bottom.y }];
  }
  if (part.type === 'stop') {
    const g = stopGeometry(part);
    return [
      { ax: g.x - g.halfWidth, ay: g.base, bx: g.x - g.halfWidth, by: g.top },
      { ax: g.x - g.halfWidth, ay: g.top, bx: g.x + g.halfWidth, by: g.top },
      { ax: g.x + g.halfWidth, ay: g.top, bx: g.x + g.halfWidth, by: g.base },
    ];
  }
  if (part.type === 'lever') {
    const g = leverGeometry(part);
    const half = g.length / 2;
    const c = Math.cos(g.tilt);
    const s = Math.sin(g.tilt);
    return [
      {
        ax: g.pivot.x - half * c,
        ay: g.pivot.y - half * s,
        bx: g.pivot.x + half * c,
        by: g.pivot.y + half * s,
      },
    ];
  }
  if (part.type === 'striker') {
    const g = strikerGeometry(part.slot);
    return [
      { ax: g.pivot.x + g.armMin, ay: g.pivot.y, bx: g.pivot.x + g.armMax, by: g.pivot.y },
      { ax: g.mallet.x, ay: g.mallet.y - MALLET_R, bx: g.mallet.x, by: g.mallet.y + MALLET_R },
    ];
  }
  if (part.type === 'linkage') {
    const c = STAGE.crank;
    return [
      { ax: c.x, ay: c.y, bx: c.x, by: c.y + c.armLen },
      { ax: c.x - 1.42, ay: c.y - 0.75, bx: c.x - 0.2, by: c.y - 0.75 },
    ];
  }
  return [];
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);

export function validateLayout(layout, inventory = DEFAULT_INVENTORY) {
  const errors = [];
  if (!layout || typeof layout !== 'object') return { ok: false, errors: ['The layout must be an object.'] };
  if (!Array.isArray(layout.parts)) return { ok: false, errors: ['The layout needs a parts array.'] };
  if (!layout.marble || typeof layout.marble.on !== 'string') {
    errors.push('The layout needs marble.on, the id of the ramp or lever the marble starts on.');
  }

  const ids = new Set();
  const counts = {};
  const slots = new Set();
  const segsByPart = [];
  const { well, bell } = STAGE;

  for (const p of layout.parts) {
    if (!p || typeof p !== 'object') {
      errors.push('Every part must be an object.');
      continue;
    }
    if (typeof p.id !== 'string' || !p.id.trim()) {
      errors.push('Every part needs a string id.');
      continue;
    }
    if (ids.has(p.id)) errors.push(`Part id "${p.id}" is used twice.`);
    ids.add(p.id);
    if (!PART_TYPES.includes(p.type)) {
      errors.push(`"${p.id}" has unknown type "${p.type}".`);
      continue;
    }
    counts[p.type] = (counts[p.type] || 0) + 1;

    if (p.type === 'ramp') {
      const r = RULES.ramp;
      if (!num(p.x) || !num(p.y) || !num(p.run) || !num(p.drop)) errors.push(`Ramp "${p.id}" needs x, y, run and drop numbers.`);
      else {
        if (p.run < r.runMin || p.run > r.runMax) errors.push(`Ramp "${p.id}" run must be ${r.runMin}-${r.runMax}.`);
        if (p.drop < r.dropMin || p.drop > r.dropMax) errors.push(`Ramp "${p.id}" drop must be ${r.dropMin}-${r.dropMax}.`);
        if (p.y < r.yMin || p.y > r.yMax) errors.push(`Ramp "${p.id}" top must sit between y=${r.yMin} and y=${r.yMax}.`);
        if (p.drop >= p.y - 0.02) errors.push(`Ramp "${p.id}" would run into the floor; keep the low end above y=0.02.`);
        if (p.dir !== 'left' && p.dir !== 'right') errors.push(`Ramp "${p.id}" dir must be "right" or "left".`);
      }
    } else if (p.type === 'stop') {
      const r = RULES.stop;
      if (!num(p.x) || !num(p.height)) errors.push(`Stop "${p.id}" needs x and height numbers.`);
      else {
        if (p.height < r.heightMin || p.height > r.heightMax) errors.push(`Stop "${p.id}" height must be ${r.heightMin}-${r.heightMax}.`);
        const base = p.base ?? 0;
        if (base < r.baseMin || base > r.baseMax) errors.push(`Stop "${p.id}" base must be ${r.baseMin}-${r.baseMax}.`);
      }
    } else if (p.type === 'lever') {
      const r = RULES.lever;
      if (!num(p.x) || !num(p.y) || !num(p.length)) errors.push(`Lever "${p.id}" needs x, y and length numbers.`);
      else {
        if (p.length < r.lengthMin || p.length > r.lengthMax) errors.push(`Lever "${p.id}" length must be ${r.lengthMin}-${r.lengthMax}.`);
        if (p.y < r.yMin || p.y > r.yMax) errors.push(`Lever "${p.id}" pivot must sit between y=${r.yMin} and y=${r.yMax}.`);
        const tilt = p.tilt ?? 0.2;
        if (!num(tilt) || Math.abs(tilt) > r.tiltMax || Math.abs(tilt) < 0.05) errors.push(`Lever "${p.id}" tilt must be between 0.05 and ${r.tiltMax} radians.`);
        if (p.dir !== 'left' && p.dir !== 'right') errors.push(`Lever "${p.id}" dir must be "right" or "left": the side its low end is on.`);
      }
    } else if (p.type === 'striker') {
      if (!STRIKER_SLOTS[p.slot]) errors.push(`Striker "${p.id}" slot must be one of ${Object.keys(STRIKER_SLOTS).join(', ')}.`);
      else if (slots.has(p.slot)) errors.push(`Two strikers are placed in the ${p.slot} slot.`);
      else slots.add(p.slot);
    }

    if (errors.length === 0 || errors.every((e) => !e.includes(`"${p.id}"`))) {
      const segs = partSegments(p);
      segsByPart.push({ id: p.id, type: p.type, segs });
      for (const s of segs) {
        for (const [x, y] of [
          [s.ax, s.ay],
          [s.bx, s.by],
        ]) {
          if (x < RULES.xMin || x > RULES.xMax) errors.push(`"${p.id}" reaches x=${x.toFixed(2)}, outside the stage opening.`);
          if (y > STAGE.valanceY - 0.05) errors.push(`"${p.id}" would hide behind the valance; keep it below y=${STAGE.valanceY}.`);
        }
        if (p.type !== 'striker') {
          const d = segPointDist(s.ax, s.ay, s.bx, s.by, bell.x, bell.y);
          if (d < bell.r + 0.12) errors.push(`"${p.id}" is inside the bell.`);
        }
        const inWellX = Math.max(s.ax, s.bx) > well.x0 - 0.15 && Math.min(s.ax, s.bx) < well.x1 + 0.15;
        if (inWellX && Math.min(s.ay, s.by) < 0.3 && p.type !== 'linkage') {
          errors.push(`"${p.id}" blocks the catch well; keep it clear of x ${well.x0}-${well.x1}.`);
        }
      }
    }
  }

  for (const [type, n] of Object.entries(counts)) {
    const have = inventory[type] ?? 0;
    if (n > have) errors.push(`${n} ${type} part${n > 1 ? 's' : ''} placed but only ${have} left in the drawer.`);
  }

  for (let i = 0; i < segsByPart.length; i++) {
    for (let j = i + 1; j < segsByPart.length; j++) {
      const A = segsByPart[i];
      const B = segsByPart[j];
      let best = Infinity;
      for (const a of A.segs) for (const b of B.segs) best = Math.min(best, segSegDist(a, b));
      if (best < RULES.clear) errors.push(`"${A.id}" and "${B.id}" overlap; keep ${RULES.clear} between parts.`);
    }
  }

  if (layout.marble && typeof layout.marble.on === 'string') {
    const host = layout.parts.find((p) => p && p.id === layout.marble.on);
    if (!host) errors.push(`The marble starts on "${layout.marble.on}", which is not in the layout.`);
    else if (host.type !== 'ramp' && host.type !== 'lever') errors.push(`The marble can only start on a ramp or a lever, not a ${host.type}.`);
    else if (errors.length === 0) {
      const start = marbleStartOn(host);
      for (const other of segsByPart) {
        if (other.id === host.id) continue;
        for (const s of other.segs) {
          if (segPointDist(s.ax, s.ay, s.bx, s.by, start.x, start.y) < MARBLE_R + 0.05) {
            errors.push(`The marble would start inside "${other.id}".`);
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}
