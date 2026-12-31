import '@tanstack/react-start/server-only';
import { appendResponseHeader, getRequestHeaders } from '@tanstack/react-start/server';

export async function dispatchApi(request: Request) {
  const { app } = await import('@backend/app');
  return app.fetch(request);
}

export async function readSession() {
  const headers = new Headers();
  const cookie = getRequestHeaders().get('cookie');
  if (cookie) headers.set('cookie', cookie);
  const { auth } = await import('@backend/modules/auth/auth');

  const { response, headers: sessionHeaders } = await auth.api.getSession({ headers, returnHeaders: true });
  for (const cookie of sessionHeaders.getSetCookie()) {
    appendResponseHeader('set-cookie', cookie);
  }

  return response ? { user: { name: response.user.name, email: response.user.email } } : null;
}
