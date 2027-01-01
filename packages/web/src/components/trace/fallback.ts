type DrawArgs = { ctx: CanvasRenderingContext2D; stage: number; d: number; clock: number; ratio: number };
type PointArgs = { stage: number; q: number; u: number; size: number; clock: number };
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
function wireColor(stage: number, v: number) {
  if (stage > 3.6 && Math.floor(v * 4) !== 2) return '#c9b0ff30';
  if (stage > 2.6 && stage < 3.6 && v > 0.8) return '#ffffff99';
  return '#c9b0ff88';
}
function layerPoint({ stage, q, u, size, clock }: PointArgs) {
  const x = u * 2 - 1,
    v = q + 0.5,
    lane = q > 0 ? 1 : -1,
    f = ((v * 4) % 2) - 1;
  const a = clamp(stage - 1),
    b = clamp(stage - 2),
    c = clamp(stage - 3),
    curve = clamp((0.18 - x) / 1.11);
  const wave =
    lane * 0.31 +
    f * 0.19 +
    0.17 * Math.sin(4.2 * x - clock * 0.55 + f * 0.42) +
    0.1 * Math.sin(3 * x + clock * 0.34) * lane;
  const band = (v * 2) % 1,
    cell = Math.floor(band * 12.5),
    edge = band * 12.5 - cell;
  const radius = 0.65 + 0.091 * cell + 0.055 * edge,
    side = Math.abs(x);
  const gx = band < 0.4 ? clamp(x * 1.42, -1, 1) * 0.53 * radius + 0.092 * (cell - 2) : x * 1.38;
  const gate =
    band < 0.4
      ? lane * radius * 0.87 * (1 - 0.48 * Math.min(1, side * 1.42) - 0.52 * Math.max(0, (side - 0.704225) * 3.381)) +
        0.024 * (cell - 2)
      : (0.56 + 0.44 * clamp(side / 0.58)) * (lane * (0.24 + 0.055 * x) + ((band - 0.4) / 0.3 - 1) * 0.135) +
        0.12 * Math.sin(5 * x + f - clock * 0.61) * clamp(-x * 2);

  const fork =
    v > 0.8 ? 0.61 * curve + (v - 0.9) * 1.15 : lane * 0.2 * curve + f * (0.16 + 0.37 * curve) * 0.29 - 0.18 * curve;
  const row = ((v * 8) % 2) - 1,
    archive = (Math.floor(v * 4) - 1.5) * 0.381 - 0.165 * row + 0.148 * x;
  const dx = 0.5 * size * (x * 1.28 * (1 - a) + gx * (a - b) + 1.32 * x * (b - c) + (0.96 * x + row * 0.39) * c);
  const dy = -0.5 * size * (wave + (gate - wave) * a + (fork - gate) * b + (archive - fork) * c);
  return { dx, dy };
}
export function draw2D({ ctx, stage, d, clock, ratio }: DrawArgs) {
  const canvas = ctx.canvas;
  const w = canvas.width,
    h = canvas.height,
    portrait = w <= h;
  const size = portrait ? Math.min(0.231 * h, 0.516 * w) : Math.min(0.57 * h, 0.29 * w);
  const scale = 1 / Math.max(0.26, 1 + d * 1.35);
  ctx.globalAlpha = Math.max(0, 1 - Math.abs(d) * 1.13);
  ctx.strokeStyle = '#c9b0ff77';
  ctx.lineWidth = 0.85 * ratio;
  const layerCenterX = portrait ? w * 0.5 : w * 0.73,
    layerCenterY = portrait ? h * 0.25 : h * 0.5;
  for (let j = 0; j < 48; j++) {
    const q = (j + 0.5) / 48 - 0.5;
    ctx.strokeStyle = wireColor(stage, q + 0.5);
    ctx.beginPath();
    for (let k = 0; k <= 144; k++) {
      const u = k / 144,
        angle = u * Math.PI * 2;
      const r = 1 + 0.39 * q + 0.14 * Math.sin(3 * angle + 5 * q + clock * 0.33) + 0.09 * Math.cos(5 * angle - 7 * q);
      let dx = Math.cos(angle) * r * w * (portrait ? 0.76 : 0.59),
        dy = Math.sin(angle) * r * h * 0.337;
      let cx = 0.5 * w,
        cy = 0.48 * h;
      if (stage) {
        cx = layerCenterX;
        cy = layerCenterY;
        const point = layerPoint({ stage, q, u, size, clock });
        dx = point.dx;
        dy = point.dy;
      }
      ctx.lineTo(cx + dx * scale, cy + dy * scale);
    }
    ctx.stroke();
  }
}
