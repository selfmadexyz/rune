import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function listener(port = 0) {
  return Bun.serve({ hostname: '127.0.0.1', port, fetch: () => new Response() });
}

async function until(check: () => boolean) {
  const end = Date.now() + 4000;
  while (!check()) {
    if (Date.now() >= end) throw new Error('Timed out waiting for fixture');
    await Bun.sleep(20);
  }
}

for (const action of ['SIGINT', 'SIGTERM', 'web', 'api', 'unready'] as const) {
  test(`launcher cleans up after ${action}`, async () => {
    const root = mkdtempSync(join(tmpdir(), 'rune-watchers-'));
    const sockets = [listener(), listener(), listener()];
    const [port, api, web] = sockets.map((socket) => String(socket.port));
    for (const socket of sockets) socket.stop(true);
    const script = `
      const api = import.meta.file === 'dev-backend.mjs';
      const port = Number(api ? process.env.PORT : process.env.DEV_WEB_PORT);
      const role = api ? 'api' : 'web';
      Bun.serve({ hostname: '127.0.0.1', port, fetch() {
        console.log('probe-' + role);
        return new Response('fixture', {status: api && process.env.ACTION === 'unready' ? 503 : 200});
      }});
      setInterval(() => {
        if (require('node:fs').existsSync('../../exit-' + role)) process.exit(1);
      }, 20);
    `;
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, 'packages/backend'), { recursive: true });
    mkdirSync(join(root, 'packages/web/node_modules/.bin'), { recursive: true });
    for (const file of ['dev.ts', 'dev-origin.ts']) {
      copyFileSync(join(import.meta.dir, file), join(root, 'scripts', file));
    }
    writeFileSync(join(root, 'scripts/dev-backend.mjs'), script);
    writeFileSync(join(root, 'packages/web/node_modules/.bin/vite'), `#!/usr/bin/env bun\n${script}`, { mode: 0o755 });
    const child = Bun.spawn([process.execPath, 'scripts/dev.ts'], {
      cwd: root,
      env: { ...process.env, DEV_PORT: port, PORT: api, DEV_WEB_PORT: web, ACTION: action },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    let log = '';
    const read = (async () => {
      for await (const chunk of child.stdout) log += new TextDecoder().decode(chunk);
    })();
    try {
      await until(() => (log.includes('probe-web') && log.includes('probe-api')) || child.exitCode !== null);
      expect(child.exitCode).toBeNull();
      if (action === 'unready') {
        await until(() => log.split('probe-api').length > 2);
        expect(log).not.toContain('Rune ready');
        child.kill('SIGTERM');
      } else {
        await until(() => log.includes('Rune ready'));
        if (action === 'api' || action === 'web') writeFileSync(join(root, `exit-${action}`), '');
        else child.kill(action);
      }
      await until(() => child.exitCode !== null);
      await read;
      expect(child.exitCode === 0).toBe(action !== 'web' && action !== 'api');
      for (const value of [port, api, web]) listener(Number(value)).stop(true);
    } finally {
      if (child.exitCode === null) child.kill('SIGTERM');
      await child.exited;
      rmSync(root, { recursive: true, force: true });
    }
  }, 15000);
}
