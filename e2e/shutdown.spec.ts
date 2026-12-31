import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { expect, test } from '@playwright/test';
import { Client } from 'pg';

async function availablePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  await once(probe, 'close');
  if (!address || typeof address === 'string') throw new Error('Expected TCP address');
  return String(address.port);
}

test('SIGTERM drains an idle pool, so a database read cannot stall a rollout', async ({ request }) => {
  const database = new URL(process.env.E2E_DATABASE_URL ?? '');
  if (!/^\/elysium_(test|e2e)$/.test(database.pathname)) throw new Error('Expected isolated test database');
  const observer = new Client({ connectionString: database.href });
  const name = `shutdown-${crypto.randomUUID()}`;
  database.searchParams.set('application_name', name);
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn('bun', ['--no-env-file', 'packages/web/dist/index.mjs'], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: port,
      DATABASE_URL: database.href,
      APP_URL: origin,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: 'isolated-shutdown-test-secret-never-use-in-production',
      GOOGLE_CLIENT_ID: 'test',
      GOOGLE_CLIENT_SECRET: 'test',
      EMAIL_TRANSPORT: 'console',
    },
    stdio: 'ignore',
  });
  const exited = once(child, 'exit');
  try {
    await observer.connect();
    await expect
      .poll(
        async () =>
          request.get(`${origin}/api/health`).then(
            (response) => response.status(),
            () => 0,
          ),
        { timeout: 10000 },
      )
      .toBe(200);
    expect((await request.get(`${origin}/api/auth/get-session`)).status()).toBe(200);
    const idle = await observer.query(
      "SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND state = 'idle'",
      [name],
    );
    expect(idle.rows[0].count).toBeGreaterThan(0);
    child.kill('SIGTERM');
    await expect.poll(() => child.exitCode, { timeout: 5000 }).toBe(0);
  } finally {
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    await exited;
    await observer.end();
  }
});
