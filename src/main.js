// The theatre's front of house: it takes a cue, has a machine built and
// rehearsed, and puts on the show when the mechanism works.

import { Theatre } from './scene/theatre.js';
import { Sound } from './audio/sound.js';
import { createUI } from './ui/ui.js';
import { compileLayout, validateLayout, DEFAULT_INVENTORY, PART_LABELS } from './sim/parts.js';
import { createWorld } from './sim/engine.js';
import { parseCue, measure, factsForModel } from './sim/measure.js';
import { SAMPLE_CUE, SAMPLE_LAYOUT } from './sim/sample.js';
import { getStatus, requestLayout } from './api/client.js';

const MAX_ATTEMPTS = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  cue: SAMPLE_CUE,
  goals: parseCue(SAMPLE_CUE),
  inventory: { ...DEFAULT_INVENTORY },
  layout: SAMPLE_LAYOUT,
  machine: null,
  attempts: [],
  current: -1,
  lastPlayable: null,
  busy: false,
  running: false,
  needsRebuild: false,
  live: false,
  model: null,
};

const sound = new Sound();
let pending = null;

const theatre = new Theatre(document.getElementById('stage'), {
  onEvent: (e) => {
    if (e.type === 'strike') sound.bell(e.speed);
    else if (e.type === 'bell-tap') sound.tap(e.speed);
    else if (e.type === 'tick') sound.tick();
    else if (e.type === 'placed') sound.clack();
    else if (e.type === 'knock') {
      if (e.partId === 'linkage') sound.clink(e.speed);
      else sound.knock(e.speed);
    }
  },
  onSimEnd: (world) => {
    state.running = false;
    if (pending) {
      const resolve = pending;
      pending = null;
      resolve(world);
    }
  },
  onFrame: (world, t) => {
    if (!world) return sound.beds({ rolling: false, speed: 0, thread: 0, sea: t.sea * 0.4 });
    const m = world.marble;
    sound.beds({
      rolling: m.contact && Math.hypot(m.vx, m.vy) > 0.25,
      speed: Math.hypot(m.vx, m.vy),
      thread: world.thread ? Math.min(1, Math.abs(world.thread.speed) * 1.6) : 0,
      sea: t.sea,
    });
  },
});

const ui = createUI({
  onRunSample: () => runSample(),
  onWriteCue: () => {
    sound.unlock();
    ui.showCueForm(true, state.cue === SAMPLE_CUE ? '' : state.cue);
  },
  onCancelCue: () => ui.showCueForm(false),
  onSubmitCue: (cue) => {
    sound.unlock();
    ui.showCueForm(false);
    writeCue(cue);
  },
  onReplay: () => replay(),
  onMute: () => {
    sound.unlock();
    sound.setMuted(!sound.muted);
    ui.setMuted(sound.muted);
  },
  onRemovePart: (id) => removePart(id),
  onReplayAttempt: (i) => replayAttempt(i),
});

// --- staging ---------------------------------------------------------------

function stage(machine, { animate = true } = {}) {
  theatre.setLayout(machine, { animate });
  theatre.setWorld(createWorld(machine));
}

function setInventory(inventory) {
  state.inventory = inventory;
  theatre.setInventory(inventory);
  ui.renderInventory(inventory, state.layout);
}

function runOnStage(machine, mode) {
  return new Promise((resolve) => {
    stage(machine, { animate: true });
    theatre.setLighting(mode === 'show' ? 'show' : 'work');
    theatre.setCameraMode(mode === 'show' ? 'show' : 'work');
    state.running = true;
    pending = resolve;
    setTimeout(
      () => {
        ui.setStrip(mode === 'show' ? 'show' : 'work', mode === 'show' ? 'Show' : 'Rehearsal', mode === 'show' ? 'The marble is away.' : 'Watching the marble.');
        theatre.play();
      },
      mode === 'show' ? 1500 : 1100,
    );
  });
}

function record(entry) {
  state.attempts.push(entry);
  state.current = state.attempts.length - 1;
  ui.renderAttempts(state.attempts, state.current);
}

function changedParts(a, b) {
  if (!a || !b) return [];
  const key = (p) => JSON.stringify(p);
  const before = new Set(a.parts.map(key));
  const after = new Set(b.parts.map(key));
  const ids = new Set();
  for (const p of b.parts) if (!before.has(key(p))) ids.add(p.id);
  for (const p of a.parts) if (!after.has(key(p))) ids.add(p.id);
  return [...ids];
}

// Rehearse one layout on the stage and, if it works, put on the show.
async function perform(layout, { label = 'rehearsal' } = {}) {
  const check = validateLayout(layout, state.inventory);
  if (!check.ok) {
    ui.setStrip('fail', 'Rejected', `That layout breaks the rules: ${check.errors.join(' ')}`);
    return null;
  }
  const machine = compileLayout(layout);
  const previous = state.machine;
  state.layout = layout;
  state.machine = machine;
  ui.renderInventory(state.inventory, layout);
  ui.setStrip('work', 'Rehearsal', 'The parts are being set on the stage.');
  ui.setReplay(null);
  const world = await runOnStage(machine, 'rehearsal');
  const result = measure(world, state.goals, machine);
  record({ layout, machine, result, label });
  theatre.flashParts(changedParts(previous ? previous.layout : null, layout));
  if (!result.passed) {
    ui.setStrip('fail', 'Needs work', result.summary, result.conditions);
    ui.setReplay('Replay attempt');
    return result;
  }
  state.lastPlayable = { layout, machine };
  ui.setStrip('pass', 'Passed', result.summary, result.conditions);
  await sleep(900);
  await show();
  return result;
}

async function show() {
  ui.setStrip('show', 'Show', 'Work light down, amber on the floor.');
  ui.setReplay(null);
  const world = await runOnStage(state.machine, 'show');
  const result = measure(world, state.goals, state.machine);
  ui.setStrip('show', 'Show', result.summary, result.conditions);
  ui.setReplay('Replay show');
  return result;
}

// --- the flows -------------------------------------------------------------

async function runSample() {
  if (state.busy) return;
  sound.unlock();
  state.cue = SAMPLE_CUE;
  state.goals = parseCue(SAMPLE_CUE);
  ui.setCue(state.cue);
  state.attempts = [];
  state.current = -1;
  ui.renderAttempts(state.attempts, -1);
  if (state.needsRebuild) {
    await buildLive(SAMPLE_CUE);
    return;
  }
  const check = validateLayout(SAMPLE_LAYOUT, state.inventory);
  if (check.ok) {
    await perform(SAMPLE_LAYOUT, { label: 'sample' });
    return;
  }
  // A part the sample needs has left the drawer, so build the cue afresh.
  await buildLive(SAMPLE_CUE);
}

async function writeCue(cue) {
  if (state.busy) return;
  state.cue = cue;
  state.goals = parseCue(cue);
  ui.setCue(cue);
  state.attempts = [];
  state.current = -1;
  ui.renderAttempts(state.attempts, -1);
  if (cue.trim().toLowerCase() === SAMPLE_CUE.toLowerCase() && validateLayout(SAMPLE_LAYOUT, state.inventory).ok) {
    await perform(SAMPLE_LAYOUT, { label: 'sample' });
    return;
  }
  await buildLive(cue);
}

async function buildLive(cue) {
  state.busy = true;
  ui.setBusy(true);
  state.needsRebuild = false;
  let previous = null;
  let measured = null;
  let problems = null;
  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      ui.setStrip('work', 'Building', `Asking the model for a layout (attempt ${attempt} of ${MAX_ATTEMPTS}).`);
      let data;
      try {
        data = await requestLayout({ cue, inventory: state.inventory, attempt, previous, measured, problems });
      } catch (err) {
        restoreLastPlayable();
        ui.setStrip('fail', 'No answer', `${err.message} ${state.lastPlayable ? 'The last machine that worked is still on the stage.' : ''}`.trim());
        return;
      }
      const layout = data.layout;
      const check = validateLayout(layout, state.inventory);
      if (!check.ok) {
        record({ layout, machine: null, result: null, problems: check.errors.join(' ') });
        ui.setStrip('fail', 'Rejected', `The model broke the placement rules: ${check.errors.join(' ')}`);
        previous = layout;
        measured = null;
        problems = check.errors.join('\n');
        await sleep(500);
        continue;
      }
      const result = await perform(layout, { label: `attempt ${attempt}` });
      if (!result || result.passed) return;
      previous = layout;
      measured = factsForModel(result, state.machine);
      problems = null;
      await sleep(700);
    }
    restoreLastPlayable();
    ui.setStrip(
      'fail',
      'Out of tries',
      `The model used all ${MAX_ATTEMPTS} attempts. ${state.lastPlayable ? 'The last machine that worked is still on the stage.' : 'Run the sample to see a machine that works.'}`,
    );
  } finally {
    state.busy = false;
    ui.setBusy(false);
  }
}

function restoreLastPlayable() {
  if (!state.lastPlayable) return;
  state.layout = state.lastPlayable.layout;
  state.machine = state.lastPlayable.machine;
  stage(state.machine, { animate: true });
  theatre.setLighting('work');
  theatre.setCameraMode('work');
  ui.renderInventory(state.inventory, state.layout);
  ui.setReplay('Replay show');
}

async function replay() {
  if (state.busy || !state.machine) return;
  sound.unlock();
  if (state.needsRebuild || !validateLayout(state.layout, state.inventory).ok) {
    await buildLive(state.cue);
    return;
  }
  if (state.lastPlayable && state.lastPlayable.layout === state.layout) {
    await show();
    return;
  }
  await perform(state.layout, { label: 'replay' });
}

async function replayAttempt(i) {
  if (state.busy) return;
  const entry = state.attempts[i];
  if (!entry || !entry.machine) return;
  sound.unlock();
  state.current = i;
  ui.renderAttempts(state.attempts, i);
  if (!validateLayout(entry.layout, state.inventory).ok) {
    ui.setStrip('fail', 'Drawer', 'That attempt uses a part that has left the drawer. Rehearse to build a new machine.');
    return;
  }
  state.layout = entry.layout;
  state.machine = entry.machine;
  ui.renderInventory(state.inventory, state.layout);
  ui.setStrip('work', 'Rehearsal', `Replaying attempt ${i + 1}.`);
  const world = await runOnStage(entry.machine, 'rehearsal');
  const result = measure(world, state.goals, entry.machine);
  ui.setStrip(result.passed ? 'pass' : 'fail', result.passed ? 'Passed' : 'Needs work', result.summary, result.conditions);
  ui.setReplay('Replay attempt');
  if (result.passed) {
    state.lastPlayable = { layout: entry.layout, machine: entry.machine };
    await sleep(900);
    await show();
  }
}

function removePart(id) {
  if (state.busy || state.running) return;
  const part = state.layout.parts.find((p) => p.id === id);
  if (!part) return;
  if ((state.inventory[part.type] ?? 0) <= 0) return;
  state.inventory[part.type] -= 1;
  theatre.setInventory(state.inventory);
  const label = PART_LABELS[part.type].toLowerCase();
  const remaining = { ...state.layout, parts: state.layout.parts.filter((p) => p.id !== id) };
  theatre.removePart(id);
  const check = validateLayout(remaining, state.inventory);
  if (check.ok) {
    state.layout = remaining;
    state.machine = compileLayout(remaining);
    theatre.setWorld(createWorld(state.machine));
  }
  ui.renderInventory(state.inventory, state.layout);
  ui.setStrip('work', 'Drawer', `Took a ${label} out of the drawer. The next rehearsal builds without it.`);
  ui.setReplay('Rehearse again');
  state.needsRebuild = true;
}

// --- pointer ---------------------------------------------------------------

const canvas = theatre.canvas;
canvas.addEventListener('pointermove', (e) => {
  if (state.busy || state.running) {
    theatre.setHover(null);
    ui.setTooltip(null);
    return;
  }
  const id = theatre.pick(e.clientX, e.clientY);
  theatre.setHover(id);
  if (id) {
    const part = state.layout.parts.find((p) => p.id === id);
    ui.setTooltip(part ? `${PART_LABELS[part.type]}. Click to take it out of the drawer` : null, e.clientX, e.clientY);
  } else ui.setTooltip(null);
});
canvas.addEventListener('pointerleave', () => {
  theatre.setHover(null);
  ui.setTooltip(null);
});
canvas.addEventListener('click', (e) => {
  const id = theatre.pick(e.clientX, e.clientY);
  if (id) removePart(id);
});

window.addEventListener('resize', () => theatre.resize());

// --- opening ---------------------------------------------------------------

state.machine = compileLayout(SAMPLE_LAYOUT);
stage(state.machine, { animate: false });
theatre.setInventory(state.inventory);
ui.setCue(state.cue);
ui.renderInventory(state.inventory, state.layout);
ui.renderAttempts(state.attempts, -1);
ui.setStrip('work', 'Ready', 'The stage is set. Run the sample, or write a cue of your own.');

getStatus()
  .then((s) => {
    state.live = s.live;
    state.model = s.model;
    if (!s.live) ui.setStrip('work', 'Ready', 'The stage is set. Run the sample, or write a cue of your own. Live cues need an API key on the server.');
  })
  .catch(() => {
    ui.setStrip('work', 'Ready', 'The stage is set. Run the sample, or write a cue of your own.');
  });

// A small window for tests and for poking at the theatre from the console.
function stageLayout(layout) {
  const check = validateLayout(layout, state.inventory);
  if (!check.ok) return check.errors;
  state.layout = layout;
  state.machine = compileLayout(layout);
  stage(state.machine, { animate: false });
  ui.renderInventory(state.inventory, layout);
  return [];
}

window.theatre = { state, theatre, sound, runSample, writeCue, replay, removePart, stageLayout };
