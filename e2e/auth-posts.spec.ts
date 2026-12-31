import { type APIRequestContext, expect, test } from '@playwright/test';
import { Client } from 'pg';

const databaseUrl = process.env.E2E_DATABASE_URL;
const password = 'Elysium-test-password-123!';

async function database() {
  if (!databaseUrl || !/^elysium_(test|e2e)$/.test(new URL(databaseUrl).pathname.slice(1))) {
    throw new Error('E2E_DATABASE_URL must point to an isolated elysium_test or elysium_e2e database');
  }
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  return client;
}

const clientIp = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;

async function markVerified(email: string) {
  const db = await database();
  try {
    await db.query('UPDATE "user" SET email_verified = true WHERE email = $1', [email]);
  } finally {
    await db.end();
  }
}

async function signIn(request: APIRequestContext, email = `browser-${crypto.randomUUID()}@example.invalid`) {
  const headers = { 'X-Forwarded-For': clientIp() };
  const signup = await request.post('/api/auth/sign-up/email', {
    data: { email, password, name: 'Browser fixture' },
    headers,
  });
  expect(signup.ok()).toBe(true);
  const { user } = await signup.json();
  await markVerified(email);
  expect((await request.post('/api/auth/sign-in/email', { data: { email, password }, headers })).ok()).toBe(true);
  return user.id as string;
}

test('a new account must verify its email before logging in', async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': clientIp() });
  const email = `browser-${crypto.randomUUID()}@example.invalid`;
  try {
    await page.goto('/sign-up');
    await page.getByLabel('Name', { exact: true }).fill('Ada');
    await page.getByLabel('Last name', { exact: true }).fill('Lovelace');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    await page.goto('/sign-in');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await expect(page.getByText('Verify your email first.')).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in/);

    await markVerified(email);
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await expect(page).toHaveURL(/\/posts$/);
  } finally {
    const db = await database();
    await db.query('DELETE FROM "user" WHERE email = $1', [email]);
    await db.end();
  }
});

test('password reset screens guide the visitor without revealing accounts', async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': clientIp() });
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByLabel('Email', { exact: true }).fill(`nobody-${crypto.randomUUID()}@example.invalid`);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'Link expired' })).toBeVisible();
  await page.goto('/reset-password?token=not-a-real-token');
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Confirm new password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText(/invalid|expired/i)).toBeVisible();
});

test('the protected route forwards renewed session cookies to the browser', async ({ page }) => {
  const db = await database();
  let userId: string | undefined;
  try {
    userId = await signIn(page.request);
    const before = (await page.context().cookies()).find((cookie) => cookie.name.includes('session_token'));
    expect(before).toBeDefined();
    await db.query("UPDATE session SET expires_at = NOW() + INTERVAL '3 days' WHERE user_id = $1", [userId]);
    const response = await page.goto('/posts');
    expect(response?.ok()).toBe(true);
    expect(
      (await response?.headersArray())?.some(
        (header) => header.name.toLowerCase() === 'set-cookie' && header.value.includes('session_token'),
      ),
    ).toBe(true);
    await expect(page.getByRole('heading', { name: 'Posts', exact: true })).toBeVisible();
    const after = (await page.context().cookies()).find((cookie) => cookie.name.includes('session_token'));
    expect(after?.value).toBe(before?.value);
    expect(after?.expires).toBeGreaterThan(Math.floor(Date.now() / 1000) + 6 * 86_400);
    const result = await db.query('SELECT expires_at FROM session WHERE user_id = $1', [userId]);
    expect(new Date(result.rows[0].expires_at).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
  } finally {
    if (userId) await db.query('DELETE FROM "user" WHERE id = $1', [userId]);
    await db.end();
  }
});

test('posts stay reachable across pages and every create, edit or delete refreshes the list and reports its outcome, so a failed save never passes silently', async ({
  page,
}) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => pageErrors.push(error));
  const db = await database();
  let userId: string | undefined;
  try {
    const email = `browser-${crypto.randomUUID()}@example.invalid`;
    userId = await signIn(page.request, email);
    for (let index = 1; index <= 21; index++) {
      await db.query('INSERT INTO posts (title, body, author_id) VALUES ($1, $2, $3)', [
        `Post ${index}`,
        `Pagination fixture ${index}`,
        userId,
      ]);
    }
    await page.context().clearCookies();
    await page.goto('/posts?page=2&unrelated=example');
    await expect(page).toHaveURL(/\/sign-in\?/);
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/posts?page=2');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await expect(page).toHaveURL(/\/posts\?page=2$/);
    await expect(page.getByRole('cell', { name: 'Post 1', exact: true })).toBeVisible();

    const initialPage = await page.goto('/posts');
    expect(await initialPage?.text()).not.toContain('Pagination fixture');
    await expect(page.getByRole('row')).toHaveCount(21);
    await expect(page.getByRole('cell', { name: 'Post 21', exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('posts-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 320, height: 844 });
    await expect(
      page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Home', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Posts pagination' })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('posts-mobile.png'), fullPage: true });
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/\/posts\?page=2$/);
    const oldestPost = page.getByRole('cell', { name: 'Post 1', exact: true });
    await expect(oldestPost).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(page.getByRole('cell', { name: 'Post 21', exact: true })).toBeVisible();
    await page.goForward();
    await expect(oldestPost).toBeVisible();
    await page.reload();
    await expect(oldestPost).toBeVisible();
    await page.getByRole('button', { name: 'Previous page' }).click();
    await expect(page).toHaveURL(/\/posts$/);
    await page.goto('/posts?page=-2');
    await expect(page.getByRole('cell', { name: 'Post 21', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    const beforeDelete = page.url();
    await page.goto('/posts?page=2');
    await expect(page.getByText('Page 2', { exact: true })).toBeVisible();
    await expect(oldestPost).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
    await page.getByRole('button', { name: 'Delete post', exact: true }).click();
    await page.getByRole('button', { name: 'Delete Post', exact: true }).click();
    await expect(page.getByText('Post deleted successfully!')).toBeVisible();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(page.getByText('Page 1', { exact: true })).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(21);
    await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
    await page.goBack();
    await expect(page).toHaveURL(beforeDelete);
    await page.goForward();
    await expect(page).toHaveURL(/\/posts$/);
    const beforeCreate = page.url();
    await page.goto('/posts?page=2');
    await expect(page.getByText('Page 2', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Create Post', exact: true }).click();
    await page.getByLabel('Title', { exact: true }).fill('Newest post');
    await page.getByLabel('Body', { exact: true }).fill('Created through the real browser form');
    await page.getByRole('dialog').getByRole('button', { name: 'Create Post', exact: true }).click();
    await expect(page.getByText('Post created successfully!')).toBeVisible();
    await expect(page).toHaveURL(/\/posts$/);
    await expect(page.getByRole('cell', { name: 'Newest post', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeEnabled();
    await page.goBack();
    await expect(page).toHaveURL(beforeCreate);
    await page.goForward();
    await expect(page).toHaveURL(/\/posts$/);
    await page
      .getByRole('row', { name: /Newest post/ })
      .getByRole('button', { name: 'Edit post' })
      .click();
    await page.getByLabel('Title', { exact: true }).fill('Edited post');
    await page.getByRole('button', { name: 'Update Post', exact: true }).click();
    await expect(page.getByText('Post updated successfully!')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Edited post', exact: true })).toBeVisible();
    await db.query('DELETE FROM posts WHERE title = $1 AND author_id = $2', ['Edited post', userId]);
    await page
      .getByRole('row', { name: /Edited post/ })
      .getByRole('button', { name: 'Edit post' })
      .click();
    await page.getByLabel('Title', { exact: true }).fill('Vanished post');
    await page.getByRole('button', { name: 'Update Post', exact: true }).click();
    await expect(page.getByText('Post not found')).toBeVisible();
    expect(pageErrors).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    expect(await page.evaluate(async () => (await fetch('/api/posts')).status)).toBe(401);
    await page.goto('/posts');
    await expect(page).toHaveURL(/\/sign-in/);
  } finally {
    if (userId) await db.query('DELETE FROM "user" WHERE id = $1', [userId]);
    await db.end();
  }
});

test('the account page updates the profile, changes the password and requests deletion', async ({ page, request }) => {
  const db = await database();
  let userId: string | undefined;
  try {
    await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': clientIp() });
    userId = await signIn(page.request);
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();

    await page.getByLabel('Display name').fill('Renamed fixture');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Profile updated')).toBeVisible();
    await expect(page.getByRole('banner').getByText('Renamed fixture')).toBeVisible();

    const newPassword = 'Elysium-changed-password-456!';
    await page.getByLabel('Current password').fill(password);
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm new password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password changed.')).toBeVisible();
    const result = await db.query('SELECT email FROM "user" WHERE id = $1', [userId]);
    const email = result.rows[0].email as string;
    const login = await request.post('/api/auth/sign-in/email', {
      data: { email, password: newPassword },
      headers: { 'X-Forwarded-For': clientIp() },
    });
    await expect(login).toBeOK();

    await page.setViewportSize({ width: 320, height: 844 });
    await page.screenshot({ path: test.info().outputPath('account-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Delete account' }).click();
    await page.getByRole('button', { name: 'Send confirmation link' }).click();
    await expect(page.getByRole('status')).toContainText('We sent a confirmation link');
    expect((await db.query('SELECT 1 FROM "user" WHERE id = $1', [userId])).rowCount).toBe(1);
  } finally {
    if (userId) await db.query('DELETE FROM "user" WHERE id = $1', [userId]);
    await db.end();
  }
});

test('concurrent sessions stay separate, so each reader sees only their own posts', async ({ browser, baseURL }) => {
  const db = await database();
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const firstEmail = `first-${crypto.randomUUID()}@example.invalid`;
  const secondEmail = `second-${crypto.randomUUID()}@example.invalid`;
  try {
    const [firstUserId, secondUserId] = await Promise.all([
      signIn(first.request, firstEmail),
      signIn(second.request, secondEmail),
    ]);
    const result = await db.query(
      'INSERT INTO posts (title, body, author_id) VALUES ($1,$2,$3),($4,$5,$6) RETURNING id',
      ['Private A', 'A', firstUserId, 'Private B', 'B', secondUserId],
    );
    const [firstDocument, secondDocument] = await Promise.all([
      first.request.get('/posts'),
      second.request.get('/posts'),
    ]);
    expect(firstDocument.headers()['cache-control']).toContain('no-store');
    expect(secondDocument.headers()['cache-control']).toContain('no-store');
    const firstHtml = await firstDocument.text();
    const secondHtml = await secondDocument.text();
    expect(firstHtml).toContain(firstEmail);
    expect(firstHtml).not.toContain(secondEmail);
    expect(secondHtml).toContain(secondEmail);
    expect(secondHtml).not.toContain(firstEmail);
    const [firstList, secondList, owned, denied] = await Promise.all([
      first.request.get('/api/posts/'),
      second.request.get('/api/posts/'),
      first.request.get(`/api/posts/${result.rows[0].id}`),
      second.request.get(`/api/posts/${result.rows[0].id}`),
    ]);
    expect(await firstList.json()).toMatchObject([{ title: 'Private A' }]);
    expect(await secondList.json()).toMatchObject([{ title: 'Private B' }]);
    expect(owned.status()).toBe(200);
    expect(await owned.json()).toEqual({ id: result.rows[0].id, title: 'Private A', body: 'A', authorId: firstUserId });
    expect(denied.status()).toBe(404);
    expect(denied.headers()['content-type']).toContain('application/json');
    expect(await denied.json()).toEqual({ error: 'Not Found', message: 'Post not found' });
    const home = await first.request.get('/');
    expect(home.status()).toBe(200);
    const preview = await home.text();
    expect(preview).toContain('og:title');
    expect(preview).not.toContain(secondEmail);
    expect(preview).not.toContain('Private B');
    expect(preview).not.toContain('Private A');
    expect(preview).not.toContain(firstEmail);
  } finally {
    await Promise.all([first.close(), second.close()]);
    await db.query('DELETE FROM "user" WHERE email IN ($1,$2)', [firstEmail, secondEmail]);
    await db.end();
  }
});
