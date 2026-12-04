// Talks to the theatre's own server. The model credentials stay there.

async function request(path, options = {}, timeout = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(path, { ...options, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('The request timed out.');
    if (err instanceof TypeError) throw new Error('Could not reach the theatre server.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function getStatus() {
  return request('/api/status', {}, 8000);
}

export function requestLayout(body) {
  return request(
    '/api/layout',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    70000,
  );
}
