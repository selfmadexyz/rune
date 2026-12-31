import start from './dist/server/server.js';
import { createHandler } from './src/lib/runtime';

const root = `${import.meta.dir}/client/`;
const files = new Map();
for (const name of new Bun.Glob('**/*').scanSync({ cwd: root, onlyFiles: true })) {
  if (name.endsWith('.map')) continue;
  if (name === 'index.html') files.set('/', Bun.file(root + name));
  else if (name === 'get-started/index.html') files.set('/get-started', Bun.file(root + name));
  else if (!name.endsWith('.html')) files.set(`/${name}`, Bun.file(root + name));
}

const server = Bun.serve({
  hostname: process.env.HOST ?? '0.0.0.0',
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: 1024 * 1024,
  fetch: createHandler(files, start.fetch),
});

async function shutdown() {
  setTimeout(() => process.exit(1), 10000).unref();
  await server.stop();
  process.exit(0);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
