import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { startHealthServer } from './server.js';

let server: Server | undefined;

afterEach(() => {
  server?.close();
});

async function get(path: string, healthy: boolean) {
  server = startHealthServer(0, () => healthy);
  await new Promise((resolve) => server?.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return fetch(`http://127.0.0.1:${port}${path}`);
}

describe('startHealthServer', () => {
  it('reports healthy', async () => {
    const res = await get('/healthz', true);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('reports unhealthy', async () => {
    expect((await get('/healthz', false)).status).toBe(503);
  });

  it('returns 404 for other paths', async () => {
    expect((await get('/', true)).status).toBe(404);
  });
});
