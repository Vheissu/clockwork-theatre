// Walks the sample through a real browser: opening, rehearsal, show, ending.
// Usage: node tests/e2e.mjs [mobile]
import { startServer, openPage } from './harness.mjs';

const mobile = process.argv[2] === 'mobile';
const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const tag = mobile ? 'mobile' : 'desktop';
const server = await startServer();
const { browser, page, errors } = await openPage(server.base, size);
const shot = (name) => page.screenshot({ path: `tests/shots/${tag}-${name}.png` });
const strip = () => page.evaluate(() => `${document.getElementById('strip-state').textContent}: ${document.getElementById('strip-text').textContent}`);

await page.waitForTimeout(800);
await shot('1-opening');
console.log('opening strip:', await strip());

await page.getByRole('button', { name: 'Run sample' }).click();
await page.waitForTimeout(3800);
await shot('2-rehearsal');
console.log('during rehearsal:', await strip());

await page.waitForFunction(() => document.getElementById('strip').dataset.state === 'pass', null, { timeout: 30000 });
console.log('rehearsal result:', await strip());

await page.waitForFunction(() => document.getElementById('strip').dataset.state === 'show', null, { timeout: 30000 });
await page.waitForTimeout(3200);
await shot('3-show-early');
await page.waitForTimeout(3000);
await shot('4-show-late');
await page.waitForFunction(() => !document.getElementById('replay').hidden, null, { timeout: 40000 });
await page.waitForTimeout(600);
await shot('5-ending');
console.log('show result:', await strip());

// The same layout must give the same outcome on replay.
const first = await page.evaluate(() => JSON.stringify(window.theatre.state.attempts.at(-1).result.facts));
await page.getByRole('button', { name: 'Replay show' }).click();
await page.waitForFunction(() => !document.getElementById('replay').hidden && document.getElementById('strip').dataset.state === 'show', null, { timeout: 60000 });
const second = await page.evaluate(() => window.theatre.state.machine && JSON.stringify(window.theatre.state.attempts.at(-1).result.facts));
console.log('replay matches rehearsal:', first === second);

console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors');
await browser.close();
server.stop();
