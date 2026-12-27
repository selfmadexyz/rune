import { expect, test } from 'bun:test';
import { BunSocket, startOrigin } from './dev-origin';

function fixture() {
  const api = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname === '/api/missing') return new Response('api', { status: 404 });
      if (new URL(request.url).pathname === '/api/auth/done')
        return new Response(null, { status: 302, headers: { location: '/posts' } });
      const headers = new Headers();
      headers.append('set-cookie', 'a=1; HttpOnly');
      headers.append('set-cookie', 'b=2; HttpOnly');
      return Response.json(
        {
          url: request.url,
          method: request.method,
          headers: Object.fromEntries(request.headers),
          body: await request.text(),
        },
        { headers },
      );
    },
  });
  let attempts = 0;
  const web = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request, server) {
      if (request.headers.has('upgrade')) attempts++;
      const protocol = request.headers.get('sec-websocket-protocol');
      if (protocol && server.upgrade(request, { headers: { 'sec-websocket-protocol': protocol } })) return;
      return new Response('web');
    },
    websocket: {
      message(socket, message) {
        socket.send(message);
      },
    },
  });
  const origin = startOrigin({ port: 0, api: Number(api.port), web: Number(web.port) });
  return {
    url: `http://localhost:${origin.port}`,
    web,
    attempts: () => attempts,
    stop() {
      origin.stop(true);
      web.stop(true);
      api.stop(true);
    },
  };
}

test('routes whole API segments, including OPTIONS and 404s, independently of web', async () => {
  const { url, web, stop } = fixture();
  try {
    for (const path of ['/posts/3', '/apiary', '/@vite/client', '/_serverFn/test']) {
      expect(await (await fetch(url + path)).text()).toBe('web');
    }
    await web.stop(true);
    const missing = await fetch(`${url}/api/missing`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('api');
    const preflight = await fetch(`${url}/api`, { method: 'OPTIONS' });
    expect(await preflight.json()).toMatchObject({ method: 'OPTIONS' });
    expect((await fetch(`${url}/`)).status).toBe(502);
  } finally {
    stop();
  }
});

test('preserves cookies and callback query while replacing client supplied forwarding data', async () => {
  const { url, stop } = fixture();
  try {
    const redirect = await fetch(`${url}/api/auth/done`, { redirect: 'manual' });
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get('location')).toBe('/posts');
    const invalid = await fetch(`${url}/api`, { headers: { host: 'untrusted.invalid' } });
    expect(invalid.status).toBe(403);
    const callback = `${url}/api/auth/callback/google?state=a%2Fb`;
    const result = await fetch(callback, {
      method: 'POST',
      body: 'data',
      headers: {
        cookie: 'sid=abc',
        'x-forwarded-for': '192.0.2.1',
        'x-real-ip': '192.0.2.1',
        forwarded: 'for=bad',
        'x-forwarded-proto': 'https',
      },
    });
    expect(result.headers.getSetCookie()).toEqual(['a=1; HttpOnly', 'b=2; HttpOnly']);
    const data = (await result.json()) as { headers: Record<string, string> };
    expect(data).toMatchObject({
      url: callback,
      body: 'data',
      method: 'POST',
      headers: {
        cookie: 'sid=abc',
        'x-forwarded-for': '127.0.0.1',
        'x-real-ip': '127.0.0.1',
        'x-forwarded-proto': 'http',
        'x-forwarded-host': new URL(url).host,
      },
    });
    expect(data.headers.forwarded).toBeUndefined();
  } finally {
    stop();
  }
});

test('relays Vite HMR messages both ways', async () => {
  const { url, stop } = fixture();
  const socket = new BunSocket(`${url.replace('http:', 'ws:')}/?token=demo`, {
    protocols: 'vite-hmr',
    headers: { origin: url },
  });
  try {
    const echoed = await new Promise((resolve, reject) => {
      socket.onopen = () => socket.send('ping');
      socket.onmessage = (event) => resolve(event.data);
      socket.onerror = reject;
      socket.onclose = reject;
    });
    expect(socket.protocol).toBe('vite-hmr');
    expect(echoed).toBe('ping');
  } finally {
    socket.close();
    stop();
  }
});

test('rejects invalid HMR handshakes before contacting Vite', async () => {
  const { url, attempts, stop } = fixture();
  try {
    for (const [origin, protocol] of [
      ['', 'vite-hmr'],
      ['https://foreign.invalid', 'vite-ping'],
      [url, 'unexpected'],
    ] as const) {
      const headers = new Headers({
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'sec-websocket-protocol': protocol,
      });
      if (origin) headers.set('origin', origin);
      const response = await fetch(url, { headers });
      expect(response.status).toBe(403);
      await response.body?.cancel();
    }
    expect(attempts()).toBe(0);
  } finally {
    stop();
  }
});

for (const online of [true, false]) {
  test(`vite-ping reports readiness only when the watcher accepts the handshake (online=${online})`, async () => {
    const { url, web, stop } = fixture();
    if (!online) web.stop(true);
    const socket = new BunSocket(url.replace('http:', 'ws:'), {
      protocols: 'vite-ping',
      headers: { origin: url },
    });
    try {
      const opened = await new Promise<boolean>((resolve) => {
        socket.onopen = () => resolve(true);
        socket.onerror = socket.onclose = () => resolve(false);
      });
      expect(opened).toBe(online);
    } finally {
      socket.close();
      stop();
    }
  });
}
