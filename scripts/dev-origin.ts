type Listeners = { port: number; api: number; web: number };
type Relay = { upstream: WebSocket; queued: (string | Uint8Array<ArrayBuffer>)[] };

function forwardingHeaders(request: Request, ip: string, host: string) {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) {
    if (
      name.startsWith('x-forwarded-') ||
      [
        'forwarded',
        'cf-connecting-ip',
        'true-client-ip',
        'connection',
        'transfer-encoding',
        'upgrade',
        'keep-alive',
        'proxy-authorization',
      ].includes(name)
    )
      headers.delete(name);
  }
  headers.set('host', host);
  headers.set('x-forwarded-host', host);
  headers.set('x-forwarded-proto', 'http');
  headers.set('x-forwarded-for', ip);
  headers.set('x-real-ip', ip);
  return headers;
}

export const BunSocket = WebSocket as typeof WebSocket & {
  new (url: string, options: Bun.WebSocketOptions): WebSocket;
};

function upgrade(request: Request, server: Bun.Server<Relay>, host: string, address: string) {
  const protocol = request.headers.get('sec-websocket-protocol');
  if (request.headers.get('origin') !== `http://${host}` || (protocol !== 'vite-hmr' && protocol !== 'vite-ping'))
    return new Response('Invalid HMR handshake', { status: 403 });
  const upstream = new BunSocket(`ws://${address}`, {
    protocols: protocol,
    headers: { origin: `http://${host}`, host },
  });
  if (server.upgrade(request, { data: { upstream, queued: [] }, headers: { 'sec-websocket-protocol': protocol } }))
    return;
  upstream.close();
  return new Response('Upgrade failed', { status: 400 });
}

export function startOrigin({ port, api, web }: Listeners) {
  return Bun.serve({
    hostname: '127.0.0.1',
    port,
    idleTimeout: 0,
    async fetch(request, server) {
      const host = `localhost:${server.port}`;
      if (request.headers.get('host') !== host) return new Response('Invalid host', { status: 403 });
      const url = new URL(request.url);
      const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
      const address = `127.0.0.1:${isApi ? api : web}${url.pathname}${url.search}`;
      const headers = forwardingHeaders(request, server.requestIP(request)?.address ?? '127.0.0.1', host);
      if (request.headers.get('upgrade')?.toLowerCase() === 'websocket' && !isApi) {
        return upgrade(request, server, host, address);
      }
      try {
        return await fetch(`http://${address}`, {
          method: request.method,
          headers,
          body: request.body,
          redirect: 'manual',
          decompress: false,
          signal: request.signal,
        });
      } catch {
        return new Response('Upstream unavailable', { status: 502 });
      }
    },
    websocket: {
      data: {} as Relay,
      open(socket) {
        const { upstream, queued } = socket.data;
        upstream.binaryType = 'arraybuffer';
        upstream.onopen = () => {
          for (const data of queued.splice(0)) upstream.send(data);
        };
        upstream.onmessage = (event) => socket.send(event.data);
        upstream.onclose = () => socket.close();
        upstream.onerror = () => socket.close();
      },
      message(socket, data) {
        const { upstream, queued } = socket.data;
        if (upstream.readyState === WebSocket.CONNECTING)
          queued.push(typeof data === 'string' ? data : new Uint8Array(data));
        else upstream.send(data);
      },
      close(socket) {
        socket.data.upstream.close();
      },
    },
  });
}
