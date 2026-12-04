// Meshes for the reusable parts. Each part is a group with a fixed half (posts,
// pins) and, if it moves, a pivot group whose rotation follows the simulation.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { STAGE, MALLET_R } from '../sim/constants.js';
import { DEPTH } from './stage.js';
import { marbleTexture } from './textures.js';

const PLANK_DEPTH = 0.9;

function rounded(w, h, d, r = 0.04) {
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
}

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function plank(len, thick, depth, mat, x, y, z, angle = 0) {
  const m = mesh(rounded(len, thick, depth, 0.045), mat, x, y, z);
  m.rotation.z = angle;
  return m;
}

// A post standing on the floor behind the lane, up to `top`.
function post(top, mat, x, z = DEPTH.post, bottom = 0) {
  const h = top - bottom;
  if (h < 0.12) return null;
  return mesh(rounded(0.15, h, 0.15, 0.03), mat, x, bottom + h / 2, z);
}

function pin(mat, x, y, z = DEPTH.post + 0.16) {
  const m = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 12), mat, x, y, z);
  m.rotation.x = Math.PI / 2;
  return m;
}

function buildRamp(v, mats) {
  const g = new THREE.Group();
  const { top, bottom } = v.geometry;
  const dx = bottom.x - top.x;
  const dy = bottom.y - top.y;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  g.add(plank(len + 0.16, 0.14, PLANK_DEPTH, mats.wood, (top.x + bottom.x) / 2, (top.y + bottom.y) / 2, 0, angle));
  // two legs behind the lane, with brass pins where they meet the plank
  for (const t of [0.12, 0.86]) {
    const x = top.x + dx * t;
    const y = top.y + dy * t - 0.1;
    const leg = post(y, mats.woodDark, x);
    if (leg) {
      g.add(leg);
      g.add(pin(mats.brass, x, y - 0.02, DEPTH.post + 0.14));
    }
  }
  return { group: g, moving: null };
}

function buildStop(v, mats) {
  const g = new THREE.Group();
  const { x, base, top, halfWidth } = v.geometry;
  g.add(mesh(rounded(halfWidth * 2, top - base, PLANK_DEPTH, 0.05), mats.wood, x, (top + base) / 2, 0));
  if (base > 0.05) {
    const leg = post(base + 0.05, mats.woodDark, x);
    if (leg) g.add(leg);
  }
  g.add(mesh(rounded(halfWidth * 2 + 0.14, 0.08, PLANK_DEPTH + 0.1, 0.02), mats.woodDark, x, Math.max(0.04, base + 0.04), 0));
  return { group: g, moving: null };
}

function buildLever(v, mats) {
  const g = new THREE.Group();
  const { pivot, length } = v.geometry;
  const leg = post(pivot.y + 0.02, mats.woodDark, pivot.x);
  if (leg) g.add(leg);
  g.add(pin(mats.brass, pivot.x, pivot.y));
  // a small brass spring under the pivot
  const spring = mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 18), mats.brass, pivot.x, pivot.y - 0.16, DEPTH.post + 0.1);
  g.add(spring);
  const moving = new THREE.Group();
  moving.position.set(pivot.x, pivot.y, 0);
  moving.add(plank(length, 0.14, PLANK_DEPTH, mats.wood, 0, 0, 0));
  // brass end caps so the plank reads as a made object
  for (const s of [-1, 1]) moving.add(mesh(rounded(0.05, 0.16, PLANK_DEPTH + 0.02, 0.02), mats.brass, (s * length) / 2, 0, 0));
  g.add(moving);
  return { group: g, moving };
}

function buildStriker(v, mats) {
  const g = new THREE.Group();
  const { pivot, armMin, armMax, malletLocal } = v.geometry;
  const leg = post(pivot.y + 0.02, mats.woodDark, pivot.x);
  if (leg) g.add(leg);
  g.add(pin(mats.brass, pivot.x, pivot.y));
  // the counterweight that brings the see-saw back to level
  g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 14), mats.brass, pivot.x, pivot.y - 0.3, DEPTH.post + 0.02));
  const moving = new THREE.Group();
  moving.position.set(pivot.x, pivot.y, 0);
  const len = armMax - armMin;
  moving.add(plank(len, 0.14, PLANK_DEPTH, mats.wood, (armMin + armMax) / 2, 0, 0));
  // the mallet: a turned wooden head on a short stub
  const head = mesh(new THREE.CylinderGeometry(MALLET_R, MALLET_R, 0.62, 20), mats.woodDark, malletLocal.x, malletLocal.y, 0);
  head.rotation.x = Math.PI / 2;
  moving.add(head);
  const band = mesh(new THREE.CylinderGeometry(MALLET_R + 0.012, MALLET_R + 0.012, 0.1, 20), mats.brass, malletLocal.x, malletLocal.y, 0);
  band.rotation.x = Math.PI / 2;
  moving.add(band);
  const stub = mesh(rounded(0.09, Math.abs(malletLocal.y) + 0.1, 0.12, 0.02), mats.woodDark, malletLocal.x, malletLocal.y / 2, 0);
  moving.add(stub);
  g.add(moving);
  return { group: g, moving };
}

function buildLinkage(v, mats) {
  const g = new THREE.Group();
  const { pivot, armLen } = v.geometry;
  const leg = post(pivot.y + 0.05, mats.woodDark, pivot.x);
  if (leg) g.add(leg);
  g.add(pin(mats.brass, pivot.x, pivot.y));
  // ratchet wheel and pawl on the pivot: the moon cannot fall back
  const ratchet = new THREE.Group();
  ratchet.position.set(pivot.x, pivot.y, DEPTH.post + 0.12);
  const teeth = 14;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const t = mesh(rounded(0.06, 0.05, 0.05, 0.01), mats.brass, Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0);
    t.rotation.z = a + 0.6;
    ratchet.add(t);
  }
  ratchet.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 20), mats.brass, 0, 0, 0).rotateX(Math.PI / 2));
  g.add(ratchet);
  g.add(mesh(rounded(0.22, 0.05, 0.05, 0.01), mats.iron, pivot.x + 0.2, pivot.y + 0.2, DEPTH.post + 0.12).rotateZ(0.8));

  const moving = new THREE.Group();
  moving.position.set(pivot.x, pivot.y, 0);
  // long arm that ties to the thread
  moving.add(plank(armLen, 0.1, 0.12, mats.wood, 0, armLen / 2, 0, Math.PI / 2));
  moving.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), mats.brass, 0, armLen, 0));
  // arm down to the catch cup
  moving.add(plank(0.66, 0.09, 0.12, mats.wood, -0.11, -0.31, 0, Math.atan2(-0.62, -0.22)));
  // the cup: a floor and two walls
  moving.add(plank(1.22, 0.08, PLANK_DEPTH, mats.woodDark, -0.81, -0.75, 0));
  moving.add(plank(0.45, 0.08, PLANK_DEPTH, mats.woodDark, -1.42, -0.525, 0, Math.PI / 2));
  moving.add(plank(0.45, 0.08, PLANK_DEPTH, mats.woodDark, -0.2, -0.525, 0, Math.PI / 2));
  g.add(moving);
  return { group: g, moving, ratchet };
}

export function buildPart(v, baseMats) {
  // Each part gets its own materials so a hovered part can be lit on its own.
  const mats = {
    wood: baseMats.wood.clone(),
    woodDark: baseMats.woodDark.clone(),
    brass: baseMats.brass.clone(),
    iron: baseMats.iron.clone(),
  };
  let built;
  if (v.type === 'ramp') built = buildRamp(v, mats);
  else if (v.type === 'stop') built = buildStop(v, mats);
  else if (v.type === 'lever') built = buildLever(v, mats);
  else if (v.type === 'striker') built = buildStriker(v, mats);
  else built = buildLinkage(v, mats);
  built.group.userData.partId = v.id;
  built.group.userData.partType = v.type;
  built.mats = mats;
  return built;
}

export function buildMarble() {
  const map = marbleTexture({});
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    color: '#d6f2e2',
    roughness: 0.06,
    metalness: 0,
    transmission: 0.72,
    thickness: 0.5,
    ior: 1.48,
    attenuationColor: new THREE.Color('#7fd6ae'),
    attenuationDistance: 0.9,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    emissive: new THREE.Color('#3fae82'),
    emissiveIntensity: 0.18,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 28), mat);
  m.castShadow = true;
  m.name = 'marble';
  return m;
}

export { DEPTH, STAGE };
