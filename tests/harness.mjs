// Starts the built theatre on a spare port and opens it in a real browser.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

export async function startServer({ port = 5391, env = {} } = {}) {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const base = 'http://localhost:' + port;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(base + '/api/status');
      if (res.ok) return { base, child, log: () => log, stop: () => child.kill() };
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error('The server did not start: ' + log);
}

export async function openPage(base, { width = 1440, height = 900, scale = 2 } = {}) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.theatre && window.theatre.state.machine, null, { timeout: 15000 });
  return { browser, page, errors };
}
