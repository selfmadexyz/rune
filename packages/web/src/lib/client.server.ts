import '@tanstack/react-start/server-only';
import { treaty } from '@elysiajs/eden';
import type { App } from '@elysium/backend/app';
import { appendResponseHeader } from '@tanstack/react-start/server';
import { edenFetcher } from './api';
import { apiOrigin } from './origin.server';

export function createServerClient(request: Request) {
  const cookie = request.headers.get('cookie');
  return treaty<App>(apiOrigin(), {
    fetcher: edenFetcher,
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
