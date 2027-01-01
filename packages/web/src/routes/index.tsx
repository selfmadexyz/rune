import { Explorer, StackArt } from '@frontend/components/architecture';
import { Moon02Icon, Sun01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';
import '../landing.css';
import { Button } from '@frontend/components/ui/button';
import { seo } from '@frontend/lib/seo';
import { createFileRoute, Link } from '@tanstack/react-router';

const metadata = seo({
  title: 'Rune — Ship typed Bun applications',
  description: 'TanStack Start, Elysia, Better Auth, Drizzle, and PostgreSQL in one production-minded starter.',
});

export const Route = createFileRoute('/')({
  ssr: true,
  head: () => ({
    meta: metadata.meta,
    links: [{ rel: 'canonical', href: metadata.canonical }],
  }),
  component: Index,
});

const repo = 'https://github.com/selfmadexyz/rune';

function Index() {
  const [active, setActive] = useState(0);
  const [light, setLight] = useState(false);
  return (
    <div className="rune" data-light={light}>
      <div className="rune-wrap">
        <header>
          <div className="rune-brand">
            <svg viewBox="-160 -153 320 306" aria-hidden="true">
              <path
                stroke="currentColor"
                fill="none"
                strokeWidth="9"
                d="M-134 -23 V-137 H50 A68.5 68.5 0 0 1 50 0 H-111 M-111 19 L32 137 H145 L-5 0"
              />
              <rect x="-148" y="-14" width="28" height="28" fill="var(--violet)" />
            </svg>
            rune<span>.</span>
          </div>
          <nav aria-label="Resources">
            <a href={`${repo}#readme`}>Docs</a>
            <a href={repo}>
              GitHub <span aria-hidden="true">↗</span>
            </a>
            <button type="button" aria-label={light ? 'Dark mode' : 'Light mode'} onClick={() => setLight(!light)}>
              <HugeiconsIcon icon={light ? Moon02Icon : Sun01Icon} size={21} />
            </button>
          </nav>
        </header>
        <main id="main-content">
          <div className="rune-hero">
            <div>
              <h1>
                React and Elysia
                <br />
                on Bun<span>.</span>
              </h1>
              <p>One server for your UI, API and auth.</p>
              <div className="rune-actions">
                <Button className="rune-start" render={<Link to="/get-started" />} nativeButton={false}>
                  Get Started <span aria-hidden="true">↗</span>
                </Button>
                <a href={`${repo}/tree/main/packages`}>
                  View source <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
            <StackArt active={active} />
          </div>
          <Explorer active={active} onSelect={setActive} />
        </main>
      </div>
    </div>
  );
}
