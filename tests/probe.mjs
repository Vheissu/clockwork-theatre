// Ad-hoc probe: run a layout and print what the simulation measured.
import { compileLayout, validateLayout, DEFAULT_INVENTORY } from '../src/sim/parts.js';
import { runToEnd, createWorld, stepWorld } from '../src/sim/engine.js';
import { parseCue, measure } from '../src/sim/measure.js';
import { SAMPLE_CUE, SAMPLE_LAYOUT } from '../src/sim/sample.js';

const layout = process.argv[2] ? JSON.parse(process.argv[2]) : SAMPLE_LAYOUT;
const cue = process.argv[3] || SAMPLE_CUE;
const v = validateLayout(layout, DEFAULT_INVENTORY);
console.log('valid:', v.ok, v.errors);
if (!v.ok) process.exit(1);
const machine = compileLayout(layout);
const goals = parseCue(cue);
console.log('goals:', goals);
const w = runToEnd(machine);
const m = measure(w, goals, machine);
console.log('t=', w.t.toFixed(2), 'finish=', w.finishReason, 'passed=', m.passed);
console.log(m.summary);
console.log(JSON.stringify(m.facts, null, 1));
console.log('events:', w.events.filter(e => e.type !== 'tick').map(e => e.t.toFixed(2) + ':' + e.type + (e.speed ? '@' + e.speed.toFixed(2) : '') + (e.partId ? '/' + e.partId : '') + (e.source ? '/' + e.source : '')).join('  '));
console.log('ticks:', w.events.filter(e => e.type === 'tick').length);
