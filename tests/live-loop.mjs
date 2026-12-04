// Drives the bounded revision loop against a running API server, without a
// browser. Usage: node tests/live-loop.mjs "cue" [maxAttempts] [baseUrl]

import { compileLayout, validateLayout, DEFAULT_INVENTORY } from '../src/sim/parts.js';
import { runToEnd } from '../src/sim/engine.js';
import { parseCue, measure, factsForModel } from '../src/sim/measure.js';

const cue = process.argv[2] || 'Ring the bell twice, then raise the paper moon. Use one marble.';
const maxAttempts = Number(process.argv[3] || 4);
const base = process.argv[4] || 'http://localhost:5174';
const inventory = process.argv[5] ? JSON.parse(process.argv[5]) : { ...DEFAULT_INVENTORY };

const goals = parseCue(cue);
let previous = null;
let measured = null;
let problems = null;
let lastPlayable = null;

for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  const res = await fetch(`${base}/api/layout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cue, inventory, attempt, previous, measured, problems }),
  });
  const data = await res.json();
  if (!res.ok) {
    console.log(`attempt ${attempt}: request failed - ${data.error}`);
    break;
  }
  const layout = data.layout;
  console.log(`\nattempt ${attempt} (${data.model}, ${data.ms} ms): ${layout.notes}`);
  const check = validateLayout(layout, inventory);
  if (!check.ok) {
    console.log('  invalid:', check.errors.join(' | '));
    previous = layout;
    measured = null;
    problems = check.errors.join('\n');
    continue;
  }
  const machine = compileLayout(layout);
  const world = runToEnd(machine);
  const result = measure(world, goals, machine);
  console.log(`  ${result.passed ? 'PASS' : 'fail'}: ${result.summary}`);
  if (result.passed) {
    lastPlayable = layout;
    break;
  }
  previous = layout;
  measured = factsForModel(result, machine);
  problems = null;
}

console.log('\nlast playable layout:', lastPlayable ? JSON.stringify(lastPlayable) : 'none');
