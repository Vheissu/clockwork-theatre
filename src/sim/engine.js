// Deterministic fixed-step physics on one mechanical plane.
//
// Everything that moves is driven from this state: the marble, the hinged
// parts, the bell's swing, the ratchet on the linkage and the moon. Rehearsal
// and performance both read the same world, so the same layout always gives
// the same outcome.

import {
  DT,
  G,
  MARBLE_R,
  MARBLE_MASS,
  MARBLE_INERTIA,
  STAGE,
  STRIKE_MIN_SPEED,
  STRIKE_MIN_GAP,
  MAX_SIM_TIME,
  BELL_SWING_MAX,
} from './constants.js';

const MARBLE_E = 0.3;
const MARBLE_MU = 0.6;
const BELL_K = 220; // stiffness of the bell's mount
const BELL_C = 9; // and its damping
const ROLL_DRAG = 0.12; // viscous rolling resistance while touching wood
const ROLL_CONST = 0.05; // and a small constant one
const REST_SPEED = 0.06;
const QUIET_OMEGA = 0.2;

export function createWorld(machine) {
  const world = {
    machine,
    t: 0,
    step: 0,
    marble: {
      kind: 'free',
      x: machine.marble.x,
      y: machine.marble.y,
      vx: 0,
      vy: 0,
      ang: 0,
      av: 0,
      r: MARBLE_R,
      m: MARBLE_MASS,
      I: MARBLE_INERTIA,
      contact: false,
      quiet: 0,
      fate: 'rolling',
      fateAt: null,
    },
    bodies: machine.bodies.map((b) => ({
      ...b,
      kind: 'hinge',
      th: b.th0,
      om: 0,
      ratchetMax: b.th0,
      tickCount: 0,
      world: b.shapes.map(() => ({ kind: 'seg', ax: 0, ay: 0, bx: 0, by: 0, rad: 0, x: 0, y: 0, r: 0, shape: null })),
    })),
    statics: machine.statics,
    bell: { swing: 0, swingV: 0, clap: 0, clapV: 0, lastStrikeT: -1e9 },
    moon: { rise: 0, raised: false, raisedAt: null },
    thread: machine.thread ? { ...machine.thread, ax: 0, ay: 0, pull: 0, speed: 0 } : null,
    events: [],
    strikes: [],
    touched: [],
    finished: false,
    finishReason: null,
  };
  for (const b of world.bodies) updateShapes(b);
  if (world.thread) updateThread(world, 0);
  return world;
}

function updateShapes(b) {
  const c = Math.cos(b.th);
  const s = Math.sin(b.th);
  for (let i = 0; i < b.shapes.length; i++) {
    const sh = b.shapes[i];
    const ws = b.world[i];
    ws.shape = sh;
    if (sh.kind === 'seg') {
      ws.kind = 'seg';
      ws.ax = b.px + sh.ax * c - sh.ay * s;
      ws.ay = b.py + sh.ax * s + sh.ay * c;
      ws.bx = b.px + sh.bx * c - sh.by * s;
      ws.by = b.py + sh.bx * s + sh.by * c;
      ws.rad = sh.rad;
    } else {
      ws.kind = 'circ';
      ws.x = b.px + sh.cx * c - sh.cy * s;
      ws.y = b.py + sh.cx * s + sh.cy * c;
      ws.r = sh.r;
    }
  }
}

function updateThread(w, dt) {
  const th = w.thread;
  const b = w.bodies.find((x) => x.id === th.bodyId);
  const c = Math.cos(b.th);
  const s = Math.sin(b.th);
  th.ax = b.px + th.lx * c - th.ly * s;
  th.ay = b.py + th.lx * s + th.ly * c;
  const dist = Math.hypot(STAGE.pulley.x - th.ax, STAGE.pulley.y - th.ay);
  const pull = Math.max(0, dist - th.restDist - (th.slack || 0));
  const before = w.moon.rise;
  if (pull > w.moon.rise) w.moon.rise = Math.min(pull, STAGE.moon.maxRise);
  th.pull = pull;
  th.speed = dt > 0 ? (w.moon.rise - before) / dt : 0;
  if (!w.moon.raised && w.moon.rise >= STAGE.moon.raisedRise) {
    w.moon.raised = true;
    w.moon.raisedAt = w.t;
    w.events.push({ t: w.t, type: 'moon-raised' });
  }
}

// --- geometry helpers -------------------------------------------------------

function circleVsSeg(cx, cy, r, ax, ay, bx, by, rad) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 1e-12 ? ((cx - ax) * abx + (cy - ay) * aby) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = ax + abx * t;
  const qy = ay + aby * t;
  const dx = cx - qx;
  const dy = cy - qy;
  const rr = r + rad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  if (d > 1e-9) return { nx: dx / d, ny: dy / d, depth: rr - d, qx, qy };
  const len = Math.sqrt(len2) || 1;
  return { nx: -aby / len, ny: abx / len, depth: rr, qx, qy };
}

function circleVsCirc(cx, cy, r, ox, oy, orad) {
  const dx = cx - ox;
  const dy = cy - oy;
  const rr = r + orad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  if (d > 1e-9) return { nx: dx / d, ny: dy / d, depth: rr - d, qx: ox + (dx / d) * orad, qy: oy + (dy / d) * orad };
  return { nx: 0, ny: 1, depth: rr, qx: ox, qy: oy + orad };
}

// --- impulses ---------------------------------------------------------------

const va = [0, 0];
const vb = [0, 0];

function velAt(o, px, py, out) {
  if (o.kind === 'free') {
    out[0] = o.vx - o.av * (py - o.y);
    out[1] = o.vy + o.av * (px - o.x);
  } else {
    out[0] = -o.om * (py - o.py);
    out[1] = o.om * (px - o.px);
  }
}

function invMassAt(o, px, py, nx, ny) {
  const rx = px - (o.kind === 'free' ? o.x : o.px);
  const ry = py - (o.kind === 'free' ? o.y : o.py);
  const rn = rx * ny - ry * nx;
  return (o.kind === 'free' ? 1 / o.m : 0) + (rn * rn) / o.I;
}

function applyImp(o, px, py, jx, jy) {
  if (o.kind === 'free') {
    o.vx += jx / o.m;
    o.vy += jy / o.m;
    o.av += ((px - o.x) * jy - (py - o.y) * jx) / o.I;
  } else {
    o.om += ((px - o.px) * jy - (py - o.py) * jx) / o.I;
  }
}

// A is the circle's owner (the marble or a hinged body), B is the surface
// owner (null for the fixed stage). n points from the surface into the circle.
// Returns the approach speed along the normal.
function resolveContact(A, B, c, e, mu) {
  if (A.kind === 'free') {
    A.x += c.nx * c.depth;
    A.y += c.ny * c.depth;
  } else {
    const rx = c.qx - A.px;
    const ry = c.qy - A.py;
    const rn = rx * c.ny - ry * c.nx;
    A.th += (c.depth * rn) / (rx * rx + ry * ry + 1e-6);
    A.th = A.th < A.minTh ? A.minTh : A.th > A.maxTh ? A.maxTh : A.th;
  }
  velAt(A, c.qx, c.qy, va);
  if (B) velAt(B, c.qx, c.qy, vb);
  else {
    vb[0] = 0;
    vb[1] = 0;
  }
  const vn = (va[0] - vb[0]) * c.nx + (va[1] - vb[1]) * c.ny;
  if (vn >= 0) return 0;
  const im = invMassAt(A, c.qx, c.qy, c.nx, c.ny) + (B ? invMassAt(B, c.qx, c.qy, c.nx, c.ny) : 0);
  if (im < 1e-9) return 0;
  const j = (-(1 + e) * vn) / im;
  applyImp(A, c.qx, c.qy, c.nx * j, c.ny * j);
  if (B) applyImp(B, c.qx, c.qy, -c.nx * j, -c.ny * j);

  const tx = -c.ny;
  const ty = c.nx;
  velAt(A, c.qx, c.qy, va);
  if (B) velAt(B, c.qx, c.qy, vb);
  else {
    vb[0] = 0;
    vb[1] = 0;
  }
  const vt = (va[0] - vb[0]) * tx + (va[1] - vb[1]) * ty;
  const imT = invMassAt(A, c.qx, c.qy, tx, ty) + (B ? invMassAt(B, c.qx, c.qy, tx, ty) : 0);
  if (imT > 1e-9) {
    let jt = -vt / imT;
    const lim = mu * j;
    if (jt > lim) jt = lim;
    else if (jt < -lim) jt = -lim;
    applyImp(A, c.qx, c.qy, tx * jt, ty * jt);
    if (B) applyImp(B, c.qx, c.qy, -tx * jt, -ty * jt);
  }
  return -vn;
}

function noteTouch(w, partId) {
  if (!partId) return;
  if (!w.touched.includes(partId)) w.touched.push(partId);
}

function bellHit(w, approach, c, source) {
  // The bell is knocked away from whatever struck it.
  w.bell.swingV += -c.nx * approach * 0.9;
  if (approach < 0.25) return;
  const counted = approach >= STRIKE_MIN_SPEED && w.t - w.bell.lastStrikeT >= STRIKE_MIN_GAP;
  if (counted) {
    w.bell.lastStrikeT = w.t;
    w.strikes.push({ t: w.t, speed: approach, source });
  }
  w.events.push({ t: w.t, type: counted ? 'strike' : 'bell-tap', speed: approach, source });
}

function collide(w) {
  const m = w.marble;
  m.contact = false;
  let rollingOn = false;

  for (const s of w.statics) {
    const c =
      s.kind === 'seg'
        ? circleVsSeg(m.x, m.y, m.r, s.ax, s.ay, s.bx, s.by, s.rad)
        : circleVsCirc(m.x, m.y, m.r, s.x, s.y, s.r);
    if (!c) continue;
    m.contact = true;
    rollingOn = true;
    noteTouch(w, s.partId);
    const approach = resolveContact(m, null, c, s.e ?? MARBLE_E, s.mu ?? MARBLE_MU);
    if (s.isBell) bellHit(w, approach, c, 'marble');
    else if (approach > 0.9) w.events.push({ t: w.t, type: 'knock', speed: approach, partId: s.partId });
  }

  for (const b of w.bodies) {
    for (const ws of b.world) {
      const c =
        ws.kind === 'seg'
          ? circleVsSeg(m.x, m.y, m.r, ws.ax, ws.ay, ws.bx, ws.by, ws.rad)
          : circleVsCirc(m.x, m.y, m.r, ws.x, ws.y, ws.r);
      if (!c) continue;
      m.contact = true;
      rollingOn = true;
      noteTouch(w, b.partId);
      const approach = resolveContact(m, b, c, ws.shape.e ?? MARBLE_E, ws.shape.mu ?? MARBLE_MU);
      if (approach > 0.9) w.events.push({ t: w.t, type: 'knock', speed: approach, partId: b.partId });
    }
  }

  // Hinged hammers and mallets against the fixed stage and the bell.
  for (const b of w.bodies) {
    for (const ws of b.world) {
      if (ws.kind !== 'circ') continue;
      for (const s of w.statics) {
        const c =
          s.kind === 'seg'
            ? circleVsSeg(ws.x, ws.y, ws.r, s.ax, s.ay, s.bx, s.by, s.rad)
            : circleVsCirc(ws.x, ws.y, ws.r, s.x, s.y, s.r);
        if (!c) continue;
        const approach = resolveContact(b, null, c, s.eBody ?? s.e ?? 0.2, 0.3);
        if (s.isBell) bellHit(w, approach, c, b.partId);
      }
    }
  }

  // Hammer against hammer, mallet against hammer, and so on.
  for (let i = 0; i < w.bodies.length; i++) {
    for (let j = i + 1; j < w.bodies.length; j++) {
      const A = w.bodies[i];
      const B = w.bodies[j];
      for (const wa of A.world) {
        if (wa.kind !== 'circ') continue;
        for (const wb of B.world) {
          if (wb.kind !== 'circ') continue;
          const c = circleVsCirc(wa.x, wa.y, wa.r, wb.x, wb.y, wb.r);
          if (!c) continue;
          const approach = resolveContact(A, B, c, 0.2, 0.3);
          if (approach > 0.6) w.events.push({ t: w.t, type: 'knock', speed: approach, partId: A.partId });
        }
      }
    }
  }

  if (rollingOn && m.contact) {
    // Rolling resistance: the marble keeps turning with the surface.
    const sp = Math.hypot(m.vx, m.vy);
    if (sp > 1e-6) {
      const drop = (ROLL_DRAG * sp + ROLL_CONST) * DT;
      const k = Math.max(0, 1 - drop / sp);
      m.vx *= k;
      m.vy *= k;
      m.av *= k;
    }
  }
}

function stepBell(w) {
  const b = w.bell;
  // The bell hangs on a stiff mount: it shivers when struck and settles fast,
  // so the next hammer always meets it in the same place.
  const acc = -BELL_K * b.swing - BELL_C * b.swingV;
  b.swingV += acc * DT;
  b.swing += b.swingV * DT;
  if (b.swing < -BELL_SWING_MAX) {
    b.swing = -BELL_SWING_MAX;
    if (b.swingV < 0) b.swingV = 0;
  } else if (b.swing > BELL_SWING_MAX) {
    b.swing = BELL_SWING_MAX;
    if (b.swingV > 0) b.swingV = 0;
  }
  // The clapper is a short pendulum inside the bell.
  const rel = b.clap - b.swing;
  b.clapV += (-(G / 0.32) * Math.sin(rel) - 1.6 * (b.clapV - b.swingV) - acc * 0.5) * DT;
  b.clap += b.clapV * DT;
  const lim = 0.55;
  if (b.clap > lim) {
    b.clap = lim;
    if (b.clapV > 0) b.clapV *= -0.3;
  } else if (b.clap < -lim) {
    b.clap = -lim;
    if (b.clapV < 0) b.clapV *= -0.3;
  }
}

export function stepWorld(w) {
  if (w.finished) return;
  const m = w.marble;
  w.step += 1;
  w.t = w.step * DT;

  m.vy -= G * DT;

  for (const b of w.bodies) {
    const c = Math.cos(b.th);
    const s = Math.sin(b.th);
    const rx = b.comx * c - b.comy * s;
    b.om += ((-b.m * G * rx) / b.I) * DT;
    if (b.spring) b.om += ((-b.spring * (b.th - b.th0)) / b.I) * DT;
    b.om *= 1 - b.damp * DT;
    b.th += b.om * DT;
    if (b.th < b.minTh) {
      b.th = b.minTh;
      if (b.om < 0) b.om = -b.om * b.limitE;
    } else if (b.th > b.maxTh) {
      b.th = b.maxTh;
      if (b.om > 0) b.om = -b.om * b.limitE;
    }
    if (b.ratchet) {
      if (b.th < b.ratchetMax) {
        b.th = b.ratchetMax;
        if (b.om < 0) b.om = 0;
      } else if (b.th > b.ratchetMax) {
        b.ratchetMax = b.th;
        const want = Math.floor((b.ratchetMax - b.th0) / b.ratchet.step);
        while (b.tickCount < want) {
          b.tickCount += 1;
          w.events.push({ t: w.t, type: 'tick', partId: b.partId });
        }
      }
    }
    updateShapes(b);
  }

  m.x += m.vx * DT;
  m.y += m.vy * DT;
  m.ang += m.av * DT;

  collide(w);
  stepBell(w);
  if (w.thread) updateThread(w, DT);

  // Where did the marble end up?
  const speed = Math.hypot(m.vx, m.vy);
  if (speed < REST_SPEED && m.contact) m.quiet += DT;
  else m.quiet = 0;

  // A marble wedged between two parts can jitter forever, so we also watch
  // for it going nowhere.
  if (!m.anchor || Math.hypot(m.x - m.anchor.x, m.y - m.anchor.y) > 0.06) {
    m.anchor = { x: m.x, y: m.y, t: w.t };
  }
  const still = w.t - m.anchor.t;

  if (m.fate === 'rolling') {
    if (m.y < -4 || m.x < STAGE.xMin - 1 || m.x > STAGE.xMax + 1) {
      m.fate = 'lost';
      m.fateAt = w.t;
      w.events.push({ t: w.t, type: 'marble-lost' });
    } else if (m.quiet > 0.5 || (still > 0.7 && m.contact)) {
      m.fate = w.machine.catchBox && inBox(m, w.machine.catchBox) ? 'caught' : 'stopped';
      m.fateAt = w.t;
      w.events.push({ t: w.t, type: m.fate === 'caught' ? 'marble-caught' : 'marble-stopped', x: m.x, y: m.y });
    }
  }

  if (m.fate !== 'rolling') {
    let calm = true;
    for (const b of w.bodies) if (Math.abs(b.om) > QUIET_OMEGA) calm = false;
    const settled = calm || w.t - m.fateAt > 1.6;
    const moonDone = !w.thread || w.moon.raised || m.fate !== 'caught';
    if (settled && moonDone && (m.quiet > 0.5 || still > 0.7)) {
      w.finished = true;
      w.finishReason = m.fate;
    }
  }
  if (!w.finished && w.t >= MAX_SIM_TIME) {
    w.finished = true;
    w.finishReason = 'timeout';
  }
}

function inBox(m, box) {
  return m.x > box.x0 && m.x < box.x1 && m.y > box.y0 && m.y < box.y1;
}

// Run a whole rehearsal and return the finished world.
export function runToEnd(machine, maxTime = MAX_SIM_TIME) {
  const w = createWorld(machine);
  const limit = Math.round(maxTime / DT);
  while (!w.finished && w.step < limit) stepWorld(w);
  return w;
}
