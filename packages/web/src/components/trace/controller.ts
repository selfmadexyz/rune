import { draw2D, traceLayout } from './fallback';
import { dust, lines, prepare, segments } from './gpu';

type TraceOptions = {
  main: HTMLElement;
  setStep: (step: number) => void;
  setPlaying: (playing: boolean) => void;
  setPaused: (paused: boolean) => void;
};
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export function mountTrace({ main, setStep, setPlaying, setPaused }: TraceOptions) {
  const events = new AbortController();
  const { signal } = events;
  const motion = matchMedia('(prefers-reduced-motion:reduce)');
  const $ = (selector: string) => {
    const element = main.querySelector<HTMLElement>(selector);
    if (!element) throw Error(`Trace element missing: ${selector}`);
    return element;
  };
  const nav = $('nav'),
    cue = $('.cue');
  const fields = $('#fields'),
    parcel = $('#parcel'),
    label = $('#parcel span');
  const lengthPx = () => document.documentElement.scrollHeight - innerHeight;
  let current = -1,
    position = 0,
    target = 0,
    stopped = motion.matches,
    progress: number[] = [];
  let playing = false,
    tour = 0;
  function stopTour() {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(tour);
    setPlaying(false);
  }
  function runTour() {
    playing = true;
    setPlaying(true);
    const begin = performance.now();
    function tick(now: number) {
      if (!playing) return;
      const t = (now - begin) / 3300,
        i = Math.floor(t),
        u = clamp((t - i) * 2.7);
      const p = Math.min(4, i + u * u * (3 - 2 * u));
      scrollTo({ top: (lengthPx() * p) / 4, behavior: 'instant' });
      if (p < 4) tour = requestAnimationFrame(tick);
      else stopTour();
    }
    tour = requestAnimationFrame(tick);
  }

  function interrupt(event: Event) {
    if (
      !(event.target instanceof Node) ||
      !cue.contains(event.target) ||
      event.type === 'wheel' ||
      (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ')
    )
      stopTour();
  }
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
    window.addEventListener(type, interrupt, { passive: true, signal });
  function trace() {
    fields.style.opacity = String(clamp(1.6 - 3.8 * Math.abs(position - 2)));
    const p = position;
    const { size, cx, cy, glyphY } = traceLayout(innerWidth, innerHeight);
    const t = clamp(p - 1, 0, 3),
      i = Math.min(2, Math.floor(t)),
      u = t - i;
    const mix = u * u * (3 - 2 * u);
    const X = [0.54, 0, 0.24, 0.68],
      Y = [0, paper ? 0.254 : 0, 0, 0.28];
    const px = cx + size * 0.5 * ((X[i] ?? 0) + ((X[i + 1] ?? 0) - (X[i] ?? 0)) * mix);
    const py = cy - size * 0.5 * ((Y[i] ?? 0) + ((Y[i + 1] ?? 0) - (Y[i] ?? 0)) * mix + Math.sin(u * Math.PI) * 0.21);
    const enter = clamp(p);
    const sx = cx - size * 0.552,
      sy = glyphY;
    parcel.style.transform = `translate3d(${sx + (px - sx) * enter}px,${sy + (py - sy) * enter}px,0)`;
    parcel.style.opacity = String(1 - Math.sin(Math.PI * enter) * 0.32);

    const nearest = Math.round(p);
    label.style.opacity = String(clamp(1.45 - 4.8 * Math.abs(p - nearest)));
  }
  function go(index: number) {
    stopTour();
    scrollTo({ top: (lengthPx() * index) / 4, behavior: stopped ? 'instant' : 'smooth' });
  }
  let lastRange = 0,
    settleAt = 0;
  function readScroll() {
    if (lastRange && lastRange !== lengthPx()) return;
    settleAt = performance.now() + 130;
    target = clamp((4 * scrollY) / Math.max(1, lengthPx()), 0, 4);
    requestFrame();
  }

  function ui() {
    trace();
    const nearest = Math.round(position);
    const next = current < 0 || Math.abs(position - nearest) < 0.3 ? nearest : current;
    if (current !== next) {
      current = next;
      setStep(next);
    }
    const k = Math.min(3, Math.floor(position));
    const left = progress[k] ?? 0;
    nav.style.setProperty('--pct', `${left + ((progress[k + 1] ?? left) - left) * (position - k)}px`);
    main.style.setProperty('--clarity', String(clamp(1.42 - 4 * Math.abs(position - nearest), 0.12, 1)));
    main.style.setProperty('--depth', `${position * 25}%`);
  }
  const surface = $('.surface');
  let canvas = document.createElement('canvas');
  surface.append(canvas);
  let gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false });
  let ctx: CanvasRenderingContext2D | null = null;
  let gpu: ReturnType<typeof prepare> | undefined;
  function fallback() {
    gl = null;
    canvas = document.createElement('canvas');
    surface.replaceChildren(canvas);
    ctx = canvas.getContext('2d');
  }
  try {
    if (gl) gpu = prepare(gl);
    else fallback();
  } catch {
    fallback();
  }
  const { software = false, capacity = 0, maxBuffer = 4096, attrib = 0 } = gpu ?? {};

  let paper = false;
  function palette() {
    paper = main.dataset.paper === 'true';
    if (gl && gpu) {
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,
        paper ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE,
        gl.ONE,
        paper ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE,
      );
      gl.uniform1f(gpu.uniforms.paper, Number(paper));
    }
    shown = -1;
    requestFrame();
  }
  let dots = 0;
  let x = 0,
    y = 0,
    mx = 0,
    my = 0,
    hitX = 0,
    hitY = 0,
    lastHit = -20,
    lastMove = -20,
    power = 0,
    raf = 0,
    clock = 0,
    last = 0,
    ratio = 1;
  const meter = new URLSearchParams(location.search).get('fps') === '1' ? $('#meter') : null;
  const tiers = ['Eco', 'Standard', 'High', 'Ultra'];
  const coarse = matchMedia('(pointer:coarse)');
  const phone = () => innerWidth < 700 || (innerHeight < 700 && coarse.matches);
  const maxTier = () =>
    !gl || software ? 0 : phone() ? 2 : innerWidth * innerHeight * devicePixelRatio ** 2 > 3700000 ? 3 : 2;
  let level = maxTier() ? 1 : 0,
    sizeDirty = true,
    activeUntil = performance.now() + 2400,
    deadline = 0,
    pace = 0;
  let probeUntil = gl && !software && !phone() && !stopped ? performance.now() + 4600 : 0;
  let sampleStart = 0,
    frames = 0,
    displayFPS: string | number = '–',
    layers = 1;
  let windowStart = -1,
    draws = 0,
    good = 0,
    holdUntil = 0;
  function resetWindow() {
    windowStart = -1;
    draws = 0;
    good = 0;
  }
  function resetMeter() {
    resetWindow();
    deadline = 0;
    sampleStart = 0;
    frames = 0;
    displayFPS = stopped ? 0 : '–';
    if (meter) meter.hidden = false;
  }
  function adapt(now: number, active: boolean) {
    if (!active || !gl || software || stopped) {
      resetWindow();
      return;
    }
    if (windowStart < 0) {
      windowStart = now;
      return;
    }
    sampleQuality(now);
  }
  function sampleQuality(now: number) {
    draws++;
    const elapsed = now - windowStart;
    // Two simultaneous layers may saturate the GPU before a full sample.
    if (elapsed < 500 && (elapsed < 205 || draws * 1000 >= elapsed * 40)) return;
    const fps = (1000 * draws) / elapsed;
    windowStart = now;
    draws = 0;
    good = fps >= 57.5 ? good + 1 : 0;
    if (fps < 52 && level > 0) {
      level--;
      sizeDirty = true;
      holdUntil = now + 12000;
      resetWindow();
    } else if (good >= 3 && level < maxTier() && now >= holdUntil) {
      level++;
      sizeDirty = true;
      resetWindow();
    }
  }
  function configure() {
    sizeDirty = false;
    level = Math.min(level, maxTier());
    const compact = phone(),
      base = compact ? 74000 : 148000;
    const pixels = (compact ? [1.1, 2.35, 3.7] : [1.45, 2.35, 3.7, 8.2944])[level] ?? 1.1;
    dots = !gl
      ? 0
      : software
        ? 43000
        : Math.min(capacity, (compact ? [44000, 74000, 108000] : [86000, 148000, 220000, 350000])[level] ?? 44000);
    setSize(pixels, base);
  }
  function setSize(pixels: number, base: number) {
    const limit = software || !gl ? 1 : level > 1 ? 3 : 2;
    ratio = Math.min(
      limit,
      devicePixelRatio,
      Math.sqrt((pixels * 1e6) / (innerWidth * innerHeight)),
      maxBuffer / Math.max(innerWidth, innerHeight),
    );
    const w = Math.max(1, Math.floor(innerWidth * ratio)),
      h = Math.max(1, Math.floor(innerHeight * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (!gl || !gpu) return;
    const { uniforms } = gpu;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(uniforms.density, software ? 1 : dots / base);
  }
  function countDraw(now: number, rate: number) {
    if (!meter) return;
    if (!stopped) {
      if (!sampleStart) sampleStart = now;
      else {
        frames++;
        if (now - sampleStart >= 1000) {
          displayFPS = Math.round((1000 * frames) / (now - sampleStart));
          sampleStart = now;
          frames = 0;
        }
      }
    }
    showMeter(rate);
  }
  function showMeter(rate: number) {
    if (!meter) return;
    const tag = !gl ? '2D' : software ? 'CPU' : tiers[level];
    const title = `${displayFPS} FPS · ${tag}`;
    const size = `${canvas.width}×${canvas.height}`;
    const detail = `${size + (gl ? ` · ${layers > 1 ? '2×' : ''}${dots / 1000}k` : '')} · →${rate}`;
    updateMeter(title, detail);
  }
  function updateMeter(title: string, detail: string) {
    const first = meter?.firstElementChild,
      last = meter?.lastElementChild;
    if (first && first.textContent !== title) first.textContent = title;
    if (last && last.textContent !== detail) last.textContent = detail;
  }
  function draw(now: number) {
    raf = 0;
    if (document.hidden) return;
    const active = now < Math.max(activeUntil, probeUntil) || position !== target;
    const rate = frameRate(active);
    if (!due(rate, now)) {
      requestFrame();
      return;
    }
    adapt(now, active);
    if (sizeDirty) configure();
    update(now);
    paint();
    drawLayers();
    if (meter) countDraw(performance.now(), rate);
    if (!stopped) requestFrame();
  }
  function frameRate(active: boolean) {
    if (stopped) return 0;
    if (!gl) return 30;
    if (software) return 14;
    return active ? 60 : 30;
  }
  function due(rate: number, now: number) {
    if (rate !== pace) {
      pace = rate;
      deadline = 0;
    }
    if (rate && now < deadline - 0.7) {
      return false;
    }
    if (rate) {
      const step = 1000 / rate;
      deadline = deadline && now - deadline < step ? deadline + step : now + step;
    }
    return true;
  }
  function update(now: number) {
    const dt = Math.min(0.09, (now - last) / 1000);
    last = now;
    if (!stopped) clock += dt;
    if (stopped || now >= settleAt) target = Math.round(target);
    position = stopped ? Math.round(target) : position + (target - position) * (1 - Math.exp(-dt * 17));
    if (!stopped && Math.abs(position - target) < 0.0008) position = target;
    if (position !== shown) {
      ui();
      shown = position;
    }
    const ease = 1 - Math.exp(-dt * 10);
    x += (mx - x) * ease;
    y += (my - y) * ease;
    power += (Math.max(0, 1 - (clock - lastMove) * 0.52) - power) * ease;
  }
  function pixelScale() {
    return software ? 1.56 : phone() ? 0.98 : 1.26;
  }
  function paint() {
    if (!gl || !gpu) {
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const { uniforms } = gpu;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uniforms.mouse, stopped ? 0 : x, stopped ? 0 : y);
    gl.uniform2f(uniforms.hit, hitX, hitY);
    gl.uniform1f(uniforms.age, stopped ? 10 : clock - lastHit);
    gl.uniform1f(uniforms.power, stopped ? 0 : power);
    gl.uniform1f(uniforms.time, clock);
    gl.uniform1f(uniforms.aspect, canvas.width / canvas.height);
    gl.uniform1f(uniforms.px, ratio * pixelScale());
    gl.uniform1f(uniforms.stage, -1);
    gl.uniform1f(uniforms.dist, position);
    gl.drawArrays(gl.POINTS, 0, dust);
  }
  function drawLayers() {
    layers = 0;
    if (position >= 1) {
      drawLayer(position, 0);
      return;
    }
    if (position > 0.01) drawLayer(1, 1 - position);
    if (position <= 0.86) drawLayer(0, -position);
  }
  function drawLayer(stage: number, distance: number) {
    layers++;
    if (!gl || !gpu) {
      if (ctx) draw2D({ ctx, stage, d: distance, clock, ratio, paper });
      return;
    }
    gl.uniform1f(gpu.uniforms.stage, stage);
    gl.uniform1f(gpu.uniforms.dist, distance);
    gl.drawArrays(gl.POINTS, dust, dots);
    gl.vertexAttribPointer(attrib, 4, gl.FLOAT, false, 0, 16 * (dust + capacity));
    gl.drawElements(gl.LINES, segments * lines * 2, gl.UNSIGNED_SHORT, 0);
    gl.vertexAttribPointer(attrib, 4, gl.FLOAT, false, 0, 0);
  }
  let shown = -1;
  function requestFrame() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function resize() {
    const range = lengthPx();
    if (lastRange && lastRange !== range) scrollTo({ top: (target * range) / 4, behavior: 'instant' });
    lastRange = range;
    resetWindow();
    sizeDirty = true;
    progress = Array.from(nav.querySelectorAll('button'), (button, index) =>
      index === 4 ? nav.clientWidth : index ? button.offsetLeft + button.offsetWidth / 2 : 0,
    );
    readScroll();
    shown = -1;
  }
  function mode(stop: boolean) {
    stopTour();
    if (stop) {
      probeUntil = 0;
      if (current >= 0) {
        target = current;
        scrollTo({ top: (lengthPx() * current) / 4, behavior: 'instant' });
      }
    }
    stopped = stop;
    setPaused(stop);
    resetMeter();
    shown = -1;
    lastMove = lastHit = -20;
    requestFrame();
  }
  function move(event: PointerEvent) {
    if (stopped) return;
    mx = (event.clientX / innerWidth) * 2 - 1;
    my = 1 - (2 * event.clientY) / innerHeight;
    if (event.type === 'pointerdown') {
      x = hitX = mx;
      y = hitY = my;
      lastHit = clock;
    }
    activeUntil = performance.now() + 1500;
    lastMove = clock;
  }

  motion.addEventListener('change', () => mode(motion.matches), { signal });
  window.addEventListener('resize', resize, { signal });
  window.addEventListener(
    'scroll',
    () => {
      activeUntil = performance.now() + 900;
      readScroll();
    },
    { passive: true, signal },
  );
  window.addEventListener('pointermove', move, { passive: true, signal });
  window.addEventListener('pointerdown', move, { passive: true, signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      resetMeter();
      if (document.hidden) {
        stopTour();
        cancelAnimationFrame(raf);
        raf = 0;
      } else requestFrame();
    },
    { signal },
  );
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      fallback();
      resize();
    },
    { signal },
  );
  if (scrollY === 0 && new URLSearchParams(location.search).get('start') === 'contracts')
    scrollTo({ top: lengthPx() / 2, behavior: 'instant' });
  const theme = new MutationObserver(palette);
  theme.observe(main, { attributes: true, attributeFilter: ['data-paper'] });
  palette();
  mode(stopped);
  resize();
  position = Math.round(target);
  ui();
  document.fonts.ready.then(() => {
    if (!signal.aborted) resize();
  });
  return {
    go,
    toggle: () => mode(!stopped),
    advance() {
      if (playing) go(Math.round(position));
      else if (!current && !stopped) runTour();
      else go((current + 1) % 5);
    },
    dispose() {
      theme.disconnect();
      events.abort();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(tour);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
