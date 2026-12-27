import { startOrigin } from './dev-origin';

const port = Number(process.env.DEV_PORT ?? 3000);
const api = Number(process.env.PORT ?? 3001);
const web = Number(process.env.DEV_WEB_PORT ?? 3002);
const ports = [port, api, web];
if (new Set(ports).size !== 3 || ports.some((value) => !Number.isInteger(value) || value < 1024 || value > 65535)) {
  throw new Error('Use three distinct ports from 1024 to 65535 (DEV_PORT, PORT, DEV_WEB_PORT)');
}

const site = `http://localhost:${port}`;
const env = {
  ...process.env,
  PORT: String(api),
  APP_URL: site,
  BETTER_AUTH_URL: site,
  VITE_SITE_URL: site,
  API_INTERNAL_URL: `http://127.0.0.1:${api}`,
};

const children: Bun.Subprocess[] = [];
function watch(cwd: string, ...args: string[]) {
  const child = Bun.spawn([process.execPath, ...args], {
    cwd,
    env,
    detached: true,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  children.push(child);
  return child.exited.then((code) => {
    throw new Error(`${cwd} watcher stopped (${code})`);
  });
}

async function ready(path: string) {
  const end = Date.now() + 60000;
  while (!stopping && Date.now() < end) {
    const response = await fetch(site + path, { signal: AbortSignal.timeout(3000), redirect: 'manual' }).catch(
      () => null,
    );
    if (response) {
      await response.body?.cancel();
      if (response.ok) return;
    }
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for ${site}${path}`);
}

function signalChildren(signal: NodeJS.Signals) {
  for (const child of children) {
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
  }
}

const origin = startOrigin({ port, api, web });
let stopping = false;
const stop = Promise.withResolvers<void>();
process.on('SIGINT', () => stop.resolve());
process.on('SIGTERM', () => stop.resolve());
try {
  const apiExit = watch('packages/backend', '--watch', '../../scripts/dev-backend.mjs');
  const webExit = watch(
    'packages/web',
    '--bun',
    'vite',
    'dev',
    '--host',
    '127.0.0.1',
    '--port',
    String(web),
    '--strictPort',
  );
  const done = Promise.race([apiExit, webExit, stop.promise]);
  const startup = Promise.all([ready('/api/health'), ready('/')]);
  if (await Promise.race([startup, done])) console.log(`Rune ready at ${site}`);
  await done;
} finally {
  stopping = true;
  origin.stop(true);
  signalChildren('SIGTERM');
  await Bun.sleep(250);
  signalChildren('SIGKILL');
}
