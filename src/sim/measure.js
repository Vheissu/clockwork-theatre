// Turning a finished rehearsal into plain language, and reading a cue well
// enough to know what the machine has to achieve.

const NUMBER_WORDS = {
  once: 1,
  twice: 2,
  thrice: 3,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

const ORDINAL_WORDS = { first: 1, second: 2, third: 3, fourth: 4 };

export function parseCue(cue) {
  const text = String(cue || '').toLowerCase();
  const goals = { strikes: 0, moon: false, marbles: 1, order: 'bell-then-moon' };

  const bellMatch = text.match(/\b(once|twice|thrice|one|two|three|four|five|six|\d+)\s+(?:times?\s+)?(?:bell\s+)?(?:strikes?|rings?|dings?|tolls?|chimes?)\b/);
  const bellTimes = text.match(/\bring\s+(?:the\s+)?bell\s+(once|twice|thrice|one|two|three|four|five|six|\d+)\b/);
  const pick = bellMatch || bellTimes;
  if (pick) {
    const raw = pick[1];
    goals.strikes = NUMBER_WORDS[raw] ?? (Number.parseInt(raw, 10) || 0);
  } else if (/\bring\b[^.]*\bbell\b/.test(text)) {
    goals.strikes = 1;
  }

  const moonIdx = text.search(/\bmoon\b/);
  if (moonIdx >= 0) {
    const before = text.slice(0, moonIdx);
    const after = text.slice(moonIdx);
    goals.moon = /\b(raise|raises|raised|lift|lifts|hoist|hoists|rise|rises|risen|up|pull)\b/.test(before.slice(-40)) ||
      /\b(up|rise|rises|rising|raised|higher)\b/.test(after.slice(0, 40));
    const bellIdx = text.search(/\bbell\b/);
    if (bellIdx >= 0 && goals.strikes > 0) goals.order = bellIdx < moonIdx ? 'bell-then-moon' : 'moon-then-bell';
  }

  const marbleMatch = text.match(/\b(one|two|three|four|five|\d+)\s+marbles?\b/);
  if (marbleMatch) goals.marbles = NUMBER_WORDS[marbleMatch[1]] ?? (Number.parseInt(marbleMatch[1], 10) || 1);

  const orderMatch = text.match(/\b(then|after|before)\b/);
  if (orderMatch && goals.moon && goals.strikes > 0) {
    const word = orderMatch[1];
    const idx = text.indexOf(word);
    const bellIdx = text.search(/\bbell\b/);
    const moonIdx2 = text.search(/\bmoon\b/);
    if (bellIdx < idx && idx < moonIdx2) goals.order = 'bell-then-moon';
    else if (moonIdx2 < idx && idx < bellIdx) goals.order = 'moon-then-bell';
  }
  return goals;
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
export const countWord = (n) => COUNT_WORDS[n] ?? String(n);

const PART_NOUN = {
  ramp: 'ramp',
  stop: 'stop',
  lever: 'lever',
  striker: 'striker',
  linkage: 'catch cup',
};

function nearestAhead(machine, x, y, touched) {
  let best = null;
  for (const v of machine.visuals) {
    if (touched.includes(v.id)) continue;
    const pts = [];
    if (v.type === 'ramp') pts.push(v.geometry.top, v.geometry.bottom);
    else if (v.type === 'striker') pts.push({ x: (v.geometry.zone.x0 + v.geometry.zone.x1) / 2, y: v.geometry.zone.y });
    else if (v.type === 'lever') pts.push(v.geometry.pivot);
    else if (v.type === 'stop') pts.push({ x: v.geometry.x, y: v.geometry.base });
    else if (v.type === 'linkage') pts.push({ x: v.geometry.pivot.x - 0.8, y: 0 });
    for (const p of pts) {
      if (p.x < x - 0.2) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (!best || d < best.d) best = { d, id: v.id, type: v.type };
    }
  }
  return best;
}

// Measure a finished world against the cue's goals.
export function measure(world, goals, machine) {
  const strikes = world.strikes;
  const moonAt = world.moon.raisedAt;
  const fate = world.marble.fate;
  const conditions = [];

  if (goals.strikes > 0) {
    const met = strikes.length === goals.strikes;
    let detail;
    if (strikes.length === 0) detail = 'The bell never rang.';
    else if (met && strikes.length > 1) {
      const gap = strikes[strikes.length - 1].t - strikes[0].t;
      detail = `${countWord(strikes.length)} bell strike${strikes.length > 1 ? 's' : ''}, ${gap.toFixed(2)} s apart.`;
    } else if (met) detail = 'One bell strike.';
    else detail = `${countWord(strikes.length)} bell strike${strikes.length === 1 ? '' : 's'} instead of ${countWord(goals.strikes).toLowerCase()}.`;
    conditions.push({ id: 'bell', label: `Bell rings ${goals.strikes}x`, met, detail });
  }

  if (goals.moon) {
    let met = world.moon.raised;
    let detail;
    if (!world.moon.raised) detail = 'The moon never reached its raised mark.';
    else if (goals.order === 'bell-then-moon' && goals.strikes > 0 && strikes.length > 0) {
      const last = strikes[strikes.length - 1].t;
      const gap = moonAt - last;
      met = gap > 0;
      detail = met
        ? `The moon rose ${gap.toFixed(2)} s after the last strike.`
        : 'The moon rose before the bell finished ringing.';
    } else detail = `The moon reached its raised mark at ${moonAt.toFixed(2)} s.`;
    conditions.push({ id: 'moon', label: 'Moon raised', met, detail });
  }

  if (goals.marbles !== 1) {
    conditions.push({
      id: 'marbles',
      label: `${goals.marbles} marbles`,
      met: false,
      detail: `This theatre only has one marble, and the cue asks for ${goals.marbles}.`,
    });
  }

  // What happened to the marble, in words.
  let marbleLine;
  if (fate === 'caught') marbleLine = 'The marble dropped into the catch cup.';
  else if (fate === 'lost') marbleLine = 'The marble left the stage.';
  else if (fate === 'timeout') marbleLine = 'The marble was still moving when the rehearsal ran out of time.';
  else {
    const ahead = nearestAhead(machine, world.marble.x, world.marble.y, world.touched);
    marbleLine = ahead
      ? `Marble stopped short of the ${PART_NOUN[ahead.type]}.`
      : 'The marble came to rest on the floor.';
  }

  const passed = conditions.every((c) => c.met) && fate !== 'lost' && fate !== 'timeout';
  const summary = [conditions.map((c) => c.detail).join(' '), marbleLine].filter(Boolean).join(' ');

  return {
    passed,
    conditions,
    summary,
    marbleLine,
    facts: {
      strikes: strikes.map((s) => ({ t: +s.t.toFixed(3), speed: +s.speed.toFixed(2), by: s.source })),
      moonRaised: world.moon.raised,
      moonRaisedAt: moonAt == null ? null : +moonAt.toFixed(3),
      moonRise: +world.moon.rise.toFixed(3),
      marbleFate: fate,
      marbleRest: { x: +world.marble.x.toFixed(2), y: +world.marble.y.toFixed(2) },
      touched: [...world.touched],
      duration: +world.t.toFixed(2),
    },
  };
}

// The same measurement as compact text for the model's revision prompt.
export function factsForModel(measurement, machine) {
  const parts = machine.layout.parts.map((p) => `${p.id} (${p.type})`).join(', ');
  const lines = [];
  lines.push(`Parts placed: ${parts}.`);
  lines.push(`Bell strikes counted: ${measurement.facts.strikes.length}${measurement.facts.strikes.length ? ' at t=' + measurement.facts.strikes.map((s) => s.t).join(', ') + ' s' : ''}.`);
  lines.push(`Moon raised: ${measurement.facts.moonRaised ? 'yes at t=' + measurement.facts.moonRaisedAt + ' s' : 'no'} (rise ${measurement.facts.moonRise}).`);
  lines.push(`Marble ended: ${measurement.facts.marbleFate} at x=${measurement.facts.marbleRest.x}, y=${measurement.facts.marbleRest.y}.`);
  lines.push(`Marble touched: ${measurement.facts.touched.join(', ') || 'nothing'}.`);
  lines.push(`Report: ${measurement.summary}`);
  for (const c of measurement.conditions) if (!c.met) lines.push(`Condition not met: ${c.label} - ${c.detail}`);
  return lines.join('\n');
}
