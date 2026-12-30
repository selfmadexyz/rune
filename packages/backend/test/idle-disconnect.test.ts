import { expect, test } from 'bun:test';
import { Client } from 'pg';

async function waitFor(ready: () => boolean | Promise<boolean>) {
  const end = Date.now() + 8_000;
  while (!(await ready())) {
    if (Date.now() > end) throw new Error('Standalone API did not reach the expected state');
    await Bun.sleep(50);
  }
}

test.skipIf(process.env.RUN_DATABASE_TESTS !== '1')(
  'the standalone API logs one lost idle connection and serves the next database request',
  async () => {
    const database = new URL(process.env.DATABASE_URL ?? '');
    if (database.pathname !== '/elysium_test') throw new Error('Expected elysium_test');
    const observer = new Client({ connectionString: database.href });
    const name = `idle-test-${crypto.randomUUID()}`;
    database.searchParams.set('application_name', name);
    const listener = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
    const port = String(listener.port);
    await listener.stop(true);
    const origin = `http://127.0.0.1:${port}`;
    const child = Bun.spawn([process.execPath, new URL('../src/index.ts', import.meta.url).pathname], {
      env: { ...process.env, PORT: port, DATABASE_URL: database.href, BETTER_AUTH_URL: origin },
      stdout: 'ignore',
      stderr: 'pipe',
    });
    let logs = '';
    const capture = child.stderr.pipeTo(
      new WritableStream({
        write(chunk) {
          logs += new TextDecoder().decode(chunk);
        },
      }),
    );
    const session = () => fetch(`${origin}/api/auth/get-session`, { signal: AbortSignal.timeout(3000) });
    const message = 'Lost idle PostgreSQL connection';
    try {
      await observer.connect();
      await waitFor(async () => {
        if (child.exitCode !== null) throw new Error('API exited during startup');
        return await fetch(`${origin}/api/health`).then(
          (res) => res.ok,
          () => false,
        );
      });
      expect((await session()).status).toBe(200);
      const lost = await observer.query(
        "SELECT pg_terminate_backend(pid) AS killed FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND state = 'idle' LIMIT 1",
        [name],
      );
      expect(lost.rows).toEqual([{ killed: true }]);
      await waitFor(() => child.exitCode !== null || logs.includes(message));
      expect(child.exitCode).toBeNull();
      expect((await session()).status).toBe(200);
      const recovered = await observer.query(
        "SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND state = 'idle'",
        [name],
      );
      expect(recovered.rows.length).toBeGreaterThan(0);
    } finally {
      child.kill();
      await child.exited;
      await capture;
      await observer.end();
    }
    expect(logs.split(message)).toHaveLength(2);
    expect(logs).not.toContain(`${database.protocol}//`);
  },
  25_000,
);
