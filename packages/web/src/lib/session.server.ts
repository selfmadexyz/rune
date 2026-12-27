import '@tanstack/react-start/server-only';
import { z } from 'zod';
import { apiOrigin } from './origin.server';

const identity = z.object({ user: z.object({ name: z.string(), email: z.string() }) }).nullable();

export async function readSession(request: Request, appendCookie: (cookie: string) => void) {
  const origin = apiOrigin();
  const cookie = request.headers.get('cookie');
  try {
    const response = await fetch(`${origin}/api/auth/get-session`, {
      headers: cookie ? { cookie } : {},
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
    });
    if (response.status !== 200) throw new Error();
    const session = identity.parse(await response.json());
    for (const value of response.headers.getSetCookie()) appendCookie(value);
    return session;
  } catch {
    throw new Error('Unable to verify your session. Try again.');
  }
}
