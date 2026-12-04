// Every surface in the theatre is painted here, on a canvas, at start-up.
// No image files: the wood grain, the worn paint, the card and the paper are
// all drawn from a seeded random number generator so they look the same on
// every visit.

import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finish(c, { repeat = [1, 1], srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Long streaky grain. `along` is the direction the grain runs.
export function woodTexture({ base, dark, light, seed = 1, w = 512, h = 512, lines = 90, repeat = [1, 1] }) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < lines; i++) {
    const y = r() * h;
    const thick = 0.6 + r() * 2.6;
    g.strokeStyle = r() > 0.45 ? rgba(dark, 0.05 + r() * 0.16) : rgba(light, 0.05 + r() * 0.14);
    g.lineWidth = thick;
    g.beginPath();
    let yy = y;
    g.moveTo(0, yy);
    const drift = (r() - 0.5) * 14;
    for (let x = 0; x <= w; x += 32) {
      yy += (r() - 0.5) * 2.2;
      g.lineTo(x, y + Math.sin((x / w) * Math.PI * 2) * drift + (yy - y));
    }
    g.stroke();
  }
  // a couple of knots
  for (let i = 0; i < 2; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 5 + r() * 9;
    for (let k = 4; k > 0; k--) {
      g.strokeStyle = rgba(dark, 0.12 + 0.05 * k);
      g.lineWidth = 1.1;
      g.beginPath();
      g.ellipse(x, y, rad * k * 0.5, rad * k * 0.3, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  // fine speckle so it does not look airbrushed
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() > 0.5 ? rgba(dark, 0.05) : rgba(light, 0.05);
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1);
  }
  return finish(c, { repeat });
}

// Old paint: a flat colour with rubbed edges, scuffs and a little grime.
export function paintTexture({ base, dark, light, seed = 7, w = 512, h = 512, wear = 0.5, repeat = [1, 1] }) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = r() > 0.5 ? rgba(dark, 0.06 + r() * 0.08) : rgba(light, 0.03 + r() * 0.05);
    const x = r() * w;
    const y = r() * h;
    g.beginPath();
    g.ellipse(x, y, 20 + r() * 90, 8 + r() * 40, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // brush marks along the length
  for (let i = 0; i < 140; i++) {
    g.strokeStyle = rgba(dark, 0.04 + r() * 0.06);
    g.lineWidth = 0.8 + r() * 1.6;
    const y = r() * h;
    g.beginPath();
    g.moveTo(r() * w * 0.4, y);
    g.lineTo(r() * w * 0.6 + w * 0.4, y + (r() - 0.5) * 5);
    g.stroke();
  }
  // rubbed patches where the wood shows through
  const rubs = Math.round(26 * wear);
  for (let i = 0; i < rubs; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 4 + r() * 16;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, rgba(light, 0.5));
    grad.addColorStop(1, rgba(light, 0));
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(x, y, rad * 1.8, rad, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = rgba(dark, 0.05);
    g.fillRect(r() * w, r() * h, 1, 1);
  }
  return finish(c, { repeat });
}

// Card and paper: a flat tone with fibres, flecks and a soft tooth.
export function cardTexture({ base, fleck, seed = 3, w = 512, h = 512, fibres = 500, repeat = [1, 1], tone = 0.06 }) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = r() > 0.5 ? rgba(fleck, 0.03 + r() * tone) : 'rgba(255,255,255,0.03)';
    g.beginPath();
    g.ellipse(r() * w, r() * h, 30 + r() * 120, 20 + r() * 80, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < fibres; i++) {
    g.strokeStyle = r() > 0.5 ? rgba(fleck, 0.05 + r() * 0.1) : 'rgba(255,255,255,0.06)';
    g.lineWidth = 0.6 + r() * 0.8;
    const x = r() * w;
    const y = r() * h;
    const a = r() * Math.PI * 2;
    const len = 3 + r() * 12;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  return finish(c, { repeat });
}

// The wave sheets: midnight blue card with chalky off-white brushed along the
// crest. `profile(x)` returns the crest height in 0..1 for a given u.
export function waveTexture({ profile, seed = 11, w = 1024, h = 256, crest = '#e9e2d0', body = '#16233f', deep = '#0d1730' }) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = body;
  g.fillRect(0, 0, w, h);
  // brushy body, darker towards the bottom
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(30,48,86,0.35)');
  grad.addColorStop(1, rgba(deep, 0.85));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) {
    g.strokeStyle = r() > 0.5 ? 'rgba(60,84,130,0.10)' : 'rgba(8,14,30,0.12)';
    g.lineWidth = 1 + r() * 2.5;
    const y = r() * h;
    const x = r() * w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 20 + r() * 80, y + (r() - 0.5) * 8);
    g.stroke();
  }
  // chalk along the crest, drawn in short dry strokes
  const top = (x) => (1 - profile(x / w)) * h;
  for (let x = 0; x < w; x += 2) {
    const t = top(x);
    const band = 14 + r() * 16;
    const g2 = g.createLinearGradient(0, t, 0, t + band);
    g2.addColorStop(0, rgba(crest, 0.9));
    g2.addColorStop(0.55, rgba(crest, 0.5));
    g2.addColorStop(1, rgba(crest, 0));
    g.fillStyle = g2;
    g.fillRect(x, t, 2, band);
  }
  for (let i = 0; i < 220; i++) {
    const x = r() * w;
    const t = top(x) + r() * 20;
    g.strokeStyle = rgba(crest, 0.25 + r() * 0.35);
    g.lineWidth = 1 + r() * 2;
    g.beginPath();
    g.moveTo(x, t);
    g.lineTo(x + 10 + r() * 40, t + 3 + r() * 10);
    g.stroke();
  }
  // one deliberate brush mark where the painter ran out of paint
  const bx = w * 0.62;
  g.strokeStyle = rgba(crest, 0.5);
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(bx, top(bx) + 12);
  g.bezierCurveTo(bx + 30, top(bx) + 30, bx + 60, top(bx) + 18, bx + 96, top(bx) + 34);
  g.stroke();
  return finish(c);
}

// The moon: ivory paper, mottled, with a hand-cut edge.
export function moonTexture({ seed = 23, size = 256 }) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = '#e4d9bd';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(214,199,168,0.22)' : 'rgba(255,252,240,0.25)';
    g.beginPath();
    g.ellipse(r() * size, r() * size, 8 + r() * 34, 6 + r() * 26, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = 'rgba(190,172,140,0.18)';
    g.lineWidth = 0.7;
    const x = r() * size;
    const y = r() * size;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 16, y + (r() - 0.5) * 16);
    g.stroke();
  }
  return finish(c);
}

// The marble: pale green glass with a swirl so you can see it turn.
export function marbleTexture({ seed = 31, size = 256 }) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = '#bfe6cf';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    g.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(70,150,120,0.45)';
    g.lineWidth = 2 + r() * 7;
    g.beginPath();
    const y = r() * size;
    g.moveTo(0, y);
    g.bezierCurveTo(size * 0.3, y + (r() - 0.5) * 120, size * 0.6, y + (r() - 0.5) * 120, size, y + (r() - 0.5) * 60);
    g.stroke();
  }
  return finish(c);
}

// A dark, slightly greasy workbench.
export function benchTexture({ seed = 41, w = 1024, h = 1024 }) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const r = rng(seed);
  g.fillStyle = '#241710';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = r() > 0.5 ? 'rgba(10,6,4,0.22)' : 'rgba(86,58,38,0.14)';
    g.lineWidth = 1 + r() * 3;
    const y = r() * h;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 5 + (r() - 0.5) * 3);
    g.stroke();
  }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath();
    g.ellipse(r() * w, r() * h, 20 + r() * 70, 10 + r() * 40, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return finish(c, { repeat: [2, 2] });
}

export function tint(hex, t) {
  return mix(hex, '#000000', t);
}
