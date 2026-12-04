// The stage brief handed to the model on every live request, plus the strict
// JSON schema it has to answer with.

import { STAGE, STRIKER_SLOTS } from '../src/sim/constants.js';
import { RULES, PART_TYPES } from '../src/sim/parts.js';

const slots = Object.entries(STRIKER_SLOTS)
  .map(([name, s]) => {
    const arm = `x ${(s.pivotX + s.armMin).toFixed(2)} to ${(s.pivotX + s.armMax).toFixed(2)} at y ${s.pivotY.toFixed(2)}`;
    return `  - "${name}": pivot (${s.pivotX}, ${s.pivotY}), arm from ${arm}; land the marble on the arm between x ${s.zone.x0} and ${s.zone.x1}.`;
  })
  .join('\n');

export const SYSTEM_PROMPT = `You build marble machines for a miniature clockwork theatre. You are given a cue, the parts left in the drawer, and the rules of the stage. Answer with one layout of parts that should perform the cue.

## The stage
Everything happens on one flat mechanical plane: x runs left to right across the opening (-8 to 8), y is height, and the floor is y = 0. The marble is a glass sphere of radius 0.3 that starts at rest on the part you name.

- The bell is built into the stage at (${STAGE.bell.x}, ${STAGE.bell.y}) with radius ${STAGE.bell.r}. Its underside is at y ${(STAGE.bell.y - STAGE.bell.r).toFixed(2)} and its crown at y ${(STAGE.bell.y + STAGE.bell.r).toFixed(2)}. It rings when something hits it hard enough (a strike is an impact of at least 1.05 units/second, and impacts less than 0.22 s apart count once).
- The moon hangs on a linen thread. The only way to raise it is the pulley linkage.
- The catch well is a gap in the floor from x ${STAGE.well.x0} to ${STAGE.well.x1}. The pulley linkage hangs in it as a catch cup. When the marble drops into the cup, the linkage's weight pulls the thread over the pulley and the moon rises.
- The floor lane is clear, except that a "below" striker hangs low over the floor between x 2.4 and 5.85.

## The parts
Every part needs a unique id. Use only the types and counts left in the drawer.

- ramp: { x, y, run, drop, dir }. (x, y) is the top end; the plank falls by \`drop\` over \`run\` horizontally towards \`dir\` ("right" or "left"). run ${RULES.ramp.runMin}-${RULES.ramp.runMax}, drop ${RULES.ramp.dropMin}-${RULES.ramp.dropMax}, top y ${RULES.ramp.yMin}-${RULES.ramp.yMax}. The low end must stay above the floor (y > 0.02).
- stop: { x, height, base }. A wooden block that bounces the marble. height ${RULES.stop.heightMin}-${RULES.stop.heightMax}, base ${RULES.stop.baseMin}-${RULES.stop.baseMax} (0 stands on the floor).
- lever: { x, y, length, tilt, dir }. A sprung tilting plank. The marble can start on its high end and rolls towards \`dir\`, the side the low end is on. length ${RULES.lever.lengthMin}-${RULES.lever.lengthMax}, pivot y ${RULES.lever.yMin}-${RULES.lever.yMax}, tilt 0.05-${RULES.lever.tiltMax} radians.
- striker: { slot }. A see-saw with a mallet. The marble must land on its long arm; the arm tips and the mallet rings the bell. The slots are fixed, so the mallet always meets the bell:
${slots}
- linkage: no parameters. The catch cup in the well at stage right. Include it whenever the moon has to rise.

## Rules
- Parts must stay inside x ${RULES.xMin} to ${RULES.xMax} and must not overlap each other (keep ${RULES.clear} between them) or the bell.
- The bell is solid: a ramp, stop or lever that crosses x ${(STAGE.bell.x - STAGE.bell.r).toFixed(2)} to ${(STAGE.bell.x + STAGE.bell.r).toFixed(2)} has to stay above y ${(STAGE.bell.y + STAGE.bell.r + 0.15).toFixed(2)} or below y ${(STAGE.bell.y - STAGE.bell.r - 0.15).toFixed(2)}.
- Keep every part out of the catch well: nothing may sit between x ${STAGE.well.x0 - 0.15} and ${STAGE.well.x1 + 0.15} below y 0.3, and nothing at all may cross the linkage's long arm at x ${STAGE.crank.x}.
- At most one striker per slot, and at most one linkage.
- The marble starts at rest on a ramp or a lever: marble.on is that part's id.
- The marble only moves by rolling down a slope or falling, so the first part it meets must be below the end of the one before it.

## How the machine works
- The cascade (two strikes, then the moon): place a ramp whose low end is above the "above" striker's landing zone - for example a ramp ending near (1.6, 3.3). The marble drops onto the arm, the mallet under the arm rings the bell from the top, and the marble rolls off the arm's right end (x 3.95) and falls onto the "below" striker's arm (land between x 3.8 and 5.6). That mallet rings the bell from underneath. The marble then rolls off that arm's end (x 5.85) into the catch cup, and the linkage pulls the moon up.
- One strike and the moon: use the "above" striker on its own. The marble falls from its arm to the floor and rolls into the well if it still has speed.
- A lever can stand in for a ramp when the drawer has none: put the marble on the lever's high end and let it roll off the low end onto the next part.
- More strikes than strikers: the marble can also ring the bell itself if a ramp drops it onto the crown of the bell from above.

## Answering
Return JSON only. \`notes\` is one or two plain sentences saying what the machine does. Give numeric fields as numbers and leave the fields a part does not use as null. Do not invent parts that are not in the drawer, and do not place a part you do not need.`;

export const LAYOUT_SCHEMA = {
  type: 'object',
  properties: {
    notes: { type: 'string' },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: PART_TYPES },
          x: { type: ['number', 'null'] },
          y: { type: ['number', 'null'] },
          run: { type: ['number', 'null'] },
          drop: { type: ['number', 'null'] },
          dir: { type: ['string', 'null'], enum: ['right', 'left', null] },
          height: { type: ['number', 'null'] },
          base: { type: ['number', 'null'] },
          length: { type: ['number', 'null'] },
          tilt: { type: ['number', 'null'] },
          slot: { type: ['string', 'null'], enum: [...Object.keys(STRIKER_SLOTS), null] },
        },
        required: ['id', 'type', 'x', 'y', 'run', 'drop', 'dir', 'height', 'base', 'length', 'tilt', 'slot'],
        additionalProperties: false,
      },
    },
    marble: {
      type: 'object',
      properties: { on: { type: 'string' } },
      required: ['on'],
      additionalProperties: false,
    },
  },
  required: ['notes', 'parts', 'marble'],
  additionalProperties: false,
};

// The model answers with nulls in the fields a part does not use; the stage
// only wants the ones that matter.
export function tidyLayout(raw) {
  const parts = (raw?.parts || []).map((p) => {
    const out = { id: String(p.id), type: p.type };
    for (const key of ['x', 'y', 'run', 'drop', 'dir', 'height', 'base', 'length', 'tilt', 'slot']) {
      if (p[key] !== null && p[key] !== undefined) out[key] = p[key];
    }
    return out;
  });
  return {
    notes: typeof raw?.notes === 'string' ? raw.notes : '',
    parts,
    marble: { on: String(raw?.marble?.on || '') },
  };
}

export function userMessage({ cue, inventory, attempt, previous, measured, problems }) {
  const left = Object.entries(inventory)
    .filter(([, n]) => n > 0)
    .map(([type, n]) => `${n} x ${type}`)
    .join(', ');
  const lines = [`Cue: ${cue}`, `Parts left in the drawer: ${left || 'none'}`];
  if (attempt > 1) {
    lines.push('', `This is revision ${attempt}. The last layout was:`, JSON.stringify(previous));
    if (measured) lines.push('', 'What the rehearsal measured:', measured);
    if (problems) lines.push('', 'Problems with that layout:', problems);
    lines.push('', 'Fix what went wrong and answer with a complete new layout.');
  } else {
    lines.push('', 'This is the first attempt. Answer with a complete layout.');
  }
  return lines.join('\n');
}
