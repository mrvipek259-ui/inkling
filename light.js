// Light. The wall is painted twice, once by dusk and once by the lamp in her phone; the lamp's
// level is how much of the second picture shows. Her drawing stands in front of that lamp, so
// when it catches, the drawing's shadow falls across the whole room.
import { SQUARE, outline, paintInk, settle, stretches, trace } from "./draw.js";
import { arrived, calm, clamp, mix, play, smooth } from "./time.js";

const DETAIL = 0.5; // wall pixels per CSS pixel: plaster is soft, and this keeps phones quick

/** The same wall every time, whatever the window size. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds one layer of smooth noise, `cell` pixels wide. */
function octave(out, width, height, cell, amount, random) {
  const columns = Math.ceil(width / cell) + 2, rows = Math.ceil(height / cell) + 2;
  const grid = Float32Array.from({ length: columns * rows }, () => random() * 2 - 1);
  const left = new Int32Array(width), along = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    left[x] = x / cell;
    along[x] = smooth(x / cell - left[x]);
  }
  for (let y = 0, i = 0; y < height; y++) {
    const row = Math.floor(y / cell), down = smooth(y / cell - row), a = row * columns, b = a + columns;
    for (let x = 0; x < width; x++, i++) {
      const k = left[x], t = along[x];
      const top = grid[a + k] + (grid[a + k + 1] - grid[a + k]) * t;
      const low = grid[b + k] + (grid[b + k + 1] - grid[b + k]) * t;
      out[i] += amount * (top + (low - top) * down);
    }
  }
}

/** Three quick passes of a box blur look like a real soft edge. */
function blur(map, width, height, radius) {
  let from = map, to = new Float32Array(map.length);
  const span = 2 * radius + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (const [long, wide, next, over] of [[width, height, 1, width], [height, width, width, 1]]) {
      for (let line = 0; line < wide; line++) {
        const base = line * over;
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += from[base + clamp(k, 0, long - 1) * next];
        for (let k = 0; k < long; k++) {
          to[base + k * next] = sum / span;
          sum += from[base + Math.min(long - 1, k + radius + 1) * next] - from[base + Math.max(0, k - radius) * next];
        }
      }
      [from, to] = [to, from];
    }
  }
  return from;
}

/** 1 inside the box, 0 outside, soft in between. */
function box(x, y, b, soft) {
  if (x < b.left - soft || x > b.right + soft || y < b.top - soft || y > b.bottom + soft) return 0;
  return clamp((x - b.left) / soft + 0.5) * clamp((b.right - x) / soft + 0.5) * clamp((y - b.top) / soft + 0.5) * clamp((b.bottom - y) / soft + 0.5);
}

/** Linear light to a screen value: bright parts roll off gently instead of burning out. */
const FILM = Float32Array.from({ length: 4097 }, (_, i) => 255 * (1 - Math.exp((-1.35 * i) / 1024)) ** (1 / 2.2));
const film = (v) => FILM[Math.min(4096, v * 1024) | 0];

/** What a wall pixel gets: its light, the way that light travels, and how much the bumps show. */
const lit = { red: 0, green: 0, blue: 0, alongX: 0, alongY: 0, relief: 0 };

export class Wall {
  #plaster;
  #size = "";
  #jobs = []; // what is still to be painted, in this order
  #busy = false;

  constructor({ dusk, night, lamp, embers }) {
    Object.assign(this, { dusk, night, lamp, embers });
  }

  /**
   * The daylight never changes, so it is painted once for each window size. The sun stays between `clear` and `foot`, and
   * right of `side`, away from the text. With the lamp on nobody sees it yet: then it is `later`.
   */
  resize(width, height, { clear, foot, side = 0, later = false }) {
    const w = Math.ceil(width * DETAIL), h = Math.ceil(height * DETAIL);
    if (this.#size === `${w}x${h}`) return;
    this.#size = `${w}x${h}`;
    for (const canvas of [this.dusk, this.night, this.lamp, this.embers]) [canvas.width, canvas.height] = [w, h];
    const random = dice(20261123), stain = new Float32Array(w * h), bumps = new Float32Array(w * h);
    octave(stain, w, h, 130, 0.6, random);
    octave(stain, w, h, 38, 0.4, random);
    octave(bumps, w, h, 26, 2.4, random);
    octave(bumps, w, h, 9, 0.8, random);
    octave(bumps, w, h, 3.2, 0.34, random);
    this.#plaster = { stain, bumps, random };

    // The last sun comes in through a window, low, from the left.
    const end = w * 0.985, pane = Math.min(w * (w < h * 1.1 ? 0.47 : 0.3), ((foot - clear) * DETAIL) / 2.88, (end - side * DETAIL) / 2), startX = end - pane * 2, startY = clear * DETAIL + 0.68 * pane;
    this.#add(this.dusk, (x, y) => {
      const u = x / w, v = y / h, low = smooth(clamp(0.6 * u + 0.66 * v - 0.14)), sky = clamp(1 - 0.9 * u - 0.6 * v);
      const a = (x - startX) / pane, b = (y - startY) / pane + 0.34 * a, column = a - Math.floor(a), row = b - Math.floor(b), soft = 0.09 + 0.05 * b;
      let sun = 0;
      if (a > -0.2 && a < 2.2 && b > -0.2 && b < 2.3) {
        const across = clamp((a + soft / 2) / soft) * clamp((2 - a + soft / 2) / soft), down = clamp((b + soft / 2) / soft) * smooth(clamp((2.2 - b) / 1.1));
        const bars = clamp((Math.min(column, 1 - column) - 0.035) / soft + 0.5) * clamp((Math.min(row, 1 - row) - 0.03) / soft + 0.5);
        sun = across * down * bars;
      }
      lit.red = 0.033 + 0.066 * low + 0.012 * sky + 0.16 * sun;
      lit.green = 0.026 + 0.026 * low + 0.013 * sky + 0.07 * sun;
      lit.blue = 0.047 + 0.021 * low + 0.034 * sky + 0.034 * sun;
      lit.alongX = -0.8;
      lit.alongY = -0.6;
      lit.relief = 0.05 + 0.1 * sun;
    });
    if (!later) this.finish(this.dusk);
    // Later only the sky is left. On a small screen the cover stands in front of it.
    this.#add(this.night, (x, y) => {
      const u = x / w, v = y / h, sky = clamp(1 - 0.75 * u - 0.5 * v);
      lit.red = 0.0125 + 0.012 * sky;
      lit.green = 0.0125 + 0.0155 * sky;
      lit.blue = 0.026 + 0.034 * sky;
      lit.alongX = 0.7;
      lit.alongY = 0.7;
      lit.relief = 0.06;
    }, { first: later });
  }

  /**
   * What the lamp does to the room. Everything is in page pixels.
   *   lamp      { x, y, reach }
   *   drawing   { lines, x, y, scale }, where the square's corner sits on her screen
   *   throwing  how many times larger the shadow is than the drawing
   *   hers      the box of her phone; light leaks out all around it
   *   phones    boxes that stand in the light's way
   *   words     the boxes where text sits. Pale words want less light there (`hush.light`), dark ones
   *             want no shadow (`hush.shadow`); either fades out over `hush.soft` pixels. A box can have a `soft`
   *             of its own, and want `more` of it than the others
   * It paints a few rows a frame, well before the light is needed. `painted` resolves when the picture is there.
   */
  warm({ lamp, drawing, throwing, hers, phones, words, hush }) {
    const at = (b) => ({ left: b.left * DETAIL, right: b.right * DETAIL, top: b.top * DETAIL, bottom: b.bottom * DETAIL });
    const lx = lamp.x * DETAIL, ly = lamp.y * DETAIL, reach = lamp.reach * DETAIL, shade = this.#shadow(drawing, lamp, throwing);
    const behind = phones.map(at).map((b) => ({ left: lx + (b.left - lx) * 1.3, right: lx + (b.right - lx) * 1.3, top: ly + (b.top - ly) * 1.3, bottom: ly + (b.bottom - ly) * 1.3 }));
    const leak = at(hers), wide = (62 * DETAIL) ** 2;
    const quiet = words.map((b) => ({ ...at(b), soft: (b.soft ?? hush.soft) * DETAIL, more: b.more })), { light: dimmer = 0, shadow: clearer = 0 } = hush;
    this.painted = this.#add(this.lamp, (x, y, i) => {
      const dx = x - lx, dy = (y - ly) * 0.88, far = Math.sqrt(dx * dx + dy * dy) || 1, r = far / reach, q = 1 + r * r;
      let text = 0;
      for (const b of quiet) text = Math.max(text, box(x, y, b, b.soft) * (b.more ?? 1));
      let direct = (1.85 / (q * Math.sqrt(q))) * (1 - 0.8 * shade[i] * (1 - clearer * text));
      for (const b of behind) direct *= 1 - 0.62 * box(x, y, b, reach * 0.34) * (1 - clearer * text);
      const gapX = Math.max(leak.left - x, 0, x - leak.right), gapY = Math.max(leak.top - y, 0, y - leak.bottom), away = 1 + (gapX * gapX + gapY * gapY) / wide;
      const light = (direct + 0.26 / (away * away) + 0.115 / (1 + 0.55 * r)) * (1 - dimmer * text);
      lit.red = 0.024 + 0.98 * light;
      lit.green = 0.014 + 0.485 * light * Math.sqrt(Math.sqrt(light));
      lit.blue = 0.02 + 0.125 * light * Math.sqrt(light);
      lit.alongX = dx / far;
      lit.alongY = dy / far;
      lit.relief = 0.18 * clamp(r * 1.3);
    }, { first: true });
  }

  /** One more picture to paint in the background, before or after the others. A newer one for the same canvas takes its place. */
  #add(canvas, shine, { first = false } = {}) {
    const old = this.#jobs.find((job) => job.canvas === canvas), job = { canvas, rows: this.#paint(canvas, shine) };
    const others = this.#jobs.filter((one) => one !== old);
    this.#jobs = first ? [job, ...others] : [...others, job];
    old?.done();
    if (!this.#busy) this.#work();
    return new Promise((done) => (job.done = done));
  }

  #work() {
    this.#busy = true;
    setTimeout(() => {
      const until = performance.now() + 5;
      while (this.#jobs.length && performance.now() < until) if (this.#jobs[0].rows.next().done) this.#jobs.shift().done();
      if (this.#jobs.length) this.#work();
      else this.#busy = false;
    }, 8);
  }

  /** Completes the picture on that canvas at once. */
  finish(canvas) {
    const job = this.#jobs.find((one) => one.canvas === canvas);
    if (!job) return;
    for (const _ of job.rows);
    this.#jobs = this.#jobs.filter((one) => one !== job);
    job.done();
  }

  *#paint(canvas, shine) {
    const { width: w, height: h } = canvas, { stain, bumps, random } = this.#plaster;
    const context = canvas.getContext("2d"), image = context.createImageData(w, h), data = image.data;
    for (let y = 0, i = 0, k = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++, k += 4) {
        shine(x, y, i);
        const slopeX = bumps[x < w - 1 ? i + 1 : i] - bumps[x > 0 ? i - 1 : i];
        const slopeY = bumps[y < h - 1 ? i + w : i] - bumps[y > 0 ? i - w : i];
        const wall = (1 + 0.1 * stain[i]) * Math.max(0.2, 1 + lit.relief * (slopeX * lit.alongX + slopeY * lit.alongY) * 2);
        const grain = (random() - 0.5) * 2.2; // hides the steps a dark gradient would show
        data[k] = film(lit.red * wall) + grain;
        data[k + 1] = film(lit.green * wall) + grain;
        data[k + 2] = film(lit.blue * wall) + grain;
        data[k + 3] = 255;
      }
      if (y % 6 === 5) yield;
    }
    context.putImageData(image, 0, 0);
  }

  #shadow(drawing, lamp, throwing) {
    const { width: w, height: h } = this.lamp, map = new Float32Array(w * h);
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.setTransform(...this.throwOnto(drawing, lamp, throwing));
    for (const line of drawing.lines) {
      for (const [from, to] of stretches(line)) {
        context.beginPath();
        trace(context, line, from, to, 0.6);
        context.fill();
      }
    }
    const pixels = context.getImageData(0, 0, w, h).data;
    for (let i = 0; i < map.length; i++) map[i] = pixels[i * 4 + 3] / 255;
    return blur(map, w, h, Math.max(1, Math.round(drawing.scale * throwing * 0.55)));
  }

  /** The transform from the drawing's square to the wall. */
  throwOnto({ x, y, scale }, lamp, throwing) {
    const k = throwing * DETAIL;
    return [scale * k, 0, 0, scale * k, (lamp.x + (x - lamp.x) * throwing) * DETAIL, (lamp.y + (y - lamp.y) * throwing) * DETAIL];
  }
}

/**
 * The same sheet by daylight. The lit picture is bright enough to show every fibre, so we take
 * its glow away, keep the fibres and lay plain paper under them.
 */
export function dayPaper(litPaper, canvas) {
  const { width: w, height: h } = canvas, context = canvas.getContext("2d", { willReadFrequently: true });
  const wide = (litPaper.naturalHeight * w) / h, crop = [(litPaper.naturalWidth - wide) / 2, 0, wide, litPaper.naturalHeight];
  const small = Object.assign(document.createElement("canvas"), { width: Math.ceil(w / 14), height: Math.ceil(h / 14) });
  small.getContext("2d").drawImage(litPaper, ...crop, 0, 0, small.width, small.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(small, 0, 0, w, h);
  const glow = context.getImageData(0, 0, w, h).data;
  context.drawImage(litPaper, ...crop, 0, 0, w, h);
  const image = context.getImageData(0, 0, w, h), data = image.data, random = dice(7);
  for (let y = 0, k = 0; y < h; y++) {
    const v = y / h - 0.42;
    for (let x = 0; x < w; x++, k += 4) {
      const u = x / w - 0.5, fibre = (data[k] + 2 * data[k + 1] + data[k + 2] + 40) / (glow[k] + 2 * glow[k + 1] + glow[k + 2] + 40);
      const tone = fibre ** 2.2 * (1.03 - 0.42 * u * u - 0.36 * v * v), grain = (random() - 0.5) * 3;
      data[k] = 211 * tone + grain;
      data[k + 1] = 187 * tone + grain;
      data[k + 2] = 157 * tone + grain;
    }
  }
  context.putImageData(image, 0, 0);
}

/** Her screen: paper with a lamp behind it and her drawing in front. */
export class Lantern {
  #lines = [];
  #draft = null;
  #level = 0;
  #breath = 0;
  #turn = 0;
  #burnt = document.createElement("canvas");
  #map = document.createElement("canvas");
  #litPaper = new Image();

  /** `at` is where the square's corner sits on the screen; `onLevel` hears every change of the lamp. */
  constructor({ sheet, ink, halo, fuse, dimPaper, litPaper, at, onLevel, wall }) {
    Object.assign(this, { sheet, ink, halo, fuse, dimPaper, at, onLevel, wall });
    this.#litPaper.src = litPaper;
  }

  get level() {
    return this.#level;
  }

  loaded() {
    return Promise.all([arrived(this.#litPaper, "rgb(220, 176, 120)"), arrived(this.dimPaper, "rgb(68, 64, 61)")]);
  }

  get litPaper() {
    return this.#litPaper;
  }

  resize(width, height, sharp) {
    Object.assign(this, { width, height, sharp });
    for (const canvas of [this.ink, this.fuse, this.#burnt]) [canvas.width, canvas.height] = [Math.round(width * sharp), Math.round(height * sharp)];
    for (const canvas of [this.sheet, this.halo]) [canvas.width, canvas.height] = [width, height];
    [this.#map.width, this.#map.height] = [Math.ceil(width / 4), Math.ceil(height / 4)];
    this.show(this.#lines);
    this.#light(this.#level);
  }

  /** Puts a finished drawing on her paper. */
  show(lines) {
    this.#lines = lines;
    const context = this.ink.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.ink.width, this.ink.height);
    this.#aim(context, this.sharp);
    paintInk(context, lines);
  }

  /** Several drawings, small, on the same sheet: one for everyone on her list. show() brings the one back. */
  list(drawings) {
    const context = this.ink.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.ink.width, this.ink.height);
    for (const { lines, x, y, scale } of drawings) {
      context.setTransform(scale * this.sharp, 0, 0, scale * this.sharp, x * this.sharp, y * this.sharp);
      paintInk(context, lines);
    }
  }

  /** While she draws, the line under her finger has a layer of its own. It joins the paper when she lifts it. */
  draft(line) {
    const context = this.fuse.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.fuse.width, this.fuse.height);
    this.fuse.style.opacity = 1;
    if (line) {
      outline(line, this.#draft);
      this.#aim(context, this.sharp);
      paintInk(context, [line]);
    }
    this.#draft = line;
  }

  /**
   * Before the first line: what could stand here, in faint dashes, clearly not part of the drawing. One takes the whole
   * square; several stand side by side, clear of the edges. draft() wipes them.
   */
  guide(drawings, strength) {
    const context = this.fuse.getContext("2d"), many = drawings.length, size = many > 1 ? 0.9 / many : 1;
    const pen = 1 / Math.sqrt(size); // for small ones it gets finer, too, but not by as much
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.fuse.width, this.fuse.height);
    this.fuse.style.opacity = strength;
    this.#aim(context, this.sharp);
    context.translate((SQUARE * (1 - size * many)) / 2, (SQUARE * (1 - size)) / 2);
    context.scale(size, size);
    context.setLineDash([4.5 * pen, 7.5 * pen]);
    context.lineWidth = 2.3 * pen;
    context.lineCap = "round";
    context.strokeStyle = "rgba(42, 26, 18, 0.44)";
    context.beginPath();
    for (const lines of drawings) {
      for (const { x, y } of lines) x.forEach((_, i) => (i ? context.lineTo(x[i], y[i]) : context.moveTo(x[i], y[i])));
      context.translate(SQUARE, 0);
    }
    context.stroke();
    context.setLineDash([]);
  }

  keep(line) {
    this.draft(null);
    this.#lines = [...this.#lines, line];
    const context = this.ink.getContext("2d");
    this.#aim(context, this.sharp);
    paintInk(context, [line]);
  }

  get lines() {
    return this.#lines;
  }

  /** Slides the finished drawing to its place in the middle of the paper. */
  async settle() {
    const { lines, scale, dx, dy } = settle(this.#lines), before = this.#lines, context = this.ink.getContext("2d");
    if (!calm.matches) {
      let ready = 0;
      await play(480, (t) => {
        // In its new size every line needs a new outline: a few in each frame, so that nothing stops.
        while (ready < lines.length * t) outline(lines[ready++]);
        const k = smooth(t), size = mix(1, scale, k) * this.sharp;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, this.ink.width, this.ink.height);
        context.setTransform(size, 0, 0, size, (this.at.x + dx * k) * this.sharp, (this.at.y + dy * k) * this.sharp);
        paintInk(context, before);
      });
    }
    this.show(lines);
    return lines;
  }

  #aim(context, sharp) {
    context.setTransform(sharp, 0, 0, sharp, this.at.x * sharp, this.at.y * sharp);
  }

  /** How far the lamp is up, 0 to 1. `glow` is how far the burning lines show through. */
  #light(level, glow = 0) {
    this.#level = level;
    this.fuse.style.opacity = this.halo.style.opacity = glow;
    const context = this.sheet.getContext("2d"), { width, height } = this;
    context.globalCompositeOperation = "source-over";
    context.clearRect(0, 0, width, height);
    if (level > 0 || glow > 0) {
      context.drawImage(this.#map, 0, 0, width, height);
      context.globalAlpha = clamp(level);
      context.fillStyle = "#000";
      context.fillRect(0, 0, width, height);
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-in";
      const paper = this.#litPaper, tall = paper.naturalHeight || 1, wide = (tall * width) / height;
      context.drawImage(paper, (paper.naturalWidth - wide) / 2, 0, wide, tall, 0, 0, width, height);
      // A lamp that is only just catching burns orange.
      context.globalCompositeOperation = "source-atop";
      context.fillStyle = `rgba(255, 122, 32, ${0.62 * (1 - smooth(clamp(level * 1.15)))})`;
      context.fillRect(0, 0, width, height);
    }
    this.onLevel(level);
  }

  /** Her paper alone, for a small picture of the moment. */
  paper(context, width, height, light) {
    for (const [paper, level] of [[this.dimPaper, 1], [this.#litPaper, light]]) {
      const wide = Math.min(paper.naturalWidth, (paper.naturalHeight * width) / height), tall = (wide * height) / width;
      context.globalAlpha = level;
      context.drawImage(paper, (paper.naturalWidth - wide) / 2, 0, wide, tall, 0, 0, width, height);
    }
    context.globalAlpha = 1;
  }

  /** The light runs along her lines in the order she drew them; then the lamp catches. */
  async burn({ throwOnto, onFuse, onLamp }) {
    const going = this.#take();
    const points = [];
    for (const line of this.#lines) for (let i = 0; i < line.x.length; i++) points.push([line, i]);
    const burnt = this.#burnt.getContext("2d"), glow = this.halo.getContext("2d"), map = this.#map.getContext("2d"), wall = this.wall.embers.getContext("2d");
    for (const context of [burnt, glow, map, wall]) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    }
    this.#aim(burnt, this.sharp);
    this.#aim(glow, 1);
    this.#aim(map, 0.25);
    wall.setTransform(...throwOnto);
    const lightUp = (from, to) => {
      for (const [context, color, grow] of [[burnt, "#ffb65c", 0.25], [glow, "#ff8f2e", 2.2], [wall, "#ff9d45", 0.9]]) {
        context.fillStyle = color;
        context.beginPath();
        for (let i = from; i < to; i++) trace(context, points[i][0], Math.max(0, points[i][1] - 1), points[i][1], grow);
        context.fill();
      }
      for (let i = from; i < to; i += 3) {
        const [line, k] = points[i], shine = map.createRadialGradient(line.x[k], line.y[k], 0, line.x[k], line.y[k], 46);
        shine.addColorStop(0, "rgba(0,0,0,0.075)");
        shine.addColorStop(1, "rgba(0,0,0,0)");
        map.fillStyle = shine;
        map.fillRect(line.x[k] - 46, line.y[k] - 46, 92, 92);
      }
    };
    const embers = this.wall.embers.style;
    if (calm.matches) {
      lightUp(0, points.length);
      this.#paintFuse(points, points.length, 0);
      await play(500, (t) => this.#light(0, (embers.opacity = t)), going);
      if (!going()) return;
      onLamp?.();
      await play(900, (t) => this.#light(t, (embers.opacity = 1 - t)), going);
      return;
    }
    const long = clamp((points.length * 1.5) / 0.72, 1500, 2600);
    onFuse?.(long);
    let done = 0;
    embers.opacity = 1;
    await play(long, (t, ms) => {
      const reached = Math.round(points.length * (0.12 * t + 0.88 * t ** 1.35));
      if (reached > done) lightUp(done, reached);
      done = reached;
      this.#paintFuse(points, done, ms);
      this.#light(0.13 * t * t, 1);
    }, going);
    if (!going()) return;
    onLamp?.();
    // It stirs once, then it catches.
    const steps = [[0, 0.13], [130, 0.6], [270, 0.5], [620, 1], [1100, 0.96]];
    await play(steps.at(-1)[0], (_, ms) => {
      let i = 1;
      while (i < steps.length - 1 && steps[i][0] < ms) i++;
      const [from, a] = steps[i - 1], [to, b] = steps[i], level = mix(a, b, smooth(clamp((ms - from) / (to - from))));
      this.#light(level, (embers.opacity = clamp(1 - 1.15 * level)));
    }, going);
    if (going()) this.#breathe();
  }

  /** Lighting up and going out replace each other: whoever comes last has the lamp. */
  #take() {
    const turn = ++this.#turn;
    cancelAnimationFrame(this.#breath);
    return () => turn === this.#turn;
  }

  #paintFuse(points, reached, ms) {
    const context = this.fuse.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.fuse.width, this.fuse.height);
    context.drawImage(this.#burnt, 0, 0);
    if (reached < 1) return;
    this.#aim(context, this.sharp);
    // The last stretch is still white-hot.
    for (let i = Math.max(0, reached - 70); i < reached; i++) {
      const [line, k] = points[i];
      context.fillStyle = `rgba(255, 246, 219, ${((i - reached + 70) / 70) ** 1.6})`;
      context.beginPath();
      trace(context, line, k, k, 0.3);
      context.fill();
    }
    if (reached >= points.length) return;
    const [line, k] = points[reached - 1], x = line.x[k], y = line.y[k], size = 30 + 5 * Math.sin(ms / 23) + 4 * Math.sin(ms / 9);
    const head = context.createRadialGradient(x, y, 0, x, y, size);
    head.addColorStop(0, "rgba(255, 252, 236, 1)");
    head.addColorStop(0.12, "rgba(255, 238, 186, 0.95)");
    head.addColorStop(0.34, "rgba(255, 176, 78, 0.4)");
    head.addColorStop(1, "rgba(255, 130, 30, 0)");
    context.fillStyle = head;
    context.fillRect(x - size, y - size, size * 2, size * 2);
  }

  /** A flame is never quite still. */
  #breathe() {
    const start = performance.now();
    const step = (now) => {
      const t = (now - start) / 1000;
      this.#light(0.965 + 0.018 * Math.sin(t * 2.1) + 0.012 * Math.sin(t * 5.3 + 1) * Math.sin(t * 0.7));
      this.#breath = requestAnimationFrame(step);
    };
    this.#breath = requestAnimationFrame(step);
  }

  /** Turns the lamp down, and with it a fuse that is still running. */
  async out(ms = 1100) {
    const going = this.#take(), embers = this.wall.embers.style, from = this.#level, glow = Number(embers.opacity);
    if (from === 0 && glow === 0) return;
    const map = this.#map.getContext("2d");
    map.setTransform(1, 0, 0, 1, 0, 0);
    map.clearRect(0, 0, this.#map.width, this.#map.height);
    await play(calm.matches ? 400 : ms, (t) => this.#light(from * (1 - smooth(t)), (embers.opacity = glow * (1 - smooth(t)))), going);
  }
}
