const icons = new Set(['/favicon.ico', '/logo192.png', '/logo512.png']);
const metadata = new Set(['/manifest.json', '/robots.txt', '/sitemap.xml']);

export function createHandler(files: ReadonlyMap<string, Blob>, render: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    const path = new URL(request.url).pathname;
    const read = request.method === 'GET' || request.method === 'HEAD';
    const file = read && files.get(path === '/get-started/' ? '/get-started' : path);
    const asset = path.startsWith('/assets/');
    let response: Response;
    try {
      response = file ? new Response(file) : asset ? new Response(null, { status: 404 }) : await render(request);
    } catch {
      console.error('Application request failed');
      response = new Response('Internal Server Error', { status: 500 });
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', cacheControl({ path, staticFile: Boolean(file), cacheable: read && response.ok }));
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'DENY');
    return new Response(responseBody({ method: request.method, file, response }), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}

type ResponseBodyArgs = { method: string; file: Blob | false | undefined; response: Response };

function responseBody({ method, file, response }: ResponseBodyArgs) {
  if (method !== 'HEAD') return file || response.body;
  if (!file) void response.body?.cancel().catch(() => console.error('Response stream cleanup failed'));
  return null;
}

type CacheArgs = { path: string; staticFile: boolean; cacheable: boolean };

function cacheControl({ path, staticFile, cacheable }: CacheArgs) {
  if (!cacheable) return 'no-store';
  if (staticFile && path.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (staticFile && icons.has(path)) return 'public, max-age=86400, stale-while-revalidate=604800';
  if (metadata.has(path)) return 'public, max-age=3600, stale-while-revalidate=86400';
  return 'no-store';
}
