const layers = [
  {
    name: 'Web',
    title: 'Send a typed request.',
    file: 'web/src/hooks/posts.ts',
    code: `mutationFn: (request: CreatePostRequest) =>
  unwrap(getClient().api.posts.post(request)),`,
  },
  {
    name: 'Contracts',
    title: 'Share one schema.',
    file: 'contracts/src/posts.ts',
    code: `export type CreatePostRequest =
  z.infer<typeof createPostSchema>;`,
  },
  {
    name: 'API',
    title: 'Use the signed-in author.',
    file: 'backend/src/modules/posts/index.ts',
    code: `async ({ body, user }) => {
  return await postsService.create(user.id, body);
}`,
  },
  {
    name: 'Database',
    title: 'Store the private post.',
    file: 'backend/src/modules/posts/service.ts',
    code: `const [post] = await db
  .insert(table.postsTable)
  .values({ ...request, authorId })
  .returning(postColumns);`,
  },
] as const;

function surface(u: number, v: number) {
  const x = 300 + 277 * (u - v);
  const y = 16 + 71 * (u + v) - 48 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * Math.cos(5 * (u + v - 1.19));
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

const mesh = Array.from(
  { length: 57 },
  (_, row) => `M${Array.from({ length: 25 }, (_, col) => surface(row / 56, col / 24)).join('L')}`,
).join('');

export function StackArt({ active }: { active: number }) {
  return (
    <svg viewBox="0 0 600 432" aria-hidden="true" className="rune-stack">
      <defs>
        <path id="rune-wave" d={mesh} fill="none" stroke="currentColor" />
        <g id="rune-plane">
          <path d="M23 87 300 16 577 87 300 158Z" fill="var(--paper)" stroke="currentColor" strokeWidth=".8" />
          <use href="#rune-wave" strokeWidth=".55" opacity=".54" />
          <use href="#rune-wave" transform="translate(600 0) scale(-1 1)" strokeWidth=".45" opacity=".5" />
        </g>
      </defs>
      <path d="M23 87v255 M577 87v255 M300 16v255" stroke="currentColor" opacity=".48" />
      {layers.toReversed().map(({ name }, index) => {
        const i = layers.length - 1 - index;
        return (
          <g key={name} transform={`translate(0 ${i * 85})`} className={i === active ? 'is-active' : undefined}>
            <use href="#rune-plane" />
            <use
              href="#rune-wave"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeDasharray=".1 3.3"
              className="rune-particles"
            />
            <path d="M300 158v-66" stroke="currentColor" strokeDasharray="2 4" />
            <rect x="295" y="153" width="10" height="10" fill="currentColor" />
          </g>
        );
      })}
    </svg>
  );
}

export function Explorer({ active, onSelect }: { active: number; onSelect: (index: number) => void }) {
  const layer = layers[active] ?? layers[0];
  return (
    <section aria-label="Creating a private post">
      <div className="rune-rail">
        {layers.map(({ name }, i) => (
          <button type="button" key={name} aria-pressed={i === active} onClick={() => onSelect(i)}>
            {name}
          </button>
        ))}
      </div>
      <div className="rune-example" aria-live="polite">
        <div>
          <p>Creating a post · 0{active + 1} / 04</p>
          <h2>{layer.title}</h2>
        </div>
        <div>
          <a href={`https://github.com/selfmadexyz/rune/blob/main/packages/${layer.file}`}>{layer.file} ↗</a>
          <pre>
            <code>
              {layer.code
                .split(/(\b(?:const|export|type|async|return|await|typeof)\b|\b[A-Z]\w+\b)/g)
                .map((token, i) =>
                  i % 2 === 0 ? (
                    token
                  ) : (
                    <span key={token} className={/^[A-Z]/.test(token) ? 'rune-type' : undefined}>
                      {token}
                    </span>
                  ),
                )}
            </code>
          </pre>
        </div>
      </div>
    </section>
  );
}
