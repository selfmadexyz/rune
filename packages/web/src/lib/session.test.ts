import { afterEach, expect, it, spyOn } from 'bun:test';
import { readSession } from './session.server';

const previous = process.env.API_INTERNAL_URL;
afterEach(() => {
  if (previous === undefined) delete process.env.API_INTERNAL_URL;
  else process.env.API_INTERNAL_URL = previous;
});

function request(cookie: string) {
  return new Request('https://untrusted.example/', {
    headers: { cookie, authorization: 'private', 'x-forwarded-host': 'untrusted.example' },
  });
}

it('keeps concurrent identities and renewed cookies separate and private', async () => {
  using api = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(req) {
      const cookie = req.headers.get('cookie');
      if (
        new URL(req.url).pathname !== '/api/auth/get-session' ||
        req.headers.has('authorization') ||
        req.headers.has('x-forwarded-host')
      )
        return new Response(null, { status: 400 });
      const response = Response.json({
        user: { name: cookie, email: 'u@example.org', id: 1 },
        session: { token: 'secret' },
      });
      response.headers.append('set-cookie', `${cookie}; HttpOnly`);
      response.headers.append('set-cookie', 'old=; Max-Age=0');
      return response;
    },
  });
  process.env.API_INTERNAL_URL = api.url.href;
  await Promise.all(
    ['sid=a', 'sid=b'].map(async (cookie) => {
      const cookies: string[] = [];
      const session = await readSession(request(cookie), (value) => cookies.push(value));
      expect(session).toEqual({ user: { name: cookie, email: 'u@example.org' } });
      expect(cookies).toEqual([`${cookie}; HttpOnly`, 'old=; Max-Age=0']);
    }),
  );
});

it('clears expired cookies only for confirmed absence and keeps failures retryable', async () => {
  using api = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(req) {
      const cookie = req.headers.get('cookie');
      if (cookie === 'redirect=1') return Response.redirect(new URL('/other', req.url));
      return Response.json(cookie === 'invalid=1' ? {} : null, {
        status: cookie === 'fail=1' ? 503 : 200,
        headers: { 'set-cookie': 'sid=; Max-Age=0' },
      });
    },
  });
  process.env.API_INTERNAL_URL = api.url.href;
  const cookies: string[] = [];
  const append = (value: string) => cookies.push(value);
  expect(await readSession(request('expired=1'), append)).toBeNull();
  expect(cookies).toEqual(['sid=; Max-Age=0']);
  cookies.length = 0;
  for (const value of ['fail=1', 'invalid=1', 'redirect=1']) {
    await expect(readSession(request(value), append)).rejects.toThrow('Try again');
  }
  expect(cookies).toEqual([]);
});

it('bounds a stalled request without clearing the session', async () => {
  process.env.API_INTERNAL_URL = 'https://internal.example';
  const deadline = new AbortController();
  const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
  const transport = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
  const cookies: string[] = [];
  try {
    await expect(readSession(request('sid=active'), (value) => cookies.push(value))).rejects.toThrow('Try again');
    expect(timeout).toHaveBeenCalledWith(5000);
    const options = transport.mock.calls[0]?.[1];
    expect(options?.cache).toBe('no-store');
    deadline.abort();
    expect(options?.signal?.aborted).toBe(true);
    expect(cookies).toEqual([]);
  } finally {
    transport.mockRestore();
    timeout.mockRestore();
  }
});
