import { vi } from 'vitest';

type Handler = unknown | ((body: unknown) => unknown);

// Test-only fetch stub keyed by "METHOD /path". A handler may return a promise to hold its answer back. A handler returning undefined answers 204; a missing route answers 404.
export function fakeServer(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    calls.push({ method, path, body });
    const key = `${method} ${path}`;
    if (!(key in routes)) return new Response(JSON.stringify({ detail: `No route for ${key}` }), { status: 404 });
    const handler = routes[key];
    const value = await (typeof handler === 'function' ? handler(body) : handler);
    if (value instanceof Response) return value;
    return value === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(value));
  }));
  return calls;
}
