import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('shutdown waits for background transport work, so an accepted request can finish delivery', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rune-shutdown-'));
  try {
    await Bun.write(join(root, 'runtime.mjs'), Bun.file('packages/web/runtime.mjs'));
    await Bun.write(join(root, 'src/lib/runtime.ts'), Bun.file('packages/web/src/lib/runtime.ts'));
    await Bun.write(join(root, 'client/index.html'), 'home');
    await Bun.write(
      join(root, 'dist/server/server.js'),
      `
      export default {
        fetch() {
          setTimeout(() => console.log('delivered'), 250);
          return new Response('accepted');
        },
      };
      setTimeout(async () => {
        const response = await fetch('http://127.0.0.1:' + process.env.PORT + '/api/send');
        console.log(await response.text());
        process.kill(process.pid, 'SIGTERM');
      }, 0);
    `,
    );
    const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
    const port = String(probe.port);
    await probe.stop(true);
    const child = Bun.spawn([process.execPath, 'runtime.mjs'], {
      cwd: root,
      env: { HOST: '127.0.0.1', PORT: port },
      stdout: 'pipe',
      timeout: 4000,
    });
    expect(await child.exited).toBe(0);
    expect(await new Response(child.stdout).text()).toBe('accepted\ndelivered\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
