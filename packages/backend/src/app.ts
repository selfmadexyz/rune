import { env } from '@backend/env';
import { logger } from '@backend/lib/logger';
import { routes } from '@backend/routes';
import cors from '@elysiajs/cors';
import { Elysia, ElysiaCustomStatusResponse, type ValidationError } from 'elysia';

const documentation = new Elysia({ name: 'documentation' });

if (env.NODE_ENV !== 'production') {
  const { openapi } = await import('@elysiajs/openapi');

  documentation.use(
    openapi({
      path: '/api/swagger',
      specPath: '/api/swagger/json',
      documentation: {
        info: {
          title: 'Starter API',
          version: '1.0.0',
          description: 'Modern full-stack starter with Elysia, React, and Drizzle',
        },
        tags: [
          { name: 'Health', description: 'Health check endpoints' },
          { name: 'Posts', description: 'Posts CRUD operations' },
          { name: 'Auth', description: 'Authentication endpoints' },
        ],
      },
    }),
  );
}

const requestStartedAt = new WeakMap<Request, number>();

const responseStatus = (response: unknown, fallback: number | string | undefined) => {
  if (response instanceof Response) return response.status;
  return typeof fallback === 'number' ? fallback : 200;
};

const invalidRequest = (error: Readonly<ValidationError>) => ({
  error: 'Validation Error',
  message: typeof error.customError === 'string' ? error.customError : 'Invalid request data',
  ...(env.NODE_ENV !== 'production' && { details: error.all }),
});

const internalError = (message: string) => ({
  error: 'Internal Server Error',
  message: env.NODE_ENV === 'production' ? 'Something went wrong' : message,
});

const describeError = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (error instanceof ElysiaCustomStatusResponse) return JSON.stringify(error.response);
  return 'Unknown error';
};

export function createApp() {
  return new Elysia({
    serve: {
      maxRequestBodySize: 1024 * 1024,
      idleTimeout: 30,
    },
  })
    .onRequest(({ request, set }) => {
      requestStartedAt.set(request, performance.now());
      set.headers['Cache-Control'] = 'no-store';
    })
    .onAfterResponse(({ request, route, set, responseValue }) => {
      if (route === '/api/health') return;
      const startedAt = requestStartedAt.get(request);
      const status = responseStatus(responseValue, set.status);
      logger[status >= 500 ? 'warn' : 'info']('HTTP request', {
        'http.request.method': request.method,
        'http.route': route,
        'http.response.status_code': status,
        ...(startedAt !== undefined && { 'http.server.duration_ms': Math.round(performance.now() - startedAt) }),
      });
    })
    .onError(({ code, error, set, request, route }) => {
      if (code === 'VALIDATION' && error.type === 'response') {
        const message = 'Response validation failed';
        logger.error(message, undefined, {
          'error.code': code,
          'http.request.method': request.method,
          'http.route': route,
        });
        set.status = 500;
        return internalError(message);
      }

      if (code === 'VALIDATION') {
        set.status = 400;
        return invalidRequest(error);
      }

      if (code === 'NOT_FOUND') {
        set.status = 404;
        return {
          error: 'Not Found',
          message: 'Route not found',
        };
      }

      if (code === 'PARSE') {
        set.status = 400;
        return {
          error: 'Parse Error',
          message: 'Invalid request format',
        };
      }

      if (error instanceof ElysiaCustomStatusResponse && error.code < 500) return;

      const errorName = error instanceof Error ? error.name : String(code);
      const errorMessage = describeError(error);
      logger.error(`${errorName}: ${errorMessage}`, error, {
        'error.code': String(code),
        'http.request.method': request.method,
        'http.route': route,
      });

      set.status = 500;
      return internalError(errorMessage);
    })
    .use(
      cors({
        origin: env.APP_URL,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      }),
    )
    .use(documentation)
    .use(routes);
}

export const app = createApp();
export type App = typeof app;
