import { Button } from '@frontend/components/ui/button';
import { GithubIcon, Moon02Icon, Sun01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { mountTrace } from './trace/controller';

const repo = 'https://github.com/selfmadexyz/rune';

function highlightCode(source: string) {
  return Array.from(source.matchAll(/\w+|\s+|[^\w\s]+/g), ({ 0: text, index }) => {
    if (/^\s/.test(text)) return text;
    let kind = 'variable';
    if (/^(async|await|const|export|return|type|typeof)$/.test(text)) kind = 'keyword';
    else if (/^[A-Z]/.test(text)) kind = 'type';
    else if (/^\W/.test(text)) kind = 'punctuation';
    else if (['(', '<'].includes(source.charAt(index + text.length))) kind = 'call';
    return (
      <span className={kind} key={index}>
        {text}
      </span>
    );
  });
}

function snippet(source: string, focus: string) {
  const [before = '', after = ''] = source.split(focus);
  return (
    <code>
      {highlightCode(before)}
      <mark>{focus}</mark>
      {highlightCode(after)}
    </code>
  );
}

const layers = [
  {
    name: 'Web',
    title: 'Send a title and body.',
    file: 'web/src/hooks/posts.ts',
    code: snippet(
      `mutationFn: (request: CreatePostRequest) =>
  unwrap(
    getClient().api.posts.post(request)),`,
      'post(request)',
    ),
  },
  {
    name: 'Contracts',
    title: 'One schema checks both fields.',
    file: 'contracts/src/posts.ts',
    code: snippet(
      `export type CreatePostRequest =
  z.infer<typeof createPostSchema>;`,
      'createPostSchema',
    ),
  },
  {
    name: 'API',
    title: 'Attach the signed-in author.',
    file: 'backend/src/modules/posts/index.ts',
    code: snippet(
      `async ({ body, user }) => {
  return await postsService.create(
    user.id, body);
}`,
      'user.id',
    ),
  },
  {
    name: 'Database',
    title: 'Save the post as one row.',
    file: 'backend/src/modules/posts/service.ts',
    code: snippet(
      `const [post] = await db
  .insert(table.postsTable)
  .values({ ...request, authorId })
  .returning(postColumns);`,
      'authorId',
    ),
  },
] as const;

const steps = ['Intro', ...layers.map((layer) => layer.name)];
const technologies = ['', 'React', 'Zod', 'Elysia', 'PostgreSQL'];
const tags = ['', 'title + body', 'schema ✓', '+ authorId', 'row saved'];

function Snippet({ layer }: { layer: (typeof layers)[number] }) {
  const split = layer.file.lastIndexOf('/', layer.file.lastIndexOf('/') - 1) + 1;
  return (
    <>
      <pre>{layer.code}</pre>
      <a id="source" aria-label={layer.file} href={`${repo}/blob/main/packages/${layer.file}`}>
        <span className="directory">{layer.file.slice(0, split)}</span>
        {layer.file.slice(split)}
      </a>
    </>
  );
}

function Signal() {
  const path = useRef<SVGPathElement>(null);
  useEffect(() => {
    const line = path.current;
    const root = line?.closest('main');
    const source = root?.querySelector('#source');
    const target = root?.querySelector('nav [aria-pressed="true"]');
    if (!line || !root || !source || !target) return;
    function connect() {
      if (!line || !source || !target) return;
      const from = source.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const x = from.right,
        y = from.bottom - 0.5;
      const end = to.right - (target.matches(':last-child') ? 3.5 : to.width / 2);
      const bottom = to.top + 6;
      const bend = Math.min(42, (bottom - y) / 3, (end - x) / 3);
      line.setAttribute('d', bend < 10 ? '' : `M${x} ${y}l${bend} ${bend}H${end - bend}l${bend} ${bend}V${bottom}`);
    }
    const observer = new ResizeObserver(connect);
    observer.observe(root);
    observer.observe(target);
    observer.observe(source);
    return () => observer.disconnect();
  }, []);
  return (
    <svg className="signal" aria-hidden="true">
      <path ref={path} />
    </svg>
  );
}

function Story({ step }: { step: number }) {
  const layer = layers[step - 1] ?? layers[0];
  return (
    <>
      <section id="hero" inert={step !== 0}>
        <div className="mono">Full-stack TypeScript starter</div>
        <h1>rune</h1>
        <p>React and Elysia on Bun.</p>
      </section>
      <section id="story" inert={step === 0} aria-live="polite">
        <div key={layer.name}>
          <div className="mono">
            Creating a post <span>/</span> {technologies[step]}
          </div>
          <h2>{layer.name}</h2>
          <p>{layer.title}</p>
          <Snippet layer={layer} />
        </div>
      </section>
      <div id="fields" aria-hidden="true">
        <span>title</span>
        <span>body</span>
      </div>
      <div id="parcel" data-layer={step ? layer.name : 'Intro'} aria-hidden="true">
        <em />
        <span>
          <svg viewBox="0 0 100 80" preserveAspectRatio="none">
            <path vectorEffect="non-scaling-stroke" d="M0 80 66 1H100" />
          </svg>
          {tags[step]}
        </span>
      </div>
      <div className="axis" aria-hidden="true">
        <div className="bead" />
      </div>
      <div className="sight" aria-hidden="true" style={{ opacity: step ? 1 : 0 }}>
        <i />
        <i />
        <i />
        <i />
      </div>
    </>
  );
}

function Resources({
  paused,
  onPause,
  light,
  onTheme,
}: {
  paused: boolean;
  onPause: () => void;
  light: boolean;
  onTheme: () => void;
}) {
  return (
    <div className="links">
      <Button className="start" render={<Link to="/get-started" />} nativeButton={false}>
        Get Started
        <svg
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="M2 12 12 2M2 2H12V12" />
        </svg>
      </Button>
      <button type="button" className="theme" aria-label={light ? 'Dark mode' : 'Light mode'} onClick={onTheme}>
        <HugeiconsIcon icon={light ? Moon02Icon : Sun01Icon} size={18} />
      </button>
      <button
        type="button"
        id="motion"
        className={paused ? 'still' : ''}
        aria-label={paused ? 'Play motion' : 'Pause motion'}
        onClick={onPause}
      >
        <i />
        <i />
      </button>
      <a href={repo} aria-label="GitHub" className="repository">
        <HugeiconsIcon icon={GithubIcon} size={19} />
      </a>
    </div>
  );
}

export function TraceLanding() {
  const [light, setLight] = useState(false);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLElement>(null);
  const controller = useRef<ReturnType<typeof mountTrace> | null>(null);
  useEffect(() => {
    const main = root.current;
    if (!main) return;
    let disposed = false;
    import('./trace/controller')
      .then(({ mountTrace }) => {
        if (disposed) return;
        controller.current = mountTrace({ main, setStep, setPaused, setPlaying });
      })
      .catch(() => {
        if (!disposed) main.dataset.static = 'true';
      });
    return () => {
      disposed = true;
      controller.current?.dispose();
      controller.current = null;
    };
  }, []);
  const cue = playing
    ? 'Stop tour'
    : step === 4
      ? 'Back to top'
      : step
        ? 'Next layer'
        : paused
          ? 'First layer'
          : 'Follow a post';
  return (
    <div className="rune-trace">
      <main data-paper={light} id="main-content" ref={root} className={paused ? 'stopped' : ''}>
        <div className="surface" aria-hidden="true" />
        <div className="grain" />
        <header>
          <Resources
            light={light}
            onTheme={() => setLight(!light)}
            paused={paused}
            onPause={() => controller.current?.toggle()}
          />
          <button type="button" className="brand" aria-label="Rune home" onClick={() => controller.current?.go(0)}>
            <svg viewBox="-160 -153 320 306" fill="none" aria-hidden="true">
              <g stroke="currentColor" strokeWidth="6.4">
                <path d="M-134 -23 V-137 H50 A68.5 68.5 0 0 1 50 0 H-111" />
                <path d="M-111 19 L32 137 H145 L-5 0" />
              </g>
              <rect x="-146" y="-12" width="24" height="24" fill="#CAB2FF" />
            </svg>
            <span>rune</span>
          </button>
          <span className="signature">
            by{' '}
            <svg aria-hidden="true" viewBox="0 0 32 30" fill="none" stroke="currentColor">
              <path d="M1 1v28M31 1v28M4 1v5q0 7 7 7h2M28 29v-5q0-7-7-7h-2M4 29v-5l7-7h2M28 1v5l-7 7h-2" />
              <rect x="14" y="13" width="4" height="4" fill="currentColor" stroke="none" />
            </svg>
            hexcore
          </span>
          <span id="meter" aria-live="off" hidden>
            <b />
            <small />
          </span>
        </header>
        <Story step={step} />
        {step > 0 ? <Signal key={step} /> : null}
        <footer>
          <button
            type="button"
            className="cue"
            data-advance={cue === 'Next layer'}
            aria-label={cue}
            onClick={() => controller.current?.advance()}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="20"
              viewBox="0 0 14 20"
              fill="none"
              stroke="currentColor"
              style={{ rotate: step === 4 ? '180deg' : '0deg' }}
            >
              <path d="M7 1V18M1 12 7 18 13 12" />
            </svg>
            <span>{cue}</span>
          </button>
          <nav aria-label="Inside Rune">
            {steps.map((name, index) => (
              <button
                type="button"
                key={name}
                onClick={() => controller.current?.go(index)}
                aria-pressed={index === step}
              >
                {name}
              </button>
            ))}
          </nav>
        </footer>
      </main>
    </div>
  );
}
