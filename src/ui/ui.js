// The handful of DOM controls around the stage. No framework: the theatre is
// the interface, and these are the slips of paper that drive it.

import { PART_LABELS } from '../sim/parts.js';

const $ = (id) => document.getElementById(id);

export function createUI(handlers) {
  const el = {
    cueLine: $('cue-line'),
    strip: $('strip'),
    stripState: $('strip-state'),
    stripText: $('strip-text'),
    stripMarks: $('strip-marks'),
    runSample: $('run-sample'),
    writeCue: $('write-cue'),
    replay: $('replay'),
    mute: $('mute'),
    cueForm: $('cue-form'),
    cueInput: $('cue-input'),
    cueCancel: $('cue-cancel'),
    inventory: $('inventory'),
    drawerHint: $('drawer-hint'),
    attempts: $('attempts'),
    attemptList: $('attempt-list'),
    tooltip: $('tooltip'),
    stageWrap: $('stage-wrap'),
  };

  el.runSample.addEventListener('click', () => handlers.onRunSample());
  el.writeCue.addEventListener('click', () => handlers.onWriteCue());
  el.replay.addEventListener('click', () => handlers.onReplay());
  el.mute.addEventListener('click', () => handlers.onMute());
  el.cueCancel.addEventListener('click', () => handlers.onCancelCue());
  el.cueForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const cue = el.cueInput.value.trim();
    if (cue) handlers.onSubmitCue(cue);
  });

  const ui = {
    setCue(text) {
      el.cueLine.textContent = text ? `“${text}”` : '';
    },

    setStrip(state, stateLabel, text, conditions = []) {
      el.strip.dataset.state = state;
      el.stripState.textContent = stateLabel;
      el.stripText.textContent = text;
      el.stripMarks.replaceChildren();
      for (const c of conditions) {
        const li = document.createElement('li');
        li.dataset.met = String(Boolean(c.met));
        li.textContent = `${c.met ? '✓' : '✗'} ${c.label}`;
        li.title = c.detail || '';
        el.stripMarks.append(li);
      }
    },

    setBusy(busy) {
      for (const b of [el.runSample, el.writeCue, el.replay]) b.disabled = busy;
      el.cueInput.disabled = busy;
    },

    showCueForm(show, value = '') {
      el.cueForm.hidden = !show;
      if (show) {
        el.cueInput.value = value;
        el.cueInput.focus();
        el.cueInput.select();
      }
    },

    setReplay(label) {
      el.replay.hidden = !label;
      if (label) el.replay.textContent = label;
    },

    setMuted(muted) {
      el.mute.textContent = muted ? 'Sound off' : 'Sound on';
      el.mute.setAttribute('aria-pressed', String(muted));
    },

    // The drawer: what is left, and which parts the current layout is using.
    renderInventory(inventory, layout) {
      const inUse = new Map();
      for (const p of layout?.parts || []) {
        if (!inUse.has(p.type)) inUse.set(p.type, []);
        inUse.get(p.type).push(p);
      }
      el.inventory.replaceChildren();
      for (const [type, label] of Object.entries(PART_LABELS)) {
        const left = inventory[type] ?? 0;
        const used = inUse.get(type) || [];
        const li = document.createElement('li');
        const count = document.createElement('span');
        count.className = 'count';
        count.textContent = String(left);
        const name = document.createElement('span');
        name.className = `name${left === 0 && used.length === 0 ? ' gone' : ''}`;
        name.textContent = label + (used.length ? ` — ${used.length} on stage` : '');
        if (used.length) name.classList.add('inuse');
        li.append(count, name);
        if (used.length) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = 'take out';
          btn.setAttribute('aria-label', `Take the ${label.toLowerCase()} out of the drawer`);
          btn.addEventListener('click', () => handlers.onRemovePart(used[used.length - 1].id));
          li.append(btn);
        }
        el.inventory.append(li);
      }
      const spare = Object.values(inventory).reduce((a, b) => a + b, 0);
      el.drawerHint.textContent = spare
        ? 'Click a part on the stage to take it out of the drawer. The next rehearsal builds without it.'
        : 'The drawer is empty. Put a part back by reloading the page.';
    },

    renderAttempts(attempts, current) {
      el.attempts.hidden = attempts.length < 2;
      el.attemptList.replaceChildren();
      attempts.forEach((a, i) => {
        const li = document.createElement('li');
        li.dataset.current = String(i === current);
        li.dataset.pass = String(Boolean(a.result?.passed));
        const verdict = document.createElement('span');
        verdict.className = 'verdict';
        verdict.textContent = a.result ? (a.result.passed ? 'passed' : 'needs work') : 'rejected';
        const what = document.createElement('span');
        what.className = 'what';
        what.textContent = a.result ? a.result.summary : a.problems;
        li.append(verdict, what);
        if (a.machine) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = 'replay';
          btn.setAttribute('aria-label', `Replay attempt ${i + 1}`);
          btn.addEventListener('click', () => handlers.onReplayAttempt(i));
          li.append(btn);
        }
        el.attemptList.append(li);
      });
    },

    setTooltip(text, x, y) {
      if (!text) {
        el.tooltip.hidden = true;
        return;
      }
      el.tooltip.hidden = false;
      el.tooltip.textContent = text;
      const rect = el.stageWrap.getBoundingClientRect();
      el.tooltip.style.left = `${x - rect.left}px`;
      el.tooltip.style.top = `${y - rect.top}px`;
    },
  };

  return ui;
}
