type DrawArgs = {
  paper: boolean;
  ctx: CanvasRenderingContext2D;
  stage: number;
  d: number;
  clock: number;
  ratio: number;
};
type PointArgs = { stage: number; q: number; u: number; size: number; clock: number };
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
function wireColor(stage: number, v: number, paper: boolean) {
  if (paper) return Math.abs(stage - 2) < 0.5 && Math.floor(v * 4) !== 2 ? '#211e3440' : '#5822b388';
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
function glyph(u: number, v: number, clock: number) {
  const w = v < 0.67 ? v / 0.67 : (v - 0.67) / 0.33;
  const fold = Math.sin(u * 12 + w * 3 + clock * 0.544) * Math.sin(Math.PI * w);
  if (v >= 0.67) return { dx: -0.8 + 1.3 * u + 0.57 * w, dy: 0.08 + 0.9 * u - 0.16 * fold };
  const bend = clamp((u - 0.34) / 0.36) * Math.PI;
  const radius = 0.49 - 0.29 * w + 0.086 * fold;
  if (u < 0.1) {
    const top = 0.49 + radius + 0.1 * fold + 0.04 * Math.sin(10 * u + clock * 0.34);
    return { dx: -0.8 + (0.055 * fold + 0.18 * w) * (1 - 10 * u), dy: -0.09 - (top - 0.09) * 10 * u };
  }
  return {
    dx: 0.34 + radius * Math.sin(bend) + Math.min(u - 0.34, 0) * 4.75 - Math.max(u - 0.7, 0) * 3.8,
    dy: -0.49 - radius * Math.cos(bend) - 0.1 * fold - 0.04 * Math.sin(10 * u + clock * 0.34),
  };
}
export function traceLayout(w: number, h: number) {
  const portrait = w <= h;
  return {
    size: portrait ? Math.min(0.231 * h, 0.516 * w) : Math.min(0.57 * h, 0.29 * w),
    cx: w * (portrait ? 0.5 : 0.73),
    cy: h * (portrait ? 0.25 : 0.5),
    glyphY: h * (portrait ? 0.28 : 0.5),
  };
}
export function draw2D({ ctx, stage, d, clock, ratio, paper }: DrawArgs) {
  const canvas = ctx.canvas;
  const { size, cx, cy, glyphY } = traceLayout(canvas.width, canvas.height);
  const scale = 1 / Math.max(0.26, 1 + d * 1.35);
  ctx.globalAlpha = Math.max(0, 1 - Math.abs(d) * 1.13);

  ctx.lineWidth = 0.85 * ratio;
  const layerCenterY = stage === 0 ? glyphY : cy;
  const weight = paper ? clamp(1 - Math.abs(stage - 2)) : 0;
  for (let j = 0; j < 48; j++) {
    const q = (j + 0.5) / 48 - 0.5;
    ctx.strokeStyle = wireColor(stage, q + 0.5, paper);
    ctx.beginPath();
    for (let k = 0; k <= 144; k++) {
      const u = k / 144;
      let dx: number, dy: number;
      if (stage === 0) {
        const point = glyph(u, q + 0.5, clock);
        dx = point.dx * size * 0.62;
        dy = point.dy * size * 0.57;
      } else {
        const point = layerPoint({ stage, q, u, size, clock });
        const row = ((j % 12) + 0.5) / 6 - 1;
        dx = point.dx * (1 - weight) + weight * size * 0.37 * (u * 2 - 1 + row);
        dy = point.dy * (1 - weight) - weight * size * ((Math.floor(j / 12) - 1.5) * 0.22 + 0.08 * (u * 2 - 1 - row));
      }
      ctx.lineTo(cx + dx * scale, layerCenterY + dy * scale);
    }
    ctx.stroke();
  }
}
