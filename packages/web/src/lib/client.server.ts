import '@tanstack/react-start/server-only';
import { treaty } from '@elysiajs/eden';
import type { App } from '@elysium/backend/app';
import { appendResponseHeader } from '@tanstack/react-start/server';
import { normalizeResponse } from './api';
import { dispatchApi } from './api.server';

const inProcess = Object.assign(
  async (input: RequestInfo | URL, options?: RequestInit) => {
    const request = new Request(input, options);
    const { signal } = request;
    signal.throwIfAborted();
    const aborted = Promise.withResolvers<never>();
    const cancel = () => aborted.reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const response = await Promise.race([dispatchApi(request), aborted.promise]);
      if (response.status >= 300 && response.status < 400 && response.headers.has('location'))
        throw new Error('Unexpected API redirect');
      if (!response.body) return normalizeResponse(response);
      const body = response.body.pipeThrough(new TransformStream(), { signal });
      return await normalizeResponse(
        new Response(body, { headers: response.headers, status: response.status, statusText: response.statusText }),
      );
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  },
  { preconnect: fetch.preconnect },
);

export function createServerClient(request: Request) {
  const cookie = request.headers.get('cookie');
  return treaty<App>('http://localhost', {
    fetcher: inProcess,
    onResponse(response) {
      for (const cookie of response.headers.getSetCookie()) {
        appendResponseHeader('set-cookie', cookie);
      }
    },
    headers: cookie ? { cookie } : {},
    fetch: { cache: 'no-store', redirect: 'error' },
    onRequest: () => ({ signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]) }),
  });
}
