type Listeners = { port: number; api: number; web: number };
type Relay = { upstream: WebSocket; queued: (string | ArrayBuffer)[] };

type ForwardingHeadersArgs = { request: Request; ip: string; host: string };

function forwardingHeaders({ request, ip, host }: ForwardingHeadersArgs) {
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

type UpgradeArgs = { request: Request; server: Bun.Server<Relay>; host: string; address: string };

async function upgrade({ request, server, host, address }: UpgradeArgs) {
  const protocol = request.headers.get('sec-websocket-protocol');
  if (request.headers.get('origin') !== `http://${host}` || (protocol !== 'vite-hmr' && protocol !== 'vite-ping'))
    return new Response('Invalid HMR handshake', { status: 403 });
  const upstream = new BunSocket(`ws://${address}`, {
    protocols: protocol,
    headers: { origin: `http://${host}`, host },
  });
  const queued: Relay['queued'] = [];
  upstream.binaryType = 'arraybuffer';
  upstream.onmessage = (event) => queued.push(event.data);
  const connected = await new Promise<boolean>((resolve) => {
    const timeout = setTimeout(() => resolve(false), 5000);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      resolve(ok);
    }
    upstream.onopen = () => finish(true);
    upstream.onerror = () => finish(false);
    upstream.onclose = () => finish(false);
  });
  if (!connected || upstream.readyState !== WebSocket.OPEN || request.signal.aborted) {
    upstream.close();
    return new Response('HMR upstream unavailable', { status: 502 });
  }
  if (server.upgrade(request, { data: { upstream, queued }, headers: { 'sec-websocket-protocol': protocol } })) return;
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
      const headers = forwardingHeaders({ request, ip: server.requestIP(request)?.address ?? '127.0.0.1', host });
      if (request.headers.get('upgrade')?.toLowerCase() === 'websocket' && !isApi) {
        return upgrade({ request, server, host, address });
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
        if (upstream.readyState !== WebSocket.OPEN) return socket.close();
        for (const data of queued.splice(0)) socket.send(data);
        upstream.onmessage = (event) => socket.send(event.data);
        upstream.onclose = () => socket.close();
        upstream.onerror = () => socket.close();
      },
      message(socket, data) {
        if (socket.data.upstream.readyState === WebSocket.OPEN) socket.data.upstream.send(data);
      },
      close(socket) {
        socket.data.upstream.close();
      },
    },
  });
}
