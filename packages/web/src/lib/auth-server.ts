import { createServerFn } from '@tanstack/react-start';
import { appendResponseHeader, getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readSession } from './session.server';

export const getSession = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  return readSession(getRequest(), (cookie) => appendResponseHeader('set-cookie', cookie));
});
