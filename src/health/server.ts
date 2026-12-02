import { createServer, type Server } from 'node:http';

/** Minimal HTTP server exposing `GET /healthz` for container health checks. */
export function startHealthServer(port: number, isHealthy: () => boolean): Server {
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      const healthy = isHealthy();
      res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: healthy ? 'ok' : 'unavailable' }));
      return;
    }
    res.writeHead(404).end();
  });
  server.listen(port);
  return server;
}
