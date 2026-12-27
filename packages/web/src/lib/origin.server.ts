import '@tanstack/react-start/server-only';
import { z } from 'zod';

const internalOrigin = z
  .url({ protocol: /^https?$/ })
  .transform((value) => new URL(value))
  .refine((url) => url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash);

export function apiOrigin() {
  const parsed = internalOrigin.safeParse(process.env.API_INTERNAL_URL);
  if (!parsed.success) throw new Error('API_INTERNAL_URL must be an HTTP(S) origin');

  return parsed.data.origin;
}
