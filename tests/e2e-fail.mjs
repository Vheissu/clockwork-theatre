// A cue the drawer cannot satisfy: the loop should use its attempts, say so,
// and leave the last machine that worked on the stage.
import { startServer, openPage } from './harness.mjs';

const server = await startServer({ port: 5394 });
const { browser, page, errors } = await openPage(server.base);
const strip = () => page.evaluate(() => `${document.getElementById('strip-state').textContent}: ${document.getElementById('strip-text').textContent}`);

await page.getByRole('button', { name: 'Run sample' }).click();
await page.waitForFunction(() => document.getElementById('strip').dataset.state === 'pass', null, { timeout: 40000 });
await page.waitForFunction(() => !document.getElementById('replay').hidden, null, { timeout: 90000 });
console.log('sample:', await strip());

await page.getByRole('button', { name: 'Write a cue' }).click();
await page.getByLabel('Cue').fill('Ring the bell three times.');
await page.getByRole('button', { name: 'Rehearse' }).click();
await page.waitForFunction(() => document.getElementById('strip-state').textContent === 'Out of tries', null, { timeout: 480000 });
console.log('after the loop:', await strip());
const attempts = await page.evaluate(() => window.theatre.state.attempts.map((a) => a.result?.summary || a.problems));
console.log('attempts:');
for (const a of attempts) console.log('  -', a);
console.log('on stage now:', await page.evaluate(() => window.theatre.state.layout.parts.map((p) => p.id).join(',')));
await page.screenshot({ path: 'tests/shots/fail-out-of-tries.png' });

// A failed attempt can be replayed.
const buttons = page.getByRole('button', { name: /Replay attempt/ });
if (await buttons.count()) {
  await page.getByRole('button', { name: 'Replay attempt 1' }).click();
  await page.waitForTimeout(2500);
  console.log('replaying attempt 1:', await strip());
}
const real = errors.filter((e) => !/Failed to load resource/.test(e));
console.log(real.length ? 'console errors: ' + real.join(' | ') : 'no console errors');
await browser.close();
server.stop();
