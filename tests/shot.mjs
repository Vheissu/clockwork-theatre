// Save a screenshot of the opening screen. Usage: node tests/shot.mjs [mobile] [out.png]
import { startServer, openPage } from './harness.mjs';

const size = process.argv[2] === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const out = process.argv[3] || 'tests/shots/opening.png';
const server = await startServer();
const { browser, page, errors } = await openPage(server.base, size);
await page.waitForTimeout(1200);
await page.screenshot({ path: out });
console.log('saved', out, errors.length ? 'errors: ' + errors.join(' | ') : 'no console errors');
await browser.close();
server.stop();
