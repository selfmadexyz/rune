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

test('the post tour stops on demand and releases the landing when leaving for setup', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Follow a post' }).click({ timeout: 5000 });
  await page.getByRole('button', { name: 'Stop tour' }).click();
  await page.getByRole('button', { name: 'Pause motion' }).click();
  await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible();
  await page.getByRole('button', { name: 'Contracts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Contracts' })).toBeVisible();
  await page.getByRole('button', { name: 'Get Started' }).click();
  await expect(page).toHaveURL(/\/get-started$/);
  await expect(page.getByRole('button', { name: 'Play motion' })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Contracts' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause motion' })).toBeVisible();
});

test('rotating a phone preserves the selected post layer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const contracts = page.getByRole('button', { name: 'Contracts', exact: true });
  await contracts.click();
  await expect(contracts).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => page.evaluate(() => Math.round(scrollY / innerHeight)), { timeout: 3000 }).toBe(2);
  await expect(contracts).toHaveAttribute('aria-pressed', 'true');
});

test('pause cancels an outstanding smooth scroll before it can change the layer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const destination = page.getByRole('button', { name: 'Database', exact: true });
  const pause = page.getByRole('button', { name: 'Pause motion' });
  await expect(destination).toBeVisible();
  await destination.evaluate(
    (button, pauseControl) => {
      if (button instanceof HTMLElement) button.click();
      if (pauseControl instanceof HTMLElement) pauseControl.click();
    },
    await pause.elementHandle(),
  );
  await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible();
  await page.evaluate(async () => {
    for (let frame = 0; frame < 10; frame++) await new Promise(requestAnimationFrame);
  });
  await expect(page.getByRole('button', { name: 'Intro' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('mobile API code distinguishes keywords and keeps the author and body on one line', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'API', exact: true }).click();
  const code = page.locator('#story code');
  await expect(code.locator('mark')).toHaveText('user.id');
  await expect(code).toContainText('user.id, body');
  const author = await code.locator('mark').boundingBox();
  const body = await code.getByText('body', { exact: true }).last().boundingBox();
  expect(author).not.toBeNull();
  expect(body).not.toBeNull();
  expect(body?.y).toBe(author?.y);
  const variableColor = await code.getByText('user', { exact: true }).evaluate((el) => getComputedStyle(el).color);
  await expect(code.getByText('async', { exact: true })).not.toHaveCSS('color', variableColor);
});

test('Rune credits Hexcore and switches to paper without moving the paused trace', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?start=contracts');
  await expect(page.getByText('by hexcore', { exact: true })).toBeVisible();
  const contracts = page.getByRole('button', { name: 'Contracts', exact: true });
  await expect(contracts).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Light mode' }).click();
  await expect(page.locator('main')).toHaveCSS('color-scheme', 'light');
  await expect(contracts).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible();
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('main')).toHaveCSS('color-scheme', 'dark');
});

test('a scroll stop between layers settles the trace at the selected chapter', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?start=contracts');
  const chapter = page.getByRole('button', { name: 'Contracts', exact: true });
  await expect(chapter).toHaveAttribute('aria-pressed', 'true');
  const progress = () => page.locator('main').evaluate((main) => main.style.getPropertyValue('--depth'));
  await expect.poll(progress).toBe('50%');
  for (const stop of [1.32, 1.52, 2.64, 2.48]) {
    await page.evaluate((position) => {
      scrollTo({ top: (position * (document.documentElement.scrollHeight - innerHeight)) / 4, behavior: 'instant' });
    }, stop);
    await expect.poll(progress).toBe(`${Math.round(stop) * 25}%`);
    await expect(chapter).toHaveAttribute('aria-pressed', String(Math.round(stop) === 2));
  }
});

test('keyboard focus stays on the mobile advance button between layers', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const first = page.getByRole('button', { name: 'First layer' });
  await first.focus();
  await page.keyboard.press('Enter');
  const next = page.getByRole('button', { name: 'Next layer' });
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Contracts' })).toBeVisible();
  await expect(next).toBeFocused();
});
