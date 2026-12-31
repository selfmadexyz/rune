import { expect, it, mock } from 'bun:test';
import { createServerEntry, getResponseHeaders } from '@tanstack/react-start/server';
import { dispatchApi, readSession } from './api.server';

const fetchApi = mock((request: Request) => Response.json({ url: request.url }));
mock.module('@backend/app', () => ({ app: { fetch: fetchApi } }));
const started = Promise.withResolvers<void>();
const release = Promise.withResolvers<void>();
const lookup = mock(async ({ headers }: { headers: Headers; returnHeaders: boolean }) => {
  const cookie = headers.get('cookie');
  if (cookie === 'sid=broken') throw new Error('Unavailable');
  if (cookie === 'sid=slow') {
    started.resolve();
    await release.promise;
  }
  const output = new Headers();
  if (cookie === 'sid=two') {
    output.append('set-cookie', 'renewed=2; HttpOnly');
    output.append('set-cookie', 'other=; Max-Age=0');
    return { headers: output, response: { user: { name: 'Bob', email: 'b@example.org' } } };
  }
  output.append('set-cookie', 'renewed=1; HttpOnly');
  output.append('set-cookie', 'stale=; Max-Age=0');
  return {
    headers: output,
    response: cookie
      ? { session: { token: 'hidden' }, user: { name: 'Alice', email: 'a@example.org', id: 'hidden' } }
      : null,
  };
});
mock.module('@backend/modules/auth/auth', () => ({ auth: { api: { getSession: lookup } } }));

it('passes the original request to the API, so in-process calls keep methods and bodies', async () => {
  const request = new Request('http://localhost/api/posts', { method: 'POST', body: 'data' });
  expect(await (await dispatchApi(request)).json()).toEqual({ url: 'http://localhost/api/posts' });
  expect(fetchApi.mock.calls[0]?.[0]).toBe(request);
});

it('limits session input and output, so secrets stay server-side and cookie updates survive', async () => {
  lookup.mockClear();
  const handle = createServerEntry({
    fetch: async () => {
      const user = await readSession();
      return Response.json({ user, cookies: getResponseHeaders().getSetCookie() });
    },
  });
  const response = await handle.fetch(
    new Request('https://public.example', { headers: { cookie: 'sid=one', authorization: 'private' } }),
    {},
  );
  expect(lookup.mock.calls[0]?.[0].returnHeaders).toBe(true);
  expect(Object.fromEntries(lookup.mock.calls[0]?.[0].headers ?? [])).toEqual({ cookie: 'sid=one' });
  expect(await response.json()).toEqual({
    user: { user: { name: 'Alice', email: 'a@example.org' } },
    cookies: ['renewed=1; HttpOnly', 'stale=; Max-Age=0'],
  });
  const guest = await handle.fetch(new Request('https://public.example'), {});
  expect(await guest.json()).toEqual({ user: null, cookies: ['renewed=1; HttpOnly', 'stale=; Max-Age=0'] });
  const broken = await handle.fetch(new Request('https://public.example', { headers: { cookie: 'sid=broken' } }), {});
  expect(broken.status).toBe(500);
});

it('interleaves two session reads, so identities and renewal headers stay with their requests', async () => {
  lookup.mockClear();
  const entry = createServerEntry({
    fetch: async () => {
      const session = await readSession();
      return Response.json({ session, cookies: getResponseHeaders().getSetCookie() });
    },
  });
  const read = (cookie: string) => entry.fetch(new Request('https://public.example', { headers: { cookie } }), {});
  const slow = read('sid=slow');
  await started.promise;
  try {
    const fast = await read('sid=two');
    expect(await fast.json()).toEqual({
      session: { user: { name: 'Bob', email: 'b@example.org' } },
      cookies: ['renewed=2; HttpOnly', 'other=; Max-Age=0'],
    });
  } finally {
    release.resolve();
  }
  expect(await (await slow).json()).toEqual({
    session: { user: { name: 'Alice', email: 'a@example.org' } },
    cookies: ['renewed=1; HttpOnly', 'stale=; Max-Age=0'],
  });
  expect(lookup.mock.calls.map(([input]) => input.headers.get('cookie'))).toEqual(['sid=slow', 'sid=two']);
});
