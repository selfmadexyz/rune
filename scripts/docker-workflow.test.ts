import { expect, test } from 'bun:test';

type Step = { uses?: string; run?: string; if?: string; with?: Record<string, string> };

const ci = Bun.YAML.parse(await Bun.file('.github/workflows/ci.yml').text()) as {
  jobs: { images: { needs: string[]; with?: { publish: string } } };
};
const docker = Bun.YAML.parse(await Bun.file('.github/workflows/docker.yml').text()) as {
  on: { workflow_call: { inputs: { publish: { type: string } } } };
  permissions: Record<string, string>;
  jobs: {
    build: {
      steps: Step[];
      if?: string;
      permissions?: Record<string, string>;
      strategy: { matrix: { include: { name: string; file: string; target: string }[] } };
    };
    publish: { needs: string; if: string; strategy: { matrix: { name: string[] } } };
  };
};
const { build, publish } = docker.jobs;

test('only configured main pushes can release images, so PRs and local builds stay unpublished', () => {
  expect(ci.jobs.images.needs).toEqual(['lint', 'audit', 'test-backend', 'test-web', 'test-e2e']);
  expect(ci.jobs.images.with?.publish).toBe(
    `\${{ github.event_name == 'push' && github.ref == 'refs/heads/main' && vars.PUBLIC_APP_URL != '' }}`,
  );
  expect(docker.on.workflow_call.inputs.publish.type).toBe('boolean');
  expect(build.permissions ?? docker.permissions).toEqual({ contents: 'read' });
});

test('all three images reach smoke tests without a domain, so a fresh install can validate Docker', () => {
  expect(build.if).toBeUndefined();
  expect(build.strategy.matrix.include).toEqual([
    { name: 'web', file: 'packages/web/Dockerfile', target: 'runtime' },
    { name: 'backend', file: 'packages/backend/Dockerfile', target: 'runtime' },
    { name: 'migrate', file: 'packages/backend/Dockerfile', target: 'migrate' },
  ]);
  const buildImage = build.steps.find((step) => step.uses?.startsWith('docker/build-push-action@'));
  expect(buildImage?.with?.['build-args']).toBe(
    `\${{ matrix.name == 'web' && vars.PUBLIC_APP_URL && format('VITE_SITE_URL={0}', vars.PUBLIC_APP_URL) || '' }}`,
  );
  expect(buildImage?.if).toBeUndefined();
  const smoke = build.steps.find((step) => step.run === 'bash scripts/smoke-image.sh');
  expect(smoke).toBeDefined();
  expect(smoke?.if).toBeUndefined();
  expect(build.steps.some((step) => step.run?.includes('test -n "$PUBLIC_APP_URL"'))).toBe(false);
  expect(build.steps.find((step) => step.run?.includes('GITHUB_STEP_SUMMARY'))?.if).toBe(
    "matrix.name == 'web' && github.event_name == 'push' && !inputs.publish",
  );
});

test('release archives and publication share the gate, so a failed smoke blocks both pushes', () => {
  const archive = "inputs.publish && matrix.name != 'backend'";
  expect(publish.strategy.matrix.name).toEqual(['web', 'migrate']);
  expect(build.steps.find((step) => step.run?.startsWith('docker save '))?.if).toBe(archive);
  expect(build.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'))?.if).toBe(archive);
  expect(publish.needs).toBe('build');
  expect(publish.if).toBe('inputs.publish');
});

test('a selected migration image cannot fall back to a build from the checkout', async () => {
  const compose = Bun.YAML.parse(await Bun.file('compose.yaml').text()) as {
    services: { migrate: { image: string; build?: unknown } };
  };
  expect(compose.services.migrate.image).toContain('MIGRATION_IMAGE');
  expect(compose.services.migrate.build).toBeUndefined();
});
