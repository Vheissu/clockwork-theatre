import test from 'node:test';
import assert from 'node:assert/strict';

import { compileLayout, validateLayout, DEFAULT_INVENTORY } from '../src/sim/parts.js';
import { runToEnd } from '../src/sim/engine.js';
import { parseCue, measure } from '../src/sim/measure.js';
import { SAMPLE_CUE, SAMPLE_LAYOUT } from '../src/sim/sample.js';

const rehearse = (layout, cue) => {
  const machine = compileLayout(layout);
  const world = runToEnd(machine);
  return { machine, world, result: measure(world, parseCue(cue), machine) };
};

test('the labelled sample meets its cue', () => {
  const check = validateLayout(SAMPLE_LAYOUT, DEFAULT_INVENTORY);
  assert.equal(check.ok, true, check.errors.join('; '));
  const { result, world } = rehearse(SAMPLE_LAYOUT, SAMPLE_CUE);
  assert.equal(result.passed, true, result.summary);
  assert.equal(world.strikes.length, 2);
  assert.equal(world.moon.raised, true);
  assert.equal(world.marble.fate, 'caught');
  // Two strikes, then the moon: the order the cue asks for.
  assert.ok(world.moon.raisedAt > world.strikes[1].t);
  // Far enough apart to hear as two.
  assert.ok(world.strikes[1].t - world.strikes[0].t > 0.5);
});

test('the same layout always gives the same outcome', () => {
  const a = rehearse(SAMPLE_LAYOUT, SAMPLE_CUE);
  const b = rehearse(SAMPLE_LAYOUT, SAMPLE_CUE);
  assert.deepEqual(a.result.facts, b.result.facts);
  assert.deepEqual(a.world.events, b.world.events);
  assert.equal(a.world.step, b.world.step);
  assert.equal(a.world.marble.x, b.world.marble.x);
});

test('a single bounce on the bell is not counted twice', () => {
  const { world } = rehearse(SAMPLE_LAYOUT, SAMPLE_CUE);
  const taps = world.events.filter((e) => e.type === 'bell-tap');
  assert.ok(taps.length > 0, 'the mallet chatters against the bell after it lands');
  assert.equal(world.strikes.length, 2);
});

test('a part removed from the drawer cannot be placed', () => {
  const inventory = { ...DEFAULT_INVENTORY, ramp: 0 };
  const check = validateLayout(SAMPLE_LAYOUT, inventory);
  assert.equal(check.ok, false);
  assert.ok(check.errors.some((e) => e.includes('ramp')));
});

test('the cue can be met again without the ramp, using a lever', () => {
  const rebuilt = {
    parts: [
      { id: 'lever-a', type: 'lever', x: -6.0, y: 4.15, length: 2.6, tilt: 0.3, dir: 'right' },
      { id: 'ramp-b', type: 'ramp', x: -4.3, y: 3.5, run: 6.3, drop: 0.35, dir: 'right' },
      { id: 'striker-above', type: 'striker', slot: 'above' },
      { id: 'striker-below', type: 'striker', slot: 'below' },
      { id: 'linkage', type: 'linkage' },
    ],
    marble: { on: 'lever-a' },
  };
  const inventory = { ...DEFAULT_INVENTORY, ramp: 1 };
  const check = validateLayout(rebuilt, inventory);
  assert.equal(check.ok, true, check.errors.join('; '));
  const { result } = rehearse(rebuilt, SAMPLE_CUE);
  assert.equal(result.passed, true, result.summary);
});

test('the cue reader picks up counts and order', () => {
  assert.deepEqual(parseCue(SAMPLE_CUE), { strikes: 2, moon: true, marbles: 1, order: 'bell-then-moon' });
  assert.deepEqual(parseCue('Ring the bell three times.'), { strikes: 3, moon: false, marbles: 1, order: 'bell-then-moon' });
  assert.equal(parseCue('Raise the moon.').moon, true);
  assert.equal(parseCue('Roll the marble across the floor.').strikes, 0);
});

test('an invalid layout is rejected with a reason', () => {
  const bad = {
    parts: [
      { id: 'ramp-a', type: 'ramp', x: -5, y: 0.4, run: 3, drop: 3, dir: 'right' },
      { id: 'striker-above', type: 'striker', slot: 'above' },
    ],
    marble: { on: 'ramp-a' },
  };
  const check = validateLayout(bad, DEFAULT_INVENTORY);
  assert.equal(check.ok, false);
  assert.ok(check.errors.length > 0);
});
