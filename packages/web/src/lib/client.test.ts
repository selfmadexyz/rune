import { expect, it, spyOn } from 'bun:test';
import { appendResponseHeader, createServerEntry, getResponseHeaders } from '@tanstack/react-start/server';
import { unwrap } from './api';
import * as api from './api.server';
import { createBrowserClient, getClient } from './client';
import { createServerClient } from './client.server';

const incoming = new Request('https://public.example/posts');

it('uses the browser origin with credentials, so posts stay on the public site', async () => {
  const request = spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([{ id: 7 }]));
  try {
    const client = createBrowserClient('https://public.example:8443');
    expect(await unwrap(client.api.posts.get())).toMatchObject([{ id: 7 }]);
    expect(request).toHaveBeenCalledWith(
      'https://public.example:8443/api/posts',
      expect.objectContaining({ credentials: 'include' }),
    );
  } finally {
    request.mockRestore();
  }
});

it('dispatches SSR in process, so a private origin and network are unnecessary', async () => {
  using network = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network disabled'));
  using dispatch = spyOn(api, 'dispatchApi').mockResolvedValue(Response.json([{ id: 7 }]));
  expect(await unwrap(createServerClient(incoming).api.posts.get())).toMatchObject([{ id: 7 }]);
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(network).not.toHaveBeenCalled();
});

it('isolates cookies across concurrent SSR calls, so callers cannot impersonate one another', async () => {
  using _dispatch = spyOn(api, 'dispatchApi').mockImplementation(async (request) => {
    return Response.json([
      {
        id: 7,
        title: new URL(request.url).pathname,
        authorId: request.headers.get('cookie') ?? 'anonymous',
        body: [request.headers.get('authorization'), request.headers.get('x-forwarded-host')].filter(Boolean).join(','),
      },
    ]);
  });
  const first = createServerClient(
    new Request(incoming, {
      headers: {
        cookie: 'sid=one',
        authorization: 'private',
        'x-forwarded-host': 'evil.example',
      },
    }),
  );
  const second = createServerClient(new Request(incoming, { headers: { cookie: 'sid=two' } }));
  const anonymous = createServerClient(incoming);
  expect(
    await Promise.all([
      unwrap(first.api.posts.get()),
      unwrap(second.api.posts.get()),
      unwrap(anonymous.api.posts.get()),
    ]),
  ).toEqual([
    [{ id: 7, title: '/api/posts', authorId: 'sid=one', body: '' }],
    [{ id: 7, title: '/api/posts', authorId: 'sid=two', body: '' }],
    [{ id: 7, title: '/api/posts', authorId: 'anonymous', body: '' }],
  ]);
});

it('rejects redirects, so an API cannot redirect a session to another path', async () => {
  using _dispatch = spyOn(api, 'dispatchApi').mockImplementation(async (request) => {
    return new URL(request.url).pathname === '/api/posts'
      ? Response.redirect(new URL('/other', request.url))
      : Response.json([{ id: 7 }]);
  });
  await expect(unwrap(createServerClient(incoming).api.posts.get())).rejects.toThrow('The API is unavailable');
});

it('distinguishes upstream errors from connection failures, so only HTTP responses have a status', async () => {
  using dispatch = spyOn(api, 'dispatchApi').mockImplementation(async () =>
    Response.json({ message: 'Maintenance' }, { status: 503 }),
  );
  const client = createServerClient(incoming);
  await expect(unwrap(client.api.posts.get())).rejects.toMatchObject({
    status: 503,
    message: 'Maintenance',
  });
  dispatch.mockRejectedValue(new Error('unavailable'));
  await expect(unwrap(client.api.posts.get())).rejects.toMatchObject({
    status: undefined,
    message: 'The API is unavailable',
  });
});

it('bounds each SSR call and honors cancellation, so slow responses cannot hang rendering', async () => {
  const upstream = new AbortController();
  const deadline = new AbortController();
  const timeout = spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
  const transport = spyOn(api, 'dispatchApi')
    .mockResolvedValueOnce(Response.json([{ id: 7 }]))
    .mockResolvedValueOnce(Response.json([{ id: 8 }]));
  try {
    const client = createServerClient(new Request(incoming, { signal: upstream.signal }));
    await client.api.posts.get();
    expect(timeout).toHaveBeenCalledWith(5000);
    const options = transport.mock.calls[0]?.[0];
    expect(options?.headers.has('authorization')).toBe(false);
    expect(options?.signal?.aborted).toBe(false);
    deadline.abort();
    expect(options?.signal?.aborted).toBe(true);

    timeout.mockReturnValue(new AbortController().signal);
    await client.api.posts.get();
    const next = transport.mock.calls[1]?.[0]?.signal;
    expect(next?.aborted).toBe(false);
    upstream.abort();
    expect(next?.aborted).toBe(true);
  } finally {
    transport.mockRestore();
    timeout.mockRestore();
  }
});

it('retains the upstream status when JSON breaks, so a gateway failure stays distinguishable', async () => {
  using _dispatch = spyOn(api, 'dispatchApi').mockImplementation(
    async () =>
      new Response('{', {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  await expect(unwrap(createServerClient(incoming).api.posts.get())).rejects.toMatchObject({
    status: 503,
    message: 'The request failed',
  });
});

it('keeps renewed cookies separate, so SSR preserves both the session and existing response cookies', async () => {
  using _dispatch = spyOn(api, 'dispatchApi').mockImplementation(async () => {
    const headers = new Headers();
    headers.append('set-cookie', 'session=new; HttpOnly');
    headers.append('set-cookie', 'old=; Max-Age=0');
    return Response.json([{ id: 7 }], { headers });
  });
  let cookies: string[] = [];
  const handle = createServerEntry({
    fetch: async () => {
      appendResponseHeader('set-cookie', 'other=existing');
      const posts = await unwrap(getClient().api.posts.get());
      cookies = getResponseHeaders().getSetCookie();
      return Response.json(posts);
    },
  });
  const result = await handle.fetch(incoming, {});
  expect(await result.json()).toEqual([{ id: 7 }]);
  expect(cookies).toEqual(['other=existing', 'session=new; HttpOnly', 'old=; Max-Age=0']);
});

it.each(['application/json', 'text/plain'])(
  'preserves a 503 when reading %s fails, so a stream error cannot hide the HTTP status',
  async (contentType) => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new DOMException('Body timed out', 'TimeoutError'));
      },
    });
    const response = new Response(body, {
      status: 503,
      headers: { 'Content-Type': contentType },
    });
    const transport = spyOn(globalThis, 'fetch').mockResolvedValue(response);
    try {
      const client = createBrowserClient('https://public.example');
      await expect(unwrap(client.api.posts.get())).rejects.toMatchObject({
        status: 503,
        message: 'The request failed',
      });
    } finally {
      transport.mockRestore();
    }
  },
);

it('leaves successful responses untouched, so malformed success data still fails parsing', async () => {
  const transport = spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('{', { headers: { 'content-type': 'application/json' } }),
  );
  try {
    await expect(createBrowserClient('https://public.example').api.posts.get()).rejects.toThrow(SyntaxError);
  } finally {
    transport.mockRestore();
  }
});

it('forwards cleared cookies on broken error responses, so the browser drops expired sessions', async () => {
  const transport = spyOn(api, 'dispatchApi').mockResolvedValue(
    new Response('{', {
      status: 401,
      headers: {
        'content-type': 'application/json',
        'set-cookie': 'session=; Max-Age=0',
      },
    }),
  );
  try {
    let cookies: string[] = [];
    const handle = createServerEntry({
      fetch: async () => {
        const result = await getClient().api.posts.get();
        cookies = getResponseHeaders().getSetCookie();
        return Response.json({ status: result.status });
      },
    });
    const result = await handle.fetch(incoming, {});
    expect(await result.json()).toEqual({ status: 401 });
    expect(cookies).toEqual(['session=; Max-Age=0']);
  } finally {
    transport.mockRestore();
  }
});

it('stops cancelled reads before dispatch and during a pending call, so SSR cannot hang', async () => {
  const started = Promise.withResolvers<void>();
  using dispatch = spyOn(api, 'dispatchApi').mockImplementation(() => {
    started.resolve();
    return new Promise<Response>(() => {});
  });
  const cancelled = new Request(incoming, { signal: AbortSignal.abort() });
  await expect(unwrap(createServerClient(cancelled).api.posts.get())).rejects.toThrow('The API is unavailable');
  expect(dispatch).not.toHaveBeenCalled();
  const controller = new AbortController();
  const pending = unwrap(createServerClient(new Request(incoming, { signal: controller.signal })).api.posts.get());
  await started.promise;
  controller.abort();
  await expect(pending).rejects.toThrow('The API is unavailable');
  expect(dispatch).toHaveBeenCalledTimes(1);
}, 1500);

it('cancels a stalled API body, so receiving headers cannot disable the SSR deadline', async () => {
  const controller = new AbortController();
  const started = Promise.withResolvers<void>();
  using _dispatch = spyOn(api, 'dispatchApi').mockImplementation(
    async () =>
      new Response(
        new ReadableStream({
          pull() {
            started.resolve();
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      ),
  );
  const result = unwrap(createServerClient(new Request(incoming, { signal: controller.signal })).api.posts.get());
  await started.promise;
  controller.abort();
  await expect(result).rejects.toThrow();
}, 1500);

it('retains a bodyless JSON 401, so an expired session is distinguishable from an outage', async () => {
  using _dispatch = spyOn(api, 'dispatchApi').mockImplementation(
    async () => new Response(null, { status: 401, headers: { 'Content-Type': 'application/json' } }),
  );
  await expect(unwrap(createServerClient(incoming).api.posts.get())).rejects.toMatchObject({
    status: 401,
    message: 'The request failed',
  });
});
