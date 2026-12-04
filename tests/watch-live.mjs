// Watch a live cue run and print the strip every few seconds.
import { startServer, openPage } from './harness.mjs';

const cue = process.argv[2] || 'Ring the bell three times.';
const seconds = Number(process.argv[3] || 120);
const server = await startServer({ port: 5395 });
const { browser, page } = await openPage(server.base);
await page.getByRole('button', { name: 'Write a cue' }).click();
await page.getByLabel('Cue').fill(cue);
await page.getByRole('button', { name: 'Rehearse' }).click();
for (let t = 0; t < seconds; t += 6) {
  await page.waitForTimeout(6000);
  const s = await page.evaluate(() => ({
    strip: `${document.getElementById('strip-state').textContent}: ${document.getElementById('strip-text').textContent}`,
    attempts: window.theatre.state.attempts.length,
    last: window.theatre.state.attempts.at(-1)?.result?.summary || window.theatre.state.attempts.at(-1)?.problems || null,
    busy: window.theatre.state.busy,
    running: window.theatre.state.running,
    simT: window.theatre.theatre.world ? window.theatre.theatre.world.t.toFixed(2) : null,
    finished: window.theatre.theatre.world ? window.theatre.theatre.world.finished : null,
  }));
  console.log(`t=${t + 6}s`, JSON.stringify(s));
  if (s.strip.startsWith('Out of tries') || s.strip.startsWith('Passed')) break;
}
await browser.close();
console.log('server log:', server.log().trim().split('\n').slice(-6).join('\n'));
server.stop();
