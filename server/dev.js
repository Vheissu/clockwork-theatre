// Development: run the API on 5174 and Vite on 5173 in one terminal.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const children = [];

function run(cmd, args, env) {
  const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
  children.push(child);
  child.on('exit', (code) => {
    if (code) console.error(`${cmd} exited with ${code}`);
  });
  return child;
}

run(process.execPath, ['server/index.js'], { PORT: '5174', API_ONLY: '1' });
run(process.execPath, ['node_modules/vite/bin/vite.js'], {});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    for (const c of children) c.kill(sig);
    process.exit(0);
  });
}
