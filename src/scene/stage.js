// The theatre itself: a shallow plywood box on a dark workbench, with a worn
// oxblood frame, a scalloped paper valance, three sheets of cut card waves, a
// crooked paper moon, a bell in a frame, a pulley and a parts drawer.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { STAGE } from '../sim/constants.js';
import { rng, woodTexture, paintTexture, cardTexture, waveTexture, moonTexture, benchTexture } from './textures.js';

export const DEPTH = {
  lane: 0,
  post: -0.55,
  moon: -1.0,
  waves: [-2.15, -1.8, -1.45],
  back: -2.5,
  front: 1.4,
};

const OXBLOOD = '#6d211d';
const HONEY = '#c9955c';

function shadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function box(w, h, d, mat, x, y, z, r = 0.04) {
  const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return shadow(m);
}

function cylinder(r, h, mat, x, y, z, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.position.set(x, y, z);
  return shadow(m);
}

function plank(len, thick, depth, mat, x, y, z, angle = 0) {
  const m = box(len, thick, depth, mat, x, y, z, 0.045);
  m.rotation.z = angle;
  return m;
}

// Extruded flat shapes (wings, arch, waves, valance) get their UVs remapped to
// the bounding box so a painted texture lands where it was painted.
function planar(shape, depth, mat, { bevel = 0.012, curveSegments = 24 } = {}) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
  });
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const sx = bb.max.x - bb.min.x || 1;
  const sy = bb.max.y - bb.min.y || 1;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / sx, (pos.getY(i) - bb.min.y) / sy);
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  return shadow(m);
}

function waveProfile(u, phase) {
  const a = Math.sin(u * Math.PI * 4.5 + phase);
  const b = Math.sin(u * Math.PI * 9 + phase * 2.3);
  const c = Math.sin(u * Math.PI * 17 + phase * 3.1);
  // sharper crests, flatter troughs, like a cut card wave
  const crest = Math.pow(Math.abs(a), 0.75) * Math.sign(a);
  return 0.5 + 0.3 * crest + 0.1 * b + 0.035 * c;
}

function waveShape(x0, x1, base, height, phase) {
  const s = new THREE.Shape();
  s.moveTo(x0, base);
  s.lineTo(x1, base);
  const n = 140;
  for (let i = n; i >= 0; i--) {
    const u = i / n;
    const x = x0 + (x1 - x0) * u;
    s.lineTo(x, base + Math.max(0.08, waveProfile(u, phase)) * height);
  }
  s.closePath();
  return s;
}

function scallopShape(x0, x1, top, bottom, count) {
  const s = new THREE.Shape();
  const w = (x1 - x0) / count;
  const cy = bottom + w / 2;
  s.moveTo(x0, top);
  s.lineTo(x1, top);
  s.lineTo(x1, cy);
  for (let i = count; i > 0; i--) {
    const cx = x0 + w * (i - 0.5);
    s.absarc(cx, cy, w / 2, 0, Math.PI, true);
  }
  s.lineTo(x0, cy);
  s.closePath();
  return s;
}

function wingShape(side) {
  // A side panel seen from the front: straight on the outside, cut away in a
  // long curve on the inside.
  const s = new THREE.Shape();
  const outer = side * 9.25;
  const inner = side * 8.0;
  s.moveTo(outer, -0.02);
  s.lineTo(inner + side * 0.25, -0.02);
  s.bezierCurveTo(inner - side * 0.05, 0.9, inner + side * 0.5, 1.9, inner + side * 0.18, 2.9);
  s.bezierCurveTo(inner - side * 0.1, 3.8, inner + side * 0.45, 4.5, inner + side * 0.3, 5.15);
  s.lineTo(outer, 5.6);
  s.closePath();
  return s;
}

function archShape() {
  const s = new THREE.Shape();
  s.moveTo(-9.25, 5.5);
  s.lineTo(-9.25, 6.45);
  s.lineTo(9.25, 6.45);
  s.lineTo(9.25, 5.5);
  s.bezierCurveTo(6.5, 5.5, 5.2, 5.95, 2.6, 5.97);
  s.bezierCurveTo(0, 6.0, -2.2, 5.95, -4.6, 5.87);
  s.bezierCurveTo(-6.4, 5.75, -7.6, 5.5, -9.25, 5.5);
  s.closePath();
  return s;
}

export function buildStage() {
  const group = new THREE.Group();
  group.name = 'theatre';

  const tex = {
    honey: woodTexture({ base: HONEY, dark: '#8d5b2c', light: '#e6bd85', seed: 5 }),
    honeyDark: woodTexture({ base: '#a87544', dark: '#6c4420', light: '#c99a63', seed: 9 }),
    ply: woodTexture({ base: '#b98f5e', dark: '#7d5a34', light: '#d9b686', seed: 13, lines: 40 }),
    oxblood: paintTexture({ base: OXBLOOD, dark: '#3d100e', light: '#a8553f', seed: 17, wear: 0.7 }),
    floor: cardTexture({ base: '#d8c197', fleck: '#8f7448', seed: 21, fibres: 900 }),
    valance: cardTexture({ base: '#d9cba8', fleck: '#8f7a50', seed: 27, fibres: 700 }),
    bench: benchTexture({}),
    moon: moonTexture({ seed: 23 }),
  };

  const mat = {
    honey: new THREE.MeshStandardMaterial({ map: tex.honey, roughness: 0.58 }),
    honeyDark: new THREE.MeshStandardMaterial({ map: tex.honeyDark, roughness: 0.62 }),
    ply: new THREE.MeshStandardMaterial({ map: tex.ply, roughness: 0.7 }),
    oxblood: new THREE.MeshStandardMaterial({ map: tex.oxblood, roughness: 0.5 }),
    floor: new THREE.MeshStandardMaterial({ map: tex.floor, roughness: 0.92 }),
    valance: new THREE.MeshStandardMaterial({ map: tex.valance, roughness: 0.95, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ color: '#c8a04a', roughness: 0.38, metalness: 0.85 }),
    brass: new THREE.MeshStandardMaterial({ color: '#b98a3c', roughness: 0.32, metalness: 0.9 }),
    iron: new THREE.MeshStandardMaterial({ color: '#3a3531', roughness: 0.5, metalness: 0.7 }),
    back: new THREE.MeshStandardMaterial({ color: '#101a30', roughness: 1 }),
    well: new THREE.MeshStandardMaterial({ color: '#2a1a12', roughness: 0.9 }),
    thread: new THREE.MeshStandardMaterial({ color: '#d9cfb6', roughness: 1 }),
    moon: new THREE.MeshStandardMaterial({ map: tex.moon, roughness: 0.95, side: THREE.DoubleSide }),
    bench: new THREE.MeshStandardMaterial({ map: tex.bench, roughness: 0.85 }),
    bell: new THREE.MeshStandardMaterial({ color: '#c9a455', roughness: 0.3, metalness: 0.92 }),
    bellRim: new THREE.MeshStandardMaterial({ color: '#5b4420', roughness: 0.45, metalness: 0.85 }),
  };

  // --- workbench -----------------------------------------------------------
  const bench = new THREE.Mesh(new THREE.PlaneGeometry(90, 60), mat.bench);
  bench.rotation.x = -Math.PI / 2;
  bench.position.y = -2.2;
  bench.receiveShadow = true;
  group.add(bench);

  // --- the box under the stage --------------------------------------------
  group.add(box(18.5, 2.2, 4.2, mat.ply, 0, -1.1, -0.55, 0.06));
  // oxblood front panel with a rubbed gold line
  group.add(box(18.6, 2.05, 0.16, mat.oxblood, 0, -1.1, 1.52, 0.05));
  group.add(box(18.2, 0.05, 0.03, mat.gold, 0, -0.12, 1.61, 0));
  group.add(box(18.2, 0.05, 0.03, mat.gold, 0, -2.02, 1.61, 0));

  // --- floor: warm buff card, with the catch well cut out ------------------
  const { well } = STAGE;
  const floorY = -0.07;
  group.add(box(well.x0 + 8.6, 0.14, 3.9, mat.floor, (well.x0 - 8.6) / 2, floorY, -0.55, 0.01));
  group.add(box(8.6 - well.x1, 0.14, 3.9, mat.floor, (8.6 + well.x1) / 2, floorY, -0.55, 0.01));
  group.add(box(well.x1 - well.x0, 0.14, 0.85, mat.floor, (well.x0 + well.x1) / 2, floorY, 0.975, 0.01));
  group.add(box(well.x1 - well.x0, 0.14, 1.95, mat.floor, (well.x0 + well.x1) / 2, floorY, -1.525, 0.01));
  // well lining
  const wellDepth = well.depth;
  group.add(box(0.06, wellDepth, 1.1, mat.well, well.x0 - 0.03, -wellDepth / 2 - 0.07, 0, 0));
  group.add(box(0.06, wellDepth, 1.1, mat.well, well.x1 + 0.03, -wellDepth / 2 - 0.07, 0, 0));
  group.add(box(well.x1 - well.x0, 0.06, 1.1, mat.well, (well.x0 + well.x1) / 2, -wellDepth - 0.1, 0, 0));
  group.add(box(well.x1 - well.x0, wellDepth, 0.06, mat.well, (well.x0 + well.x1) / 2, -wellDepth / 2 - 0.07, -0.55, 0));
  group.add(box(well.x1 - well.x0, wellDepth, 0.06, mat.well, (well.x0 + well.x1) / 2, -wellDepth / 2 - 0.07, 0.55, 0));

  // --- back wall and waves -------------------------------------------------
  group.add(box(17.2, 6.1, 0.1, mat.back, 0, 3.05, DEPTH.back, 0));

  const waves = [];
  const waveDefs = [
    { phase: 0.4, height: 2.9, base: -0.08, seed: 101 },
    { phase: 2.1, height: 2.25, base: -0.08, seed: 102 },
    { phase: 4.0, height: 1.6, base: -0.08, seed: 103 },
  ];
  waveDefs.forEach((def, i) => {
    const profile = (u) => Math.max(0.08, waveProfile(u, def.phase));
    const map = waveTexture({ profile, seed: def.seed });
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
    const sheet = planar(waveShape(-8.2, 8.2, def.base, def.height, def.phase), 0.07, m, { bevel: 0.01, curveSegments: 8 });
    sheet.position.z = DEPTH.waves[i];
    sheet.userData.baseX = 0;
    sheet.userData.phase = def.phase + i;
    sheet.userData.depth = DEPTH.waves[i];
    group.add(sheet);
    waves.push(sheet);
  });

  // --- proscenium: wings, arch, gold line ---------------------------------
  for (const side of [-1, 1]) {
    const wing = planar(wingShape(side), 3.9, mat.oxblood, { bevel: 0.03 });
    wing.position.z = -2.5;
    group.add(wing);
    // gold line down the inside of each wing
    group.add(box(0.05, 5.1, 0.03, mat.gold, side * 8.06, 2.7, 1.44, 0));
    // visible brass hinges where the wing folds back
    for (const y of [1.15, 4.05]) {
      group.add(box(0.34, 0.2, 0.03, mat.brass, side * 8.3, y, 1.45, 0.01));
      const knuckle = cylinder(0.035, 0.24, mat.brass, side * 8.14, y, 1.46, 10);
      group.add(knuckle);
    }
  }
  const arch = planar(archShape(), 3.9, mat.oxblood, { bevel: 0.03 });
  arch.position.z = -2.5;
  group.add(arch);
  // a narrow line of rubbed gold under the arch
  const goldArch = new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 6, 40, Math.PI), mat.gold);
  goldArch.scale.set(8.9, 0.52, 1);
  goldArch.position.set(0, 5.51, 1.45);
  group.add(goldArch);

  // --- scalloped paper valance --------------------------------------------
  const valance = planar(scallopShape(-7.9, 7.9, 5.56, 5.0, 16), 0.035, mat.valance, { bevel: 0.004, curveSegments: 10 });
  valance.position.z = 1.2;
  group.add(valance);

  // --- the moon ------------------------------------------------------------
  const moon = new THREE.Group();
  const moonGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.035, 40);
  moonGeo.rotateX(Math.PI / 2);
  const moonMesh = shadow(new THREE.Mesh(moonGeo, mat.moon));
  moon.add(moonMesh);
  // a slightly crooked second sheet, glued behind
  const moonBack = new THREE.Mesh(moonGeo, mat.moon);
  moonBack.scale.set(0.94, 0.94, 1);
  moonBack.rotation.z = 0.2;
  moonBack.position.z = -0.03;
  moon.add(moonBack);
  moon.position.set(STAGE.moon.x, STAGE.moon.restY, DEPTH.moon);
  moon.rotation.z = 0.09;
  group.add(moon);

  // --- the bell in its frame ----------------------------------------------
  const { bell } = STAGE;
  for (const side of [-1, 1]) {
    group.add(box(0.16, bell.pivotY + 0.1, 0.16, mat.honeyDark, bell.x + side * 1.05, (bell.pivotY + 0.1) / 2, DEPTH.post, 0.03));
  }
  group.add(box(2.5, 0.18, 0.2, mat.honeyDark, bell.x, bell.pivotY + 0.12, DEPTH.post, 0.04));
  // two hangers behind the lane reach forward to the bell's shoulders
  for (const side of [-1, 1]) {
    group.add(box(0.05, bell.pivotY - bell.y - 0.35, 0.05, mat.iron, bell.x + side * 0.33, (bell.pivotY + bell.y + 0.35) / 2, DEPTH.post + 0.28, 0));
    group.add(box(0.05, 0.05, 0.34, mat.iron, bell.x + side * 0.33, bell.y + 0.42, DEPTH.post + 0.14, 0));
  }

  const bellGroup = new THREE.Group();
  bellGroup.position.set(bell.x, bell.pivotY, 0);
  const profile = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const y = -0.62 - t * 1.02; // crown to rim
    const r = 0.1 + Math.pow(t, 1.7) * 0.52 + (t > 0.9 ? (t - 0.9) * 0.5 : 0);
    profile.push(new THREE.Vector2(r, y));
  }
  const bellMesh = shadow(new THREE.Mesh(new THREE.LatheGeometry(profile, 40), mat.bell));
  bellMesh.material.side = THREE.DoubleSide;
  bellGroup.add(bellMesh);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.635, 0.035, 10, 40), mat.bellRim);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -1.64;
  bellGroup.add(rim);
  const crown = cylinder(0.09, 0.14, mat.bellRim, 0, -0.56, 0, 16);
  bellGroup.add(crown);
  const clapper = new THREE.Group();
  clapper.position.set(0, -0.7, 0);
  clapper.add(cylinder(0.018, 0.75, mat.iron, 0, -0.375, 0, 8));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), mat.iron);
  ball.position.y = -0.78;
  clapper.add(shadow(ball));
  bellGroup.add(clapper);
  group.add(bellGroup);

  // --- pulley and its post -------------------------------------------------
  const { pulley } = STAGE;
  group.add(box(0.16, pulley.y, 0.16, mat.honeyDark, pulley.x, pulley.y / 2, DEPTH.post, 0.03));
  const wheel = (radius) => {
    const g = new THREE.Group();
    const pts = [
      new THREE.Vector2(0.04, -0.05),
      new THREE.Vector2(radius, -0.05),
      new THREE.Vector2(radius, -0.02),
      new THREE.Vector2(radius * 0.8, 0),
      new THREE.Vector2(radius, 0.02),
      new THREE.Vector2(radius, 0.05),
      new THREE.Vector2(0.04, 0.05),
    ];
    const disc = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), mat.honey);
    disc.rotation.x = Math.PI / 2;
    g.add(shadow(disc));
    g.add(cylinder(0.035, 0.16, mat.brass, 0, 0, 0, 12));
    // a brass pin through the middle
    const pin = cylinder(0.03, 0.34, mat.brass, 0, 0, -0.1, 10);
    pin.rotation.x = Math.PI / 2;
    g.add(pin);
    return g;
  };
  const rightPulley = wheel(pulley.r);
  rightPulley.position.set(pulley.x, pulley.y, 0);
  group.add(rightPulley);
  group.add(box(0.1, 0.1, 0.5, mat.honeyDark, pulley.x, pulley.y, DEPTH.post + 0.25, 0.02));

  const topPulley = wheel(0.24);
  topPulley.position.set(STAGE.moon.topPulley.x, STAGE.moon.topPulley.y, DEPTH.moon + 0.1);
  group.add(topPulley);
  group.add(box(0.12, 0.5, 0.12, mat.honeyDark, STAGE.moon.topPulley.x, STAGE.moon.topPulley.y + 0.3, DEPTH.moon + 0.1, 0.02));
  group.add(box(0.12, 0.12, 1.6, mat.honeyDark, STAGE.moon.topPulley.x, STAGE.moon.topPulley.y + 0.52, DEPTH.moon - 0.6, 0.02));

  // --- thread --------------------------------------------------------------
  const thread = new THREE.Group();
  const strands = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), mat.thread);
    s.castShadow = true;
    thread.add(s);
    strands.push(s);
  }
  // a frayed end where the thread was cut
  const fray = new THREE.Group();
  const fr = rng(77);
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.12 + fr() * 0.1, 4), mat.thread);
    f.rotation.set(fr() * 1.2 - 0.6, 0, fr() * 1.2 - 0.6);
    f.position.set((fr() - 0.5) * 0.05, -0.06, (fr() - 0.5) * 0.05);
    fray.add(f);
  }
  thread.add(fray);
  group.add(thread);

  // --- the parts drawer, ajar ---------------------------------------------
  const drawer = new THREE.Group();
  drawer.position.set(0, -1.05, 1.55);
  drawer.add(box(8.6, 0.12, 1.7, mat.ply, 0, -0.42, 0.85, 0.02)); // bottom
  drawer.add(box(8.6, 0.55, 0.12, mat.oxblood, 0, -0.17, 1.66, 0.03)); // front
  drawer.add(box(0.12, 0.6, 1.7, mat.ply, -4.24, -0.12, 0.85, 0.02));
  drawer.add(box(0.12, 0.6, 1.7, mat.ply, 4.24, -0.12, 0.85, 0.02));
  drawer.add(box(0.1, 0.45, 1.6, mat.ply, -1.4, -0.2, 0.85, 0.02));
  drawer.add(box(0.1, 0.45, 1.6, mat.ply, 1.4, -0.2, 0.85, 0.02));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 28), mat.brass);
  ring.position.set(0, -0.2, 1.76);
  ring.rotation.x = 0.25;
  drawer.add(shadow(ring));
  drawer.add(cylinder(0.05, 0.1, mat.brass, 0, 0.0, 1.74, 12));
  // spare parts lying in the compartments, so the drawer is not empty
  const drawerItems = { ramp: [], stop: [], lever: [], striker: [], linkage: [] };
  const spareRamp = plank(2.6, 0.14, 0.5, mat.honey, -2.9, -0.12, 0.9, 0.12);
  const spareRamp2 = plank(2.2, 0.14, 0.5, mat.honey, -2.7, 0.03, 1.25, -0.08);
  drawer.add(spareRamp, spareRamp2);
  drawerItems.ramp.push(spareRamp, spareRamp2);
  const spareStop = box(0.4, 0.5, 0.6, mat.honey, -1.95, -0.08, 0.75, 0.05);
  const spareStop2 = box(0.4, 0.4, 0.6, mat.honeyDark, 3.4, -0.1, 1.15, 0.05);
  drawer.add(spareStop, spareStop2);
  drawerItems.stop.push(spareStop, spareStop2);
  const spareLever = plank(2.4, 0.12, 0.5, mat.honey, 0.1, -0.12, 0.8, -0.1);
  const spareLever2 = plank(2.0, 0.12, 0.5, mat.honeyDark, 0.3, 0.02, 1.2, 0.14);
  drawer.add(spareLever, spareLever2);
  drawerItems.lever.push(spareLever, spareLever2);
  // a mallet head and a coil of thread
  const spareMallet = cylinder(0.17, 0.55, mat.honeyDark, 1.0, -0.15, 0.55, 16);
  spareMallet.rotation.z = Math.PI / 2;
  drawer.add(spareMallet);
  drawerItems.striker.push(spareMallet);
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 24), mat.thread);
  coil.rotation.x = Math.PI / 2;
  coil.position.set(2.3, -0.25, 0.8);
  drawer.add(coil);
  drawerItems.linkage.push(coil);
  group.add(drawer);

  // --- the little work lamp on the top left corner -------------------------
  const lamp = new THREE.Group();
  lamp.position.set(-8.9, 6.0, 1.2);
  const arm = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 8, 20, Math.PI), mat.brass);
  arm.position.set(0.42, 0, 0);
  lamp.add(arm);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.3, 20, 1, true), mat.brass);
  shade.material.side = THREE.DoubleSide;
  shade.position.set(0.84, -0.02, 0);
  shade.rotation.z = 0.5;
  lamp.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd58a' }));
  bulb.position.set(0.8, -0.12, 0);
  lamp.add(bulb);
  const lampLight = new THREE.PointLight('#ffb45a', 0, 14, 1.6);
  lampLight.position.set(0.8, -0.2, 0.2);
  lamp.add(lampLight);
  group.add(lamp);

  return {
    group,
    mat,
    tex,
    dynamic: { bell: bellGroup, clapper, moon, waves, thread, strands, fray, drawer, drawerItems, rightPulley, topPulley, bulb, lampLight },
  };
}
