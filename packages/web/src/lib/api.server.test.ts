import { expect, it, mock } from 'bun:test';
import { createServerEntry, getResponseHeaders } from '@tanstack/react-start/server';
import { dispatchApi, readSession } from './api.server';

const fetchApi = mock((request: Request) => Response.json({ url: request.url }));
mock.module('@backend/app', () => ({ app: { fetch: fetchApi } }));
const lookup = mock(async ({ headers }: { headers: Headers; returnHeaders: boolean }) => {
  const cookie = headers.get('cookie');
  if (cookie === 'sid=broken') throw new Error('Unavailable');
  const output = new Headers();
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
  const handle = createServerEntry({
    fetch: async () => {
      const user = await readSession();
      return Response.json({ user, cookies: getResponseHeaders().getSetCookie() });
    },
  });
  const res = await handle.fetch(
    new Request('https://public.example', { headers: { cookie: 'sid=one', authorization: 'private' } }),
    {},
  );
  expect(lookup.mock.calls[0]?.[0].returnHeaders).toBe(true);
  expect(Object.fromEntries(lookup.mock.calls[0]?.[0].headers ?? [])).toEqual({ cookie: 'sid=one' });
  expect(await res.json()).toEqual({
    user: { user: { name: 'Alice', email: 'a@example.org' } },
    cookies: ['renewed=1; HttpOnly', 'stale=; Max-Age=0'],
  });
  const guest = await handle.fetch(new Request('https://public.example'), {});
  expect(await guest.json()).toEqual({ user: null, cookies: ['renewed=1; HttpOnly', 'stale=; Max-Age=0'] });
  const broken = await handle.fetch(new Request('https://public.example', { headers: { cookie: 'sid=broken' } }), {});
  expect(broken.status).toBe(500);
});
