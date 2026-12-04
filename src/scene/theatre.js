// The renderer, the lights, the camera and the frame loop. The simulation
// state is the only thing that moves the parts; this file draws it.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DT, STAGE } from '../sim/constants.js';
import { stepWorld } from '../sim/engine.js';
import { buildStage, DEPTH } from './stage.js';
import { buildPart, buildMarble } from './parts.js';

const STAGE_BOX = new THREE.Box3(new THREE.Vector3(-9.5, -2.35, -2.6), new THREE.Vector3(9.5, 6.75, 3.5));
// On a narrow screen the drawer and the bench are not worth the space.
const TIGHT_BOX = new THREE.Box3(new THREE.Vector3(-9.4, -0.4, -2.6), new THREE.Vector3(9.4, 6.6, 1.7));
const LOOK_AT = new THREE.Vector3(0, 1.75, 0);
const VIEW_DIR = new THREE.Vector3(0.15, 0.19, 1).normalize();

const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

export class Theatre {
  constructor(canvas, { onEvent, onSimEnd, onFrame } = {}) {
    this.canvas = canvas;
    this.onEvent = onEvent || (() => {});
    this.onSimEnd = onSimEnd || (() => {});
    this.onFrame = onFrame || (() => {});

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0907');
    scene.fog = new THREE.Fog('#0b0907', 34, 70);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.28;
    pmrem.dispose();
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
    this.cam = { target: LOOK_AT.clone(), dist: 24, mode: 'work', t: 0 };

    this.stage = buildStage();
    scene.add(this.stage.group);
    this.partsGroup = new THREE.Group();
    scene.add(this.partsGroup);
    this.marble = buildMarble();
    scene.add(this.marble);

    this._buildLights();
    this.parts = new Map();
    this.world = null;
    this.running = false;
    this.acc = 0;
    this.eventIndex = 0;
    this.sea = 0;
    this.time = 0;
    this.lighting = { mode: 'work', k: 0 }; // k: 0 = work light, 1 = show light
    this.hoverId = null;
    this.flash = new Map();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.lastFrame = performance.now();
    this.raf = 0;

    this.resize();
    this._loop = this._loop.bind(this);
    this.raf = requestAnimationFrame(this._loop);
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight('#f4f1ea', '#3a2a1e', 1.15);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff6e6', 2.1);
    key.position.set(-7, 13, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -5;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 42;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight('#dfe7ff', 0.55);
    fill.position.set(9, 5, 10);
    this.scene.add(fill);
    // the amber pool for the show
    const spot = new THREE.SpotLight('#ffb45e', 0, 44, 0.52, 0.85, 1.2);
    spot.position.set(-1.5, 12.5, 9);
    spot.target.position.set(0.6, 0.6, -0.2);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0006;
    this.scene.add(spot);
    this.scene.add(spot.target);
    const moonGlow = new THREE.PointLight('#fff0c8', 0, 7, 1.8);
    moonGlow.position.set(STAGE.moon.x, STAGE.moon.restY + 1.2, DEPTH.moon + 0.6);
    this.scene.add(moonGlow);
    this.lights = { hemi, key, fill, spot, moonGlow };
  }

  // --- layout and world ----------------------------------------------------

  setLayout(machine, { animate = true } = {}) {
    for (const p of this.parts.values()) this.partsGroup.remove(p.group);
    this.parts.clear();
    this.machine = machine;
    const base = {
      wood: this.stage.mat.honey,
      woodDark: this.stage.mat.honeyDark,
      brass: this.stage.mat.brass,
      iron: this.stage.mat.iron,
    };
    machine.visuals.forEach((v, i) => {
      const built = buildPart(v, base);
      built.visual = v;
      built.arrive = animate ? { t: -i * 0.13, dur: 0.62 } : null;
      this.parts.set(v.id, built);
      this.partsGroup.add(built.group);
    });
    this._applyParts(0);
  }

  setWorld(world) {
    this.world = world;
    this.eventIndex = 0;
    this.acc = 0;
    this.sea = 0;
    this._sync();
  }

  play() {
    this.running = true;
    this.acc = 0;
  }

  pause() {
    this.running = false;
  }

  setLighting(mode) {
    this.lighting.mode = mode;
  }

  // What is left in the drawer shows in the drawer.
  setInventory(inventory) {
    const items = this.stage.dynamic.drawerItems;
    for (const [type, meshes] of Object.entries(items)) {
      const left = inventory[type] ?? 0;
      meshes.forEach((m, i) => {
        m.visible = i < left;
      });
    }
  }

  setCameraMode(mode) {
    this.cam.mode = mode;
  }

  // --- picking -------------------------------------------------------------

  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.partsGroup.children, true);
    for (const hit of hits) {
      let o = hit.object;
      while (o && !o.userData.partId) o = o.parent;
      if (o) return o.userData.partId;
    }
    return null;
  }

  setHover(id) {
    if (this.hoverId === id) return;
    this.hoverId = id;
    for (const [pid, p] of this.parts) {
      const glow = pid === id ? 0.35 : 0;
      for (const m of Object.values(p.mats)) m.emissive.setScalar(glow);
    }
    this.canvas.style.cursor = id ? 'pointer' : '';
  }

  removePart(id) {
    const p = this.parts.get(id);
    if (!p) return;
    this.partsGroup.remove(p.group);
    this.parts.delete(id);
    if (this.hoverId === id) this.hoverId = null;
  }

  // Where a part sits on screen, for tooltips and for tests.
  partScreenPosition(id) {
    const p = this.parts.get(id);
    if (!p) return null;
    const box = new THREE.Box3().setFromObject(p.group);
    const c = box.getCenter(new THREE.Vector3());
    c.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + (c.x * 0.5 + 0.5) * rect.width, y: rect.top + (-c.y * 0.5 + 0.5) * rect.height };
  }

  // Where a point on the mechanical plane lands on screen.
  screenPoint(x, y, z = 0) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height };
  }

  // Briefly light up the parts that changed between two attempts.
  flashParts(ids) {
    const now = this.time;
    for (const id of ids) this.flash.set(id, now);
  }

  // --- frame ---------------------------------------------------------------

  resize() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fitDist = this._fitDistance();
    if (this.cam.mode === 'work') this.cam.dist = this.fitDist;
  }

  _fitDistance() {
    // Find the closest distance that still keeps the whole theatre in view.
    const cam = this.camera.clone();
    const box = this.camera.aspect < 1 ? TIGHT_BOX : STAGE_BOX;
    const corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
    const fits = (d) => {
      cam.position.copy(LOOK_AT).addScaledVector(VIEW_DIR, d);
      cam.lookAt(LOOK_AT);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      for (const c of corners) {
        const p = c.clone().project(cam);
        if (Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.97) return false;
      }
      return true;
    };
    let lo = 8;
    let hi = 90;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  _applyParts(dt) {
    // parts arriving from the drawer
    for (const p of this.parts.values()) {
      if (!p.arrive) {
        p.group.position.set(0, 0, 0);
        p.group.scale.setScalar(1);
        continue;
      }
      p.arrive.t += dt;
      const k = Math.min(1, Math.max(0, p.arrive.t / p.arrive.dur));
      const ease = 1 - Math.pow(1 - k, 3);
      const lift = Math.sin(k * Math.PI) * 1.1;
      p.group.position.set(0, -2.4 * (1 - ease) + lift, 1.6 * (1 - ease));
      p.group.scale.setScalar(0.55 + 0.45 * ease);
      if (k >= 1) {
        p.arrive = null;
        this.onEvent({ type: 'placed', partId: p.visual.id });
      }
    }
  }

  _sync() {
    const w = this.world;
    const d = this.stage.dynamic;
    if (!w) return;
    this.marble.position.set(w.marble.x, w.marble.y, 0);
    this.marble.rotation.z = w.marble.ang;
    for (const b of w.bodies) {
      const p = this.parts.get(b.partId);
      if (p && p.moving) p.moving.rotation.z = b.th;
      if (p && p.ratchet) p.ratchet.rotation.z = b.th * 3;
    }
    d.bell.rotation.z = w.bell.swing;
    d.clapper.rotation.z = w.bell.clap - w.bell.swing;
    const moonY = STAGE.moon.restY + w.moon.rise;
    d.moon.position.y = moonY;
    d.moon.rotation.z = 0.09 + Math.sin(this.time * 1.3) * 0.02 + (w.thread ? w.thread.speed * 0.02 : 0);

    // thread: crank arm -> right pulley -> top pulley -> moon
    const a = w.thread ? new THREE.Vector3(w.thread.ax, w.thread.ay, 0) : new THREE.Vector3(STAGE.crank.x, STAGE.crank.y + STAGE.crank.armLen, 0);
    const b = new THREE.Vector3(STAGE.pulley.x - STAGE.pulley.r * 0.5, STAGE.pulley.y + STAGE.pulley.r * 0.4, 0);
    const c = new THREE.Vector3(STAGE.moon.topPulley.x, STAGE.moon.topPulley.y - 0.2, DEPTH.moon + 0.1);
    const m = new THREE.Vector3(STAGE.moon.x, moonY + 0.6, DEPTH.moon);
    const slack = w.thread ? Math.max(0, (w.thread.slack || 0) - Math.max(0, w.thread.pull)) : 0;
    if (slack > 0.01) a.y -= slack * 0.9;
    const pts = [a, b, c, m];
    for (let i = 0; i < 3; i++) this._strand(d.strands[i], pts[i], pts[i + 1]);
    d.fray.position.copy(m);
    d.rightPulley.rotation.z = -w.moon.rise * 3.2;
    d.topPulley.rotation.z = -w.moon.rise * 3.2;
  }

  _strand(mesh, from, to) {
    const dir = to.clone().sub(from);
    const len = dir.length();
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }

  _camera(dt) {
    const cam = this.cam;
    const fit = this.fitDist || 24;
    let target = LOOK_AT;
    let dist = fit;
    if (cam.mode === 'show' && this.world) {
      const m = this.world.marble;
      const done = this.world.marble.fate !== 'rolling' || this.world.moon.raised;
      if (done) {
        // hold the bell and the moon together for the ending
        target = new THREE.Vector3(1.2, 2.3, 0);
        dist = fit * 0.86;
      } else {
        const lead = Math.min(1, this.world.t / 1.2);
        target = new THREE.Vector3(THREE.MathUtils.clamp(m.x * 0.45, -2.6, 2.6), 1.8 + m.y * 0.2, 0);
        dist = fit * (1 - 0.16 * lead);
      }
    }
    cam.target.x = damp(cam.target.x, target.x, 1.5, dt);
    cam.target.y = damp(cam.target.y, target.y, 1.5, dt);
    cam.target.z = damp(cam.target.z, target.z, 1.5, dt);
    cam.dist = damp(cam.dist, dist, 1.1, dt);
    this.camera.position.copy(cam.target).addScaledVector(VIEW_DIR, cam.dist);
    this.camera.lookAt(cam.target);
  }

  _lights(dt) {
    const L = this.lights;
    const target = this.lighting.mode === 'show' ? 1 : 0;
    this.lighting.k = damp(this.lighting.k, target, 2.4, dt);
    const k = this.lighting.k;
    L.hemi.intensity = THREE.MathUtils.lerp(1.15, 0.1, k);
    L.key.intensity = THREE.MathUtils.lerp(2.1, 0.12, k);
    L.fill.intensity = THREE.MathUtils.lerp(0.55, 0.05, k);
    L.spot.intensity = THREE.MathUtils.lerp(0, 190, k);
    L.moonGlow.intensity = THREE.MathUtils.lerp(0, 2.4, k);
    this.stage.dynamic.lampLight.intensity = THREE.MathUtils.lerp(0, 9, k);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.28, 0.1, k);
    this.stage.dynamic.bulb.material.color.setScalar(1).lerp(new THREE.Color('#ffd58a'), 1);
  }

  _sea(dt) {
    // The rising moon sets the paper sea moving.
    const w = this.world;
    const drive = w && w.thread ? Math.min(1, Math.abs(w.thread.speed) * 2.5) : 0;
    const show = this.lighting.mode === 'show' ? 0.35 : 0.12;
    this.sea = damp(this.sea, Math.max(drive, show), 1.4, dt);
    this.stage.dynamic.waves.forEach((sheet, i) => {
      const p = sheet.userData.phase;
      sheet.position.x = Math.sin(this.time * 0.8 + p) * 0.16 * this.sea;
      sheet.position.y = Math.sin(this.time * 1.15 + p * 1.7) * 0.07 * this.sea;
      sheet.rotation.z = Math.sin(this.time * 0.65 + p) * 0.012 * this.sea;
    });
  }

  _flash(dt) {
    for (const [id, t0] of this.flash) {
      const p = this.parts.get(id);
      const age = this.time - t0;
      if (!p || age > 2.2) {
        this.flash.delete(id);
        if (p && this.hoverId !== id) for (const m of Object.values(p.mats)) m.emissive.setScalar(0);
        continue;
      }
      if (this.hoverId === id) continue;
      const pulse = (0.5 + 0.5 * Math.sin(age * 9)) * 0.4 * (1 - age / 2.2);
      for (const m of Object.values(p.mats)) m.emissive.setScalar(pulse);
    }
  }

  _loop(now) {
    this.raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.time += dt;

    if (this.running && this.world && !this.world.finished) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < 40) {
        stepWorld(this.world);
        this.acc -= DT;
        steps += 1;
      }
      if (steps === 40) this.acc = 0;
      while (this.eventIndex < this.world.events.length) {
        this.onEvent(this.world.events[this.eventIndex]);
        this.eventIndex += 1;
      }
      if (this.world.finished) {
        this.running = false;
        this.onSimEnd(this.world);
      }
    }

    this._applyParts(dt);
    this._sync();
    this._sea(dt);
    this._flash(dt);
    this._lights(dt);
    this._camera(dt);
    this.onFrame(this.world, this);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
