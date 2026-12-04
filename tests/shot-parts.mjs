// Stage a layout that uses every kind of part and photograph it.
import { startServer, openPage } from './harness.mjs';

const server = await startServer({ port: 5396 });
const { browser, page, errors } = await openPage(server.base);
const problems = await page.evaluate(() =>
  window.theatre.stageLayout({
    parts: [
      { id: 'lever-a', type: 'lever', x: -6.2, y: 3.9, length: 2.6, tilt: 0.3, dir: 'right' },
      { id: 'ramp-a', type: 'ramp', x: -4.4, y: 3.4, run: 5.6, drop: 0.4, dir: 'right' },
      { id: 'stop-a', type: 'stop', x: -1.6, height: 0.9, base: 0 },
      { id: 'striker-above', type: 'striker', slot: 'above' },
      { id: 'striker-below', type: 'striker', slot: 'below' },
      { id: 'linkage', type: 'linkage' },
    ],
    marble: { on: 'lever-a' },
  }),
);
console.log('layout problems:', problems.length ? problems : 'none');
await page.waitForTimeout(700);
await page.screenshot({ path: 'tests/shots/parts.png' });
console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors');
await browser.close();
server.stop();
