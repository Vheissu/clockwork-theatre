// The live flows in a real browser: a written cue, taking a part out of the
// drawer, and what happens when the model cannot be reached.
import { startServer, openPage } from './harness.mjs';

const strip = (page) =>
  page.evaluate(() => `${document.getElementById('strip-state').textContent}: ${document.getElementById('strip-text').textContent}`);
const waitFor = (page, state, timeout = 90000) =>
  page.waitForFunction((s) => document.getElementById('strip').dataset.state === s, state, { timeout });

// --- 1. a live cue ---------------------------------------------------------
let server = await startServer({ port: 5392 });
let { browser, page, errors } = await openPage(server.base);
await page.getByRole('button', { name: 'Write a cue' }).click();
await page.getByLabel('Cue').fill('Ring the bell once, then raise the paper moon.');
await page.getByRole('button', { name: 'Rehearse' }).click();
await waitFor(page, 'pass');
const live = await page.evaluate(() => ({
  cue: window.theatre.state.cue,
  attempts: window.theatre.state.attempts.map((a) => ({ passed: a.result?.passed ?? false, parts: a.layout.parts.map((p) => p.type).join(',') })),
  layout: window.theatre.state.layout,
}));
console.log('live cue:', live.cue);
console.log('  attempts:', JSON.stringify(live.attempts));
console.log('  result:', await strip(page));
await page.screenshot({ path: 'tests/shots/live-1-passed.png' });
await waitFor(page, 'show');
await page.waitForFunction(() => !document.getElementById('replay').hidden, null, { timeout: 60000 });
console.log('  show:', await strip(page));
await page.screenshot({ path: 'tests/shots/live-2-show.png' });

// --- 2. take a part out of the drawer --------------------------------------
await page.waitForTimeout(800);
const before = await page.evaluate(() => ({ ...window.theatre.state.inventory }));
const target = live.layout.parts.find((p) => p.type === 'ramp') || live.layout.parts[0];
// aim at the middle of the ramp's plank, on the mechanical plane
const at = await page.evaluate((t) => {
  const dir = t.dir === 'left' ? -1 : 1;
  return window.theatre.theatre.screenPoint(t.x + (dir * t.run) / 2, t.y - t.drop / 2, 0);
}, target);
await page.mouse.move(at.x, at.y);
await page.waitForTimeout(250);
console.log('  tooltip:', await page.evaluate(() => document.getElementById('tooltip').textContent));
await page.mouse.click(at.x, at.y);
await page.waitForTimeout(400);
const after = await page.evaluate(() => ({ ...window.theatre.state.inventory }));
console.log(`  took out a ${target.type}:`, JSON.stringify(before), '->', JSON.stringify(after));
console.log('  strip:', await strip(page));
await page.screenshot({ path: 'tests/shots/live-3-removed.png' });

// The next rehearsal has to build without it.
await page.getByRole('button', { name: 'Rehearse again' }).click();
try {
  await waitFor(page, 'pass', 240000);
} catch (err) {
  console.log('  rebuild did not pass in time:', await strip(page));
  console.log('  attempts:', JSON.stringify(await page.evaluate(() => window.theatre.state.attempts.map((a) => a.result?.summary || a.problems))));
  throw err;
}
const rebuilt = await page.evaluate(() => window.theatre.state.layout.parts.map((p) => p.type + (p.slot ? ':' + p.slot : '')).join(', '));
console.log('  rebuilt from the remaining drawer:', rebuilt);
console.log('  result:', await strip(page));
const real = errors.filter((e) => !/Failed to load resource/.test(e));
console.log(real.length ? 'console errors: ' + real.join(' | ') : 'no console errors');
await browser.close();
server.stop();

// --- 3. the model cannot be reached ----------------------------------------
server = await startServer({ port: 5393, env: { OPENAI_API_KEY: '' } });
({ browser, page, errors } = await openPage(server.base));
await page.getByRole('button', { name: 'Run sample' }).click();
await waitFor(page, 'pass');
await waitFor(page, 'show');
await page.waitForFunction(() => !document.getElementById('replay').hidden, null, { timeout: 60000 });
await page.getByRole('button', { name: 'Write a cue' }).click();
await page.getByLabel('Cue').fill('Ring the bell once.');
await page.getByRole('button', { name: 'Rehearse' }).click();
await waitFor(page, 'fail', 20000);
console.log('no key:', await strip(page));
const kept = await page.evaluate(() => window.theatre.state.layout.parts.map((p) => p.id).join(','));
console.log('  last playable layout still on stage:', kept);
await page.screenshot({ path: 'tests/shots/live-4-nokey.png' });
const real2 = errors.filter((e) => !/Failed to load resource/.test(e));
console.log(real2.length ? 'console errors: ' + real2.join(' | ') : 'no console errors');
await browser.close();
server.stop();
