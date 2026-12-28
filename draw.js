// Ink: a fingertip's path becomes a line that swells where the hand slows and thins where it runs.
//
// A line is { x: [], y: [], r: [] }: evenly spaced points, with half the line's width at each.
// Drawings live in a 300 × 300 square, the same numbers the seal is made from.

export const SQUARE = 300;

const WET = 3.5; // half-width of a slow line
const DRY = 1.45; // and of a fast one
const FAST = 1.15; // units per millisecond
const STEP = 1.5; // distance between points once a line is smooth

// time.js has these too, but it needs a browser.
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const ease = (t) => t * t * (3 - 2 * t);

/** Collects what the pointer reports and hands back a smooth line at any moment. */
export class Nib {
  #x = [];
  #y = [];
  #r = [];
  #time = 0;

  add(x, y, time, pressure) {
    const last = this.#x.length - 1;
    if (last < 0) {
      this.#push(x, y, pressure === undefined ? mix(DRY, WET, 0.7) : mix(1, 4, pressure));
      this.#time = time;
      return;
    }
    const gap = Math.hypot(x - this.#x[last], y - this.#y[last]);
    if (gap < 0.7) return;
    const speed = gap / Math.max(1, time - this.#time);
    const wanted = pressure === undefined ? mix(WET, DRY, ease(clamp(speed / FAST, 0, 1))) : mix(1, 4, pressure);
    // Ink takes a moment to follow the hand, so the width never jumps.
    this.#push(x, y, mix(this.#r[last], wanted, clamp(gap / 14, 0.12, 0.6)));
    this.#time = time;
  }

  #push(x, y, r) {
    this.#x.push(x);
    this.#y.push(y);
    this.#r.push(r);
  }

  /** `ahead` holds points the browser predicts; they are drawn once and forgotten. */
  line({ done = false, ahead = [] } = {}) {
    const x = this.#x.concat(ahead.map((p) => p[0]));
    const y = this.#y.concat(ahead.map((p) => p[1]));
    const r = this.#r.concat(ahead.map(() => this.#r.at(-1)));
    if (x.length === 1) return { x, y, r: [WET * 1.12] };
    return taper(resample(soften(x), soften(y), r), done);
  }
}

/** Averages each point with its neighbours. The two ends stay put, so the line always reaches the finger. */
function soften(values) {
  let now = values;
  for (let pass = 0; pass < 2; pass++) now = now.map((v, i) => (i === 0 || i === now.length - 1 ? v : (now[i - 1] + 2 * v + now[i + 1]) / 4));
  return now;
}

/** Catmull-Rom through the points, sampled at an even distance. */
function resample(x, y, r) {
  const out = { x: [x[0]], y: [y[0]], r: [r[0]] };
  let left = STEP;
  for (let i = 0; i < x.length - 1; i++) {
    const a = Math.max(0, i - 1), b = i, c = i + 1, d = Math.min(x.length - 1, i + 2);
    const pieces = Math.max(1, Math.ceil(Math.hypot(x[c] - x[b], y[c] - y[b]) / (STEP / 3)));
    let px = x[b], py = y[b];
    for (let k = 1; k <= pieces; k++) {
      const t = k / pieces, t2 = t * t, t3 = t2 * t;
      const at = (v) => 0.5 * (2 * v[b] + (v[c] - v[a]) * t + (2 * v[a] - 5 * v[b] + 4 * v[c] - v[d]) * t2 + (3 * v[b] - v[a] - 3 * v[c] + v[d]) * t3);
      const nx = at(x), ny = at(y);
      left -= Math.hypot(nx - px, ny - py);
      if (left <= 0) {
        out.x.push(nx);
        out.y.push(ny);
        out.r.push(mix(r[b], r[c], t));
        left = STEP;
      }
      px = nx;
      py = ny;
    }
  }
  out.x.push(x.at(-1));
  out.y.push(y.at(-1));
  out.r.push(r.at(-1));
  return out;
}

/** The nib touches down softly and lifts off softly. */
function taper(line, done) {
  const n = line.x.length;
  const down = Math.min(n / 3, 7), up = Math.min(n / 3, 10);
  line.r = line.r.map((r, i) => {
    let k = mix(0.55, 1, ease(clamp(i / down, 0, 1)));
    if (done) k *= mix(0.38, 1, ease(clamp((n - 1 - i) / up, 0, 1)));
    return Math.max(0.55, r * k);
  });
  return line;
}

/**
 * The line that a hand drew, from the few points of it that an invite brings. The pen goes through them the way the hand
 * did: round where they turn a little, sharp at a corner, slow where they lie close together, and so darker there.
 */
export function redraw([xs, ys]) {
  const pen = new Nib(), last = xs.length - 1, at = (i) => [xs[clamp(i, 0, last)], ys[clamp(i, 0, last)]];
  const far = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);
  /** Which way the line runs at a point, for each unit of its length. At a corner it has no way at all. */
  const along = (i, axis) => {
    const a = at(i - 1), b = at(i), c = at(i + 1), before = far(a, b), after = far(b, c);
    if (!before || !after) return (c[axis] - a[axis]) / (before + after || 1);
    const on = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (before * after); // 1 is straight on, 0 a right angle
    return (clamp(2 * on - 0.4, 0, 1) * (((b[axis] - a[axis]) / before) * after + ((c[axis] - b[axis]) / after) * before)) / (before + after);
  };
  /** And how far that is felt: a long straight piece doesn't bend because of the short one next to it. */
  const pull = (i, axis, long) => along(i, axis) * Math.min(long, 2 * (far(at(i - 1), at(i)) || long), 2 * (far(at(i), at(i + 1)) || long));
  let time = 0;
  pen.add(...at(0), time);
  for (let i = 0; i < last; i++) {
    const b = at(i), c = at(i + 1), long = far(b, c), steps = Math.max(1, Math.round(long / 6)), speed = clamp(long / 46, 0.22, 0.95);
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const point = (axis) => (2 * t3 - 3 * t2 + 1) * b[axis] + (t3 - 2 * t2 + t) * pull(i, axis, long) + (3 * t2 - 2 * t3) * c[axis] + (t3 - t2) * pull(i + 1, axis, long);
      pen.add(point(0), point(1), (time += long / steps / speed));
    }
  }
  return pen.line({ done: true });
}

/** Adds one line, or the part between two points, to a path: the context's own, or a Path2D. */
export function trace(ctx, line, from = 0, to = line.x.length - 1, grow = 0) {
  const { x, y, r } = line;
  for (let i = from; i <= to; i++) {
    const r1 = Math.max(0.1, r[i] + grow);
    if (i > from) {
      const r0 = Math.max(0.1, r[i - 1] + grow);
      const long = Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]) || 1;
      const nx = -(y[i] - y[i - 1]) / long, ny = (x[i] - x[i - 1]) / long;
      ctx.moveTo(x[i - 1] - nx * r0, y[i - 1] - ny * r0);
      ctx.lineTo(x[i] - nx * r1, y[i] - ny * r1);
      ctx.lineTo(x[i] + nx * r1, y[i] + ny * r1);
      ctx.lineTo(x[i - 1] + nx * r0, y[i - 1] + ny * r0);
      ctx.closePath();
    }
    ctx.moveTo(x[i] + r1, y[i]);
    ctx.arc(x[i], y[i], r1, 0, 2 * Math.PI);
  }
}

const INK = "22, 14, 10";
const LAYERS = [[1.1, 0.16], [0.35, 0.3], [0, 0.94]]; // how much wider than the line, how dark

const LONG = 120; // points
/** A line in short stretches, [from, to]: browsers fill those far faster than one long shape that keeps crossing itself. */
export function* stretches(line) {
  const last = line.x.length - 1;
  for (let from = 0; from === 0 || from < last; from += LONG) yield [from, Math.min(from + LONG, last)];
}

const outlines = new WeakMap();
/**
 * A line's outline for each layer, stretch by stretch. Working it out takes longer than filling it, so it is done once.
 * A line that is still being drawn only changes at its end: the rest it takes from what it was a moment `before`.
 */
export function outline(line, before) {
  if (!outlines.has(line)) {
    const old = outlines.get(before), same = (i) => ["x", "y", "r"].every((part) => before[part][i] === line[part][i]);
    const pieces = Array.from(stretches(line), ([from, to]) => {
      let kept = Boolean(old) && to - from === LONG;
      for (let i = from; kept && i <= to; i++) kept = same(i);
      return { from, to, kept };
    });
    outlines.set(line, LAYERS.map(([grow], layer) => pieces.map(({ from, to, kept }, i) => {
      if (kept) return old[layer][i];
      const path = new Path2D();
      trace(path, line, from, to, grow);
      return path;
    })));
  }
  return outlines.get(line);
}

let sheet;
/** Dark ink with a thin halo where the paper drinks it. */
export function paintInk(ctx, lines) {
  const { width, height } = ctx.canvas;
  sheet ??= document.createElement("canvas").getContext("2d");
  if (sheet.canvas.width !== width || sheet.canvas.height !== height) Object.assign(sheet.canvas, { width, height });
  sheet.fillStyle = `rgb(${INK})`;
  LAYERS.forEach(([, alpha], i) => {
    // Each layer is first painted solid on a sheet of its own, so that the ink isn't darker where lines cross.
    sheet.setTransform(1, 0, 0, 1, 0, 0);
    sheet.clearRect(0, 0, width, height);
    sheet.setTransform(ctx.getTransform());
    for (const line of lines) for (const path of outline(line)[i]) sheet.fill(path);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha *= alpha;
    ctx.drawImage(sheet.canvas, 0, 0);
    ctx.restore();
  });
}

const ROOM = { width: 232, height: 262 };
/** Moves and scales a drawing so it sits in the middle of the square. Small ones grow, but only so much. */
export function settle(lines) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of lines) {
    for (let i = 0; i < x.length; i++) {
      left = Math.min(left, x[i]);
      right = Math.max(right, x[i]);
      top = Math.min(top, y[i]);
      bottom = Math.max(bottom, y[i]);
    }
  }
  const scale = Math.min(1.7, ROOM.width / Math.max(1, right - left), ROOM.height / Math.max(1, bottom - top));
  const dx = SQUARE / 2 - ((left + right) / 2) * scale, dy = SQUARE / 2 - ((top + bottom) / 2) * scale;
  const thick = clamp(Math.sqrt(scale), 0.8, 1.2);
  return {
    scale,
    dx,
    dy,
    lines: lines.map(({ x, y, r }) => ({ x: x.map((v) => v * scale + dx), y: y.map((v) => v * scale + dy), r: r.map((v) => v * thick) })),
  };
}

/** What makeSeal wants. */
export const strokesOf = (lines) => lines.map(({ x, y }) => [x, y]);

/**
 * Drawings for anyone who can't drag a finger: a hand's path at even moments, [x…] and [y…] for each line.
 * Points far apart were drawn fast, so the line comes out thin there, like everyone else's.
 */
const FACE = [
  [[98, 97, 96, 95, 99, 106, 117, 130, 147, 161, 173, 188, 198, 204, 207, 206, 205], [124, 126, 135, 151, 169, 187, 202, 213, 220, 217, 211, 198, 183, 165, 146, 130, 123]],
  [[154, 152, 143, 127, 113, 100, 90, 87, 81, 73, 78, 75, 65, 63, 69, 67, 57, 45], [74, 75, 74, 77, 84, 97, 115, 133, 154, 174, 185, 201, 211, 224, 237, 248, 259, 256]],
  [[155, 162, 176, 191, 204, 213, 218, 221, 228, 231, 226, 231, 241, 242, 237, 240, 251, 259, 261], [74, 75, 75, 82, 94, 109, 129, 149, 160, 177, 192, 202, 213, 224, 238, 248, 259, 256, 253]],
  [[153, 153, 151, 144, 131, 116, 101, 92, 91], [76, 78, 87, 99, 109, 115, 126, 141, 152]],
  [[156, 157, 160, 168, 182, 196, 206, 214, 215], [76, 78, 87, 99, 109, 115, 124, 141, 149]],
  [[148, 147, 138, 126, 122, 127, 140, 156, 169, 180, 179, 170, 157, 143, 139, 145, 156, 168, 168, 157, 149, 155, 158], [73, 72, 70, 62, 49, 36, 27, 24, 29, 42, 56, 66, 69, 63, 50, 40, 36, 42, 54, 59, 50, 46, 46]],
  [[193, 192, 184, 174, 164, 159, 156, 150, 156, 162, 164], [138, 137, 132, 131, 138, 149, 164, 181, 184, 182, 180]],
  [[139, 138, 129, 120, 109], [136, 136, 131, 132, 138]],
  [[111, 112, 118, 125, 131, 136], [158, 156, 151, 149, 153, 158]],
  [[170, 172, 178, 184, 191, 195], [158, 156, 151, 150, 154, 158]],
  [[92, 90, 85, 84, 88, 94, 98, 95, 94], [181, 182, 187, 193, 199, 197, 189, 184, 181]],
  [[211, 210, 205, 205, 210, 215, 217, 213, 211], [180, 182, 188, 193, 199, 197, 188, 183, 181]],
  [[126, 128, 131, 138, 150, 164, 175, 179], [189, 191, 196, 201, 204, 202, 195, 187]],
];
/** It grows: first the stem and its leaves, then the petals. */
const TULIP = [
  [[156, 157, 156, 154, 151, 149, 151, 153], [267, 257, 240, 223, 208, 190, 172, 168]],
  [[154, 142, 125, 106, 92, 79, 71, 64, 51, 40, 28, 38, 49, 68, 88, 104, 118, 129, 143, 150, 152], [263, 261, 255, 243, 228, 211, 194, 173, 157, 150, 146, 148, 149, 154, 165, 177, 192, 209, 229, 243, 247]],
  [[156, 157, 167, 183, 197, 208, 213, 213], [252, 253, 249, 238, 223, 202, 186, 182]],
  [[155, 160, 171, 189, 210, 223, 237, 251, 262, 267, 266, 257, 234, 214, 211], [234, 223, 208, 192, 180, 174, 174, 178, 192, 205, 203, 195, 191, 193, 195]],
  [[137, 135, 126, 112, 98, 84, 66, 59], [242, 240, 230, 214, 200, 186, 170, 164]],
  [[149, 149, 137, 125, 121, 121, 124, 133, 152, 165, 171, 169, 176, 188, 197, 198, 195, 188, 177, 158, 154], [165, 166, 160, 145, 129, 109, 96, 82, 63, 55, 45, 50, 60, 77, 98, 114, 131, 146, 159, 167, 166]],
  [[145, 133, 114, 103, 96, 91, 91, 101, 105, 101, 93, 99, 109, 127, 137, 138], [164, 162, 153, 140, 125, 107, 95, 71, 53, 38, 28, 34, 39, 55, 70, 73]],
  [[161, 174, 195, 209, 220, 227, 227, 223, 228, 239, 240, 228, 208, 192, 190], [165, 165, 158, 147, 132, 116, 101, 74, 58, 49, 48, 52, 61, 75, 78]],
  [[121, 118, 136, 151, 147, 157, 161], [51, 52, 41, 29, 31, 54, 58]],
];
/** For a daughter who has gone far away to work. First the body, then its wings open. */
const SWALLOW = [
  [[206, 208, 190, 186, 174, 156, 142, 131, 127, 114, 94, 70, 52, 48], [100, 96, 92, 104, 115, 126, 144, 167, 179, 186, 197, 202, 202, 201]],
  [[213, 216, 218, 203, 197, 189, 168, 146, 132, 127, 112, 102, 99, 98], [106, 105, 123, 126, 144, 154, 170, 180, 184, 193, 214, 237, 254, 258]],
  [[50, 60, 79, 102, 112, 120, 112, 109, 103, 99, 98], [202, 201, 201, 200, 198, 191, 201, 213, 237, 253, 256]],
  [[205, 206, 223, 225, 216, 214], [99, 100, 92, 87, 100, 108]],
  [[199, 201, 204], [107, 105, 110]],
  [[172, 172, 177, 179, 173, 162, 150, 133, 113, 91, 70, 50, 40, 25, 40, 51, 74, 95, 106, 105, 104, 113, 129, 139, 142], [114, 115, 103, 82, 68, 56, 47, 42, 40, 42, 48, 55, 60, 65, 61, 61, 64, 73, 78, 77, 90, 109, 131, 142, 145]],
  [[157, 158, 154, 145, 127, 119], [111, 106, 86, 72, 60, 59]],
  [[116, 112, 96, 73, 68], [69, 67, 63, 63, 65]],
  [[199, 198, 210, 231, 245, 256, 264, 267, 266, 260, 250, 242, 236, 238, 240, 238, 228, 227, 222, 207, 183, 169, 166], [139, 139, 133, 131, 137, 147, 161, 178, 197, 219, 240, 251, 264, 258, 246, 223, 204, 194, 200, 197, 182, 172, 170]],
  [[202, 206, 225, 237, 248, 249], [153, 152, 155, 162, 177, 185]],
  [[238, 241, 242, 237], [190, 194, 224, 231]],
];
export const READY = [FACE, TULIP, SWALLOW]; // the first one is Elif's face: she is on the cover, too
export const BEAT = 12; // milliseconds between those points
