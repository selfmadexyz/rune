import { expect, test } from 'bun:test';

const workflow = Bun.YAML.parse(await Bun.file('.github/workflows/ci.yml').text()) as {
  jobs: {
    'test-e2e': {
      container: { image: string };
      env: Record<string, string>;
      steps: { run?: string; uses?: string; if?: string; with?: { path?: string } }[];
    };
  };
};
const job = workflow.jobs['test-e2e'];

test('the browser image follows Playwright upgrades, so the browser revision matches the test runner', async () => {
  const manifest = (await Bun.file('package.json').json()) as { devDependencies: { '@playwright/test': string } };
  const version = manifest.devDependencies['@playwright/test'];
  expect(job.container.image.split('@')[0]).toBe(`mcr.microsoft.com/playwright:v${version}-noble`);
  expect(job.container.image).toMatch(/@sha256:[a-f0-9]{64}$/);
  expect(job.steps.some((step) => step.run?.includes('playwright install'))).toBe(false);
});

test('migrations and the browser server share the service database, so the container never uses its own loopback for Postgres', () => {
  for (const key of ['DATABASE_URL', 'E2E_DATABASE_URL']) {
    expect(job.env[key]).toBe('postgresql://postgres:postgres@postgres:5432/elysium_test');
  }
  expect(job.env.APP_URL).toBe('http://127.0.0.1:3100');
  expect(job.env.BETTER_AUTH_URL).toBe(job.env.APP_URL);
});

test('the report still uploads on failed browser tests, so failures remain inspectable', () => {
  const report = job.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
  expect(report?.if).toBe(`\${{ !cancelled() }}`);
  expect(report?.with?.path).toBe('playwright-report/');
});
