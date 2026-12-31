import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('the build pre-renders only its public page allowlist', () => {
  const publicDirectory = join(process.cwd(), 'packages/web/dist/client');
  for (const file of ['index.html', 'get-started/index.html']) {
    const html = readFileSync(join(publicDirectory, file), 'utf8');
    expect(html).toContain('<h1');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('rel="canonical"');
  }
  for (const file of ['posts/index.html', 'sign-in/index.html', 'sign-up/index.html']) {
    expect(existsSync(join(publicDirectory, file))).toBe(false);
  }
});

for (const path of ['/', '/get-started']) {
  test(`generated ${path} is served unchanged, so public requests skip SSR`, async ({ request }) => {
    const expected = readFileSync(join(process.cwd(), 'packages/web/dist/client', path, 'index.html'));
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('text/html');
      expect(response.headers()['cache-control']).toContain('no-store');
      expect(response.headers()['x-frame-options']).toBe('DENY');
      expect((await response.body()).equals(expected)).toBe(true);
    }
    const head = await request.head(path);
    expect(head.status()).toBe(200);
    expect(await head.body()).toHaveLength(0);
  });
}
