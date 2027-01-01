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
  const open = clamp((0.38 - x) / 0.98);
  const wave =
    lane * (0.47 * open + 0.048) +
    (0.061 + open * 0.199) * (f + 0.58 * Math.sin(3.8 * x + 1.8 * f - 0.44 * clock + lane * 0.5)) +
    0.12 * Math.sin(5 * x - clock * 0.34) * open;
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

  const orbit = 0.59 + (v - 0.9) * 0.81;
  const fork =
    v > 0.8
      ? orbit * 1.22 * Math.sin(u * Math.PI * 2)
      : (lane * 0.18 + f * 0.115) * curve + 0.11 * Math.sin(8 * x - clock * 0.68 + 3 * v) + 0.042 * f;
  const forkX = v > 0.8 ? 0.24 + orbit * Math.cos(u * Math.PI * 2) + 0.14 * fork : 1.5 * x;
  const row = ((v * 8) % 2) - 1,
    archive = (Math.floor(v * 4) - 1.5) * 0.381 - 0.165 * row + 0.148 * x;
  const dx = 0.5 * size * (x * 1.48 * (1 - a) + gx * (a - b) + forkX * (b - c) + (0.96 * x + row * 0.39) * c);
  const dy = -0.5 * size * (wave + (gate - wave) * a + (fork - gate) * b + (archive - fork) * c);
  return { dx, dy };
}
function glyph(u: number, v: number, clock: number) {
  const w = v < 0.67 ? v / 0.67 : (v - 0.67) / 0.33;
  const fold = Math.sin(u * 12 + w * 3 + clock * 0.544) * Math.sin(Math.PI * w);
  if (v >= 0.67) return { dx: -0.8 + 1.16 * u + (0.54 + 0.12 * u) * w, dy: 0.08 + 0.9 * u - 0.16 * fold };
  const bend = clamp((u - 0.34) / 0.36) * Math.PI;
  const radius = 0.51 - 0.34 * w + 0.056 * fold;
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
    size: portrait ? Math.min(0.274 * h, 0.625 * w) : Math.min(0.57 * h, 0.29 * w),
    cx: w * (portrait ? 0.5 : 0.73),
    cy: h * (portrait ? 0.2775 : 0.5),
    glyphY: h * (portrait ? 0.303 : 0.5),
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
        dx = point.dx * size * 0.69;
        dy = point.dy * size * 0.59;
      } else {
        const point = layerPoint({ stage, q, u, size, clock });
        const row = ((j % 12) + 0.5) / 6 - 1;
        dx = point.dx * (1 - weight) + weight * size * 0.37 * (u * 2 - 1 + row);
        dy =
          point.dy * (1 - weight) -
          weight *
            size *
            ((Math.floor(j / 12) - 1.5) * 0.254 +
              0.071 * (u * 2 - 1 - row) +
              (Math.floor(j / 12) === 2 ? 0 : 0.042 * Math.sin(7.2 * u + row * 2 + clock * 0.34)));
      }
      ctx.lineTo(cx + dx * scale, layerCenterY + dy * scale);
    }
    ctx.stroke();
  }
}
