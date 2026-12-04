// Serves the built theatre and keeps the model credentials on the server.
// The browser never sees the API key: it posts a cue and gets a layout back.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SYSTEM_PROMPT, LAYOUT_SCHEMA, tidyLayout, userMessage } from './prompt.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dist = path.join(root, 'dist');

loadDotEnv(path.join(root, '.env'));

const PORT = Number(process.env.PORT || 5173);
const MODEL = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
const EFFORT = process.env.OPENAI_REASONING_EFFORT || 'low';
const TIMEOUT_MS = Number(process.env.OPENAI_TIMEOUT_MS || 45000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function loadDotEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || match[1] in process.env) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

async function readJson(req, limit = 256 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function outputText(data) {
  for (const item of data.output || []) {
    if (item.type !== 'message') continue;
    for (const part of item.content || []) {
      if (part.type === 'output_text' && typeof part.text === 'string') return part.text;
      if (part.type === 'refusal') return null;
    }
  }
  return null;
}

async function askModel(body, { tries = 2 } = {}) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    const err = new Error('No OPENAI_API_KEY is set on the server, so live cues cannot be built.');
    err.status = 503;
    throw err;
  }
  const payload = {
    model: MODEL,
    input: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userMessage(body) },
    ],
    text: {
      format: { type: 'json_schema', name: 'stage_layout', schema: LAYOUT_SCHEMA, strict: true },
    },
    max_output_tokens: 8000,
  };
  if (EFFORT && EFFORT !== 'none') payload.reasoning = { effort: EFFORT };

  const started = Date.now();
  let text = null;
  let data = null;
  for (let attempt = 1; attempt <= tries && !text; attempt++) {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || `The model request failed with status ${res.status}.`);
      err.status = res.status === 429 ? 429 : 502;
      throw err;
    }
    text = outputText(data);
    if (!text) {
      console.warn(
        'No layout in the model response:',
        JSON.stringify({ status: data.status, incomplete: data.incomplete_details, output: (data.output || []).map((o) => o.type) }),
      );
    }
  }
  if (!text) {
    const err = new Error(
      data?.status === 'incomplete'
        ? 'The model ran out of room before it finished the layout.'
        : 'The model did not return a layout for that cue.',
    );
    err.status = 502;
    throw err;
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    const err = new Error('The model returned something that was not a layout.');
    err.status = 502;
    throw err;
  }
  return {
    layout: tidyLayout(raw),
    model: data.model || MODEL,
    ms: Date.now() - started,
    usage: data.usage ? { input: data.usage.input_tokens, output: data.usage.output_tokens } : null,
  };
}

async function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(dist, rel);
  if (!file.startsWith(dist)) return send(res, 403, 'Forbidden');
  try {
    const info = await stat(file);
    if (info.isDirectory()) throw new Error('directory');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': rel === 'index.html' ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(body);
  } catch {
    // Single page app: unknown paths fall back to the shell.
    try {
      const body = await readFile(path.join(dist, 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch {
      send(res, 404, 'Build the theatre first: npm run build');
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/status' && req.method === 'GET') {
      return send(res, 200, {
        live: Boolean(process.env.OPENAI_API_KEY),
        model: MODEL,
        effort: EFFORT,
      });
    }
    if (url.pathname === '/api/layout' && req.method === 'POST') {
      const body = await readJson(req);
      if (typeof body.cue !== 'string' || !body.cue.trim()) return send(res, 400, { error: 'A cue is required.' });
      if (body.cue.length > 400) return send(res, 400, { error: 'That cue is too long.' });
      const result = await askModel({
        cue: body.cue.trim(),
        inventory: body.inventory && typeof body.inventory === 'object' ? body.inventory : {},
        attempt: Number(body.attempt) || 1,
        previous: body.previous || null,
        measured: typeof body.measured === 'string' ? body.measured.slice(0, 4000) : null,
        problems: typeof body.problems === 'string' ? body.problems.slice(0, 2000) : null,
      });
      return send(res, 200, result);
    }
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Unknown endpoint.' });
    if (process.env.API_ONLY === '1') return send(res, 404, 'API only');
    return await serveStatic(req, res, url.pathname);
  } catch (err) {
    const status = err.status || (err.name === 'TimeoutError' ? 504 : 500);
    const message =
      err.name === 'TimeoutError'
        ? 'The model took too long to answer.'
        : err.message || 'Something went wrong on the server.';
    return send(res, status, { error: message });
  }
});

server.listen(PORT, () => {
  const live = process.env.OPENAI_API_KEY ? `live requests on ${MODEL}` : 'no OPENAI_API_KEY: the labelled sample only';
  console.log(`Clockwork Theatre on http://localhost:${PORT} (${live})`);
});
