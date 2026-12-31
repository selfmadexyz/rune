import { createServerFn } from '@tanstack/react-start';
import { readSession } from './api.server';

export const getSession = createServerFn({ method: 'GET' }).handler(async () => readSession());
