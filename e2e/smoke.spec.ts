import { expect, test } from '@playwright/test';

test('the built server serves the Elysia API', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ success: true, status: 'healthy' });
});

for (const path of ['/', '/get-started']) {
  test(`public page ${path} includes its metadata without JavaScript`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/\S/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /\S/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /^https?:\/\//);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(path === '/' ? '/$' : '/get-started$'),
    );
    expect((await context.cookies()).filter((cookie) => cookie.name.includes('session'))).toEqual([]);
    await context.close();
  });
}

test('the landing page hydrates for navigation on desktop and mobile', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Get Started', exact: true }).click();
    await expect(page).toHaveURL(/\/get-started$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('auth screens expose usable fields without calling an OAuth provider', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByLabel('Email', { exact: true })).toBeEditable();
  await expect(page.getByLabel('Password', { exact: true })).toBeEditable();
  await expect(page.getByRole('button', { name: 'Login with Google' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  await expect(page.getByLabel('Email', { exact: true })).toBeEditable();
});

test('the private app redirects visitors and the API denies access', async ({ page }) => {
  expect((await page.request.get('/api/posts/')).status()).toBe(401);
  await page.goto('/posts');
  await expect(page).toHaveURL(/\/sign-in(?:\?|$)/);
  await expect(page.getByLabel('Email', { exact: true })).toBeEditable();
});

test('unknown paths retain their response format, so clients can distinguish API and document errors', async ({
  request,
}) => {
  const api = await request.get('/api/missing-test-route');
  expect(api.status()).toBe(404);
  expect(await api.text()).toBe('');
  const document = await request.get('/missing-test-route');
  expect(document.status()).toBe(404);
  expect(document.headers()['content-type']).toContain('text/html');
});

test('server-rendered forms have distinct social previews before hydration, so crawlers see the requested page', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('/sign-in');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Sign in — Rune');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
      'content',
      'Sign in to your Rune account.',
    );
    await page.goto('/sign-up');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Create an account — Rune');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
      'content',
      'Create your Rune account.',
    );
  } finally {
    await context.close();
  }
});

test('API preflight and callback reach Elysia, so browser auth keeps the public origin', async ({
  request,
  baseURL,
}) => {
  const root = await request.get('/api');
  expect(root.status()).toBe(404);
  expect(await root.json()).toMatchObject({ message: 'Route not found' });
  const preflight = await request.fetch('/api/health', {
    method: 'OPTIONS',
    headers: { Origin: String(baseURL), 'Access-Control-Request-Method': 'GET' },
  });
  expect(preflight.ok()).toBe(true);
  expect(preflight.headers()['access-control-allow-origin']).toBe(baseURL);
  const callback = await request.get('/api/auth/callback/google', { maxRedirects: 0 });
  expect(callback.status()).toBe(302);
  expect(callback.headers().location).toBe(`${baseURL}/api/auth/error?error=state_not_found`);
});

test('the landing follows a private post across layers and themes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByText('Skip to content').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Get Started' })).toBeFocused();
  for (const [layer, snippet] of [
    ['Web', 'api.posts.post'],
    ['Contracts', 'z.infer'],
    ['API', 'postsService.create'],
    ['Database', 'authorId'],
  ] as const) {
    const button = page.getByRole('button', { name: layer, exact: true });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('main code')).toContainText(snippet);
  }
  await page.getByRole('button', { name: 'Light mode' }).click();
  await expect(page.getByRole('button', { name: 'Dark mode' })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
