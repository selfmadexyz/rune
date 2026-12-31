import { expect, test } from 'bun:test';
import { createHandler } from './runtime';

test('streamed responses keep separate cookies, so the first chunk arrives before completion', async () => {
  const stream = new TransformStream();
  const writer = stream.writable.getWriter();
  const headers = new Headers();
  headers.append('Set-Cookie', 'a=1; HttpOnly');
  headers.append('Set-Cookie', 'b=2; HttpOnly');
  const response = await createHandler(
    new Map(),
    async () => new Response(stream.readable, { headers, status: 201 }),
  )(new Request('https://example.org/sign-in'));
  expect(response.status).toBe(201);
  expect(response.headers.getSetCookie()).toEqual(['a=1; HttpOnly', 'b=2; HttpOnly']);
  const reader = response.body?.getReader();
  const first = new TextEncoder().encode('first');
  const write = writer.write(first);
  expect((await reader?.read())?.value).toEqual(first);
  await write;
  await writer.close();
});

test('static delivery respects method and path, so private or missing responses are never immutable', async () => {
  const files = new Map(
    ['/assets/a.js', '/logo192.png', '/manifest.json', '/get-started'].map((path) => [path, new Blob(['ok'])]),
  );
  const get = (path: string, method = 'GET') =>
    createHandler(files, async () => new Response('dynamic'))(new Request(`https://example.org${path}`, { method }));
  expect(await (await get('/get-started/')).text()).toBe('ok');
  expect(await (await get('/get-started', 'POST')).text()).toBe('dynamic');
  expect((await get('/assets/a.js')).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  expect((await get('/logo192.png')).headers.get('cache-control')).toBe(
    'public, max-age=86400, stale-while-revalidate=604800',
  );
  expect((await get('/manifest.json')).headers.get('cache-control')).toBe(
    'public, max-age=3600, stale-while-revalidate=86400',
  );
  const missing = await get('/assets/not-found.js');
  expect(missing.status).toBe(404);
  expect(missing.headers.get('cache-control')).toBe('no-store');
  const page = await get('/posts');
  expect(page.headers.get('cache-control')).toBe('no-store');
  expect(page.headers.get('x-content-type-options')).toBe('nosniff');
  expect(page.headers.get('x-frame-options')).toBe('DENY');
  expect(page.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(page.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
});

test('unexpected failures keep the response policy, so internal details stay private', async () => {
  const request = new Request('https://example.org/robots.txt');
  const response = await createHandler(new Map(), async () => {
    throw new Error('secret');
  })(request);
  expect(response.status).toBe(500);
  expect(await response.text()).toBe('Internal Server Error');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('x-frame-options')).toBe('DENY');
});

test('missing icons and metadata writes bypass public caching, so only successful reads are shared', async () => {
  for (const [path, method, status] of [
    ['/favicon.ico', 'GET', 404],
    ['/favicon.ico', 'GET', 200],
    ['/robots.txt', 'GET', 500],
    ['/sitemap.xml', 'POST', 200],
  ] as const) {
    const response = await createHandler(
      new Map(),
      async () => new Response(null, { status }),
    )(new Request(`https://example.org${path}`, { method }));
    expect(response.headers.get('cache-control')).toBe('no-store');
  }
  expect(
    (
      await createHandler(
        new Map([['/', new Blob(['ok'])]]),
        async () => new Response('dynamic'),
      )(new Request('https://example.org/', { method: 'HEAD' }))
    ).body,
  ).toBeNull();
});

test('dynamic HEAD cancels the stream without waiting, so the renderer can release its resources', async () => {
  const cleanup = Promise.withResolvers<void>();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
      return cleanup.promise;
    },
  });
  const handle = createHandler(
    new Map(),
    async () => new Response(stream, { status: 202, headers: { 'Content-Type': 'text/html' } }),
  );
  try {
    const response = await handle(new Request('https://example.org/sign-in', { method: 'HEAD' }));
    expect(response.status).toBe(202);
    expect(response.headers.get('content-type')).toBe('text/html');
    expect(response.body).toBeNull();
    expect(cancelled).toBe(true);
  } finally {
    cleanup.resolve();
  }
});
