// Where the phones stand in each scene. Both are in view wherever they fit; on a small screen
// the camera follows the money, from the sender's side to hers.
import { clamp } from "./time.js";

const PHONE = { width: 300, height: 612 };
export const SCREEN = { width: 282, height: 594 };
export const SQUARE_AT = { x: -9, y: 76 }; // where the drawing's square sits on her screen
const LAMP = { x: 11, y: -56 }; // the lamp behind her paper, from the middle of the phone
/** On the cover a lie hangs over her drawing. So it stands lower there, as far as the phone is long enough. */
export const lower = (tall) => ({ x: SQUARE_AT.x, y: SQUARE_AT.y + Math.round(0.2 * (tall - 470)) });

const byId = (id) => document.getElementById(id);
export const stage = byId("stage"), mother = byId("mother"), paid = byId("paid"), elif = byId("elif"), stranger = byId("stranger");

// The same lines as in style/upright.css and style/sideways.css: upright phones and narrow windows, and a phone on its side.
export const narrow = matchMedia("(max-width: 620px), (max-width: 860px) and (max-aspect-ratio: 11/10)");
const sideways = matchMedia("(max-height: 520px) and (min-aspect-ratio: 11/10)");

/** Her list when the lower part of her phone is covered, and when all of it shows: where the drawings are and where the first row of coins lies. */
const SHORT = { y: 14, front: 288, rows: 3 }, TALL = { y: 118, front: 540, rows: 5 };
export const list = () => (stage.classList.contains("follow") ? SHORT : TALL);
const KEYS = [192, 172], WHOSE = 24; // three buttons under each other, in page pixels, with room and without, and the line over them; as in style/upright.css

/**
 * The code that makes another phone Elif's, [x, y, size] with a line under it, and right of it her mother's phone, up to
 * `most` large. Where they don't fit side by side the code stands alone and her phone comes when the money does.
 * `edge` is what stays free on either side of the stage, `ends` above and below.
 */
const CODE = { least: 260, good: 312, most: 430, gap: 40, line: 58 }; // smaller than `least`, not every camera reads it from a screen
function withCode(w, h, { most, level, edge = 0, ends = 30 }) {
  const wide = w - 2 * edge, tall = h - CODE.line - 2 * ends, s = Math.min(most, (wide - CODE.good - CODE.gap) / PHONE.width);
  if (s < Math.min(0.58, most)) return { away: true, mother: [w, level, most], code: [0, 0, Math.min(wide, tall, CODE.most)] };
  const phone = PHONE.width * s, all = Math.min(wide, CODE.most + 2 * CODE.gap + phone), free = all - phone - CODE.gap;
  return { mother: [(all - phone) / 2, level, s], code: [(free - all) / 2, level, Math.min(free, tall - 2 * Math.abs(level), CODE.most)] };
}

/**
 * The cover has her phone twice, on one floor: on the right the one that shines, on the left, `share` as large, the one with
 * a lie on it, which below 0.575 could no longer be read. Where height is short the phones get shorter before they get smaller.
 */
function twice(w, h, { above, below, gap, share, edge = 0, shortest = PHONE.height, loose = 0, aside = 0 }) {
  const room = h - above - below, wide = Math.min(1.3, (w - 2 * edge - gap) / (1 + share) / PHONE.width);
  const tall = clamp(room / wide, shortest, PHONE.height), lit = Math.min(wide, room / tall), dark = Math.max(lit * share, Math.min(lit, 0.575));
  const free = Math.max(0, w - 2 * edge - gap - PHONE.width * (lit + dark)), all = PHONE.width * (lit + dark) + gap + loose * free; // what is written under them is wider than small phones
  const right = all / 2 + Math.min(aside, free / 2), floor = h / 2 - below;
  return { tall, mother: [right - all + (PHONE.width / 2) * dark, floor - (tall / 2) * dark, dark], paid: [right - (PHONE.width / 2) * lit, floor - (tall / 2) * lit, lit] };
}

/** Offsets from the middle of the stage, and sizes. */
function positions(name, w, h) {
  if (sideways.matches && !narrow.matches) {
    // Hardly any height: the coins fly low, and to draw and to steal the phones come closer and run on below.
    const both = (h - 72) / PHONE.height, level = -3, apart = Math.min(w / 4, 200 * both + 40), aside = [-apart - 90, level, both];
    const alone = (h - 52) / PHONE.height, close = Math.min((h - 16) / 385, (w - 20) / PHONE.width), held = Math.min(0.8, (w / 2 - 2) / PHONE.width);
    return {
      cover: { payer: aside, ...twice(w, h, { above: 14, below: 52, gap: 20, share: 0.94, edge: 2, shortest: 500 }) },
      open: { mother: [0, -20, alone], payer: aside },
      draw: { mother: [0, 8 - h / 2 + (close * PHONE.height) / 2, close], payer: aside },
      pay: { mother: [apart, level, both], payer: [-apart, level, both] },
      watch: { mother: [apart, level, both], payer: [-apart, level, both] },
      pair: { away: true, mother: [w * 0.75, level, both], payer: aside },
      fool: { mother: [0, level, both], payer: aside },
      invite: { payer: aside, ...withCode(w, h, { most: both, level, ends: 8 }) },
      alone: { mother: [0, level, both], payer: aside },
      steal: { tight: true, mother: [w / 4, -20, alone], payer: [-w / 4, 44 - h / 2 + 306 * held, held] },
    }[name];
  }
  if (narrow.matches) {
    const near = (w - 90) / 2 / PHONE.width >= 0.7; // room for two phones that can still be read
    const above = h < 460 ? 46 : 74, both = clamp((h - above) / PHONE.height, 0.3, (w - 70) / PHONE.width), level = above / 2;
    const close = Math.min((h - 34) / 371, (w - 26) / PHONE.width); // near enough to draw with a finger; the paper runs on below
    const beside = Math.min(both, (w - 90) / 2 / PHONE.width), apart = Math.min(w / 4, PHONE.width * beside * 0.5 + 44);
    // The stolen phone stands above, whoever took it holds the buttons below. Without the height for a line above it, the line stands beside it.
    // Whose phone the lower one is, it says itself, unless that would leave too little of hers.
    const low = h < 460, whose = h >= 395, wide = Math.min(1.2, (w - 36) / PHONE.width), held = KEYS[Number(low)] + (whose ? WHOSE : 0) + 9 * wide + 24, over = low ? 4 : 32;
    const seen = clamp((h - held - over - 10) / (SHORT.front + 41), 0.3, (w - 60) / PHONE.width), pair = clamp((h - 36) / PHONE.height, 0.3, (w - 70) / 2 / PHONE.width);
    const small = clamp((h - 62) / PHONE.height, 0.3, (w - 4) / (PHONE.width - 9)), paper = (PHONE.width / 2 - 9) * small;
    return {
      cover: { payer: [-w, level, both], ...twice(w, h, { above: w < 600 ? 4 : 30, below: w >= 600 ? 74 : h < 260 ? 56 : 60, gap: clamp(w * 0.06, 18, 60), share: w < 600 ? 1 : 0.8, edge: clamp(w * 0.046, 20, 76), shortest: h < 240 ? 450 : 470, loose: w < 600 ? 0.35 : 0 }) },
      open: { mother: [0, level, both], payer: [-w, level, both] },
      draw: { mother: [0, 10 - h / 2 + (close * PHONE.height) / 2, close], payer: [-w, level, both] },
      pay: near ? { mother: [apart, level, beside], payer: [-apart, level, beside] } : { follow: true, mother: [w / 2 + both * 112, level, both], payer: [-w * 0.045, level, both] },
      watch: near ? { mother: [apart, level, beside], payer: [-apart, level, beside * 0.95] } : { follow: true, mother: [0, level, both], payer: [-w / 2 - both * 118, level, both] },
      pair: { away: true, mother: [w, level, both], payer: [-w, level, both] },
      fool: { from: [paper - w / 2 - 50, -21, small], mother: [paper - w / 2, -21, small], payer: [-w, level, both] }, // the edge of her paper in line with the words
      invite: { payer: [-w, level, both], ...withCode(w, h, { most: both, level, edge: clamp(w * 0.046, 20, 76), ends: 4 }) },
      alone: { mother: [0, 0, clamp((h - 20) / PHONE.height, 0.3, (w - 70) / PHONE.width)], payer: [-w, level, both] }, // these coins just fall in: no way through the air
      steal: near ? { mother: [w / 4 - 4, 18, pair], payer: [4 - w / 4, 18, pair] } : { follow: true, tight: true, whose, mother: [low ? 20 - w / 2 + 150 * seen : 0, over - h / 2 + 306 * seen, seen], payer: [0, h / 2 - held + 306 * wide, wide] },
    }[name];
  }
  const above = 86, below = 64; // the coins' way, and the line under the phones
  const both = clamp((h - above - below) / PHONE.height, 0.4, Math.min(1.12, w / 2 / 340)), level = (above - below) / 2;
  const alone = clamp((h - 40 - below) / PHONE.height, 0.45, 1.2), high = (40 - below) / 2, large = Math.min(alone, 1.12, w / 2 / 330);
  const apart = Math.min(w * 0.25, 260 * both + 40), aside = [-apart - 120, level, both], wide = Math.min(w * 0.25, 260 * large + 40);
  // The sound button is 97 wide and 44 high in the corner: a phone that would grow into it ends below it.
  const sound = clamp(h * 0.026, 14, 26) + 44;
  const clearOf = (x, s) => {
    if (x + 150 * s < w / 2 - 97 || h / 2 + high - 306 * s > sound) return [x, high, s];
    const less = Math.min(s, (h - sound - 8 - below) / PHONE.height);
    return [x, sound + 8 + 306 * less - h / 2, less];
  };
  const single = clearOf(0, alone), [, lean, near] = clearOf(wide, large);
  return {
    cover: { payer: aside, ...twice(w, h, { above: clamp(h * 0.1, 58, 110), below: 72 + clamp(h * 0.045, 20, 44), gap: clamp(w * 0.07, 26, 64), share: 0.7, aside: 20 }) },
    open: { mother: single, payer: aside },
    draw: { mother: single, payer: aside },
    pay: { mother: [apart, level, both], payer: [-apart, level, both] },
    watch: { mother: [apart * 0.92, level, both * 1.045], payer: [-apart * 1.06, level, both * 0.94] },
    pair: { away: true, mother: [w * 0.75, level, both], payer: aside },
    fool: { mother: [0, level, both], payer: aside },
    invite: { payer: aside, ...withCode(w, h, { most: both, level }) },
    alone: { mother: [0, level, both], payer: aside },
    steal: { mother: [wide, lean, near], payer: [-wide, lean, near] },
  }[name];
}

let shot = "cover", payer = elif;

const put = (phone, [x, y, s]) => {
  phone.style.setProperty("--x", `${x.toFixed(1)}px`);
  phone.style.setProperty("--y", `${y.toFixed(1)}px`);
  phone.style.setProperty("--s", s.toFixed(4));
};
/** Moves the phones at once, without the glide. */
function still(move) {
  stage.classList.add("still");
  move();
  void stage.offsetWidth;
  stage.classList.remove("still");
}

/** Moves both phones to a scene. Whoever is not in it waits outside, out of reach of the keyboard. */
export function place(name = shot, { who = payer, still: atOnce = false } = {}) {
  if (atOnce) still(() => move(name, who));
  else move(name, who);
}
function move(name, who) {
  shot = stage.dataset.shot = name;
  payer = who;
  const { width, height } = stage.getBoundingClientRect(), to = positions(name, width, height);
  stage.classList.toggle("follow", to.follow === true);
  stage.classList.toggle("tight", to.tight === true); // no room for more than the buttons
  stage.classList.toggle("low", height < 460);
  stage.classList.toggle("whose", to.whose === true);
  // What is written on a phone, and what is pressed there, keeps a size of its own however small the phone.
  const [k, away] = ["pay", "watch"].map((one) => positions(one, width, height).payer[2]);
  stage.style.setProperty("--k", Math.min(k, away).toFixed(3));
  stage.classList.toggle("small", k < 0.7);
  stage.style.setProperty("--tall", `${to.tall ?? PHONE.height}px`);
  const aim = (phone, spot, shown) => {
    put(phone, spot);
    phone.style.opacity = shown ? 1 : 0;
  };
  if (name === "cover") {
    // The face of whoever wrote the lie stands above it on a small phone, and on the smallest its letters stand closer, too.
    stage.classList.toggle("stacked", narrow.matches || to.mother[2] < 0.57);
    stage.classList.toggle("tiny", to.mother[2] < 0.447);
  }
  if (to.from && mother.style.opacity === "0") still(() => put(mother, to.from)); // out of sight until now: she comes from the near side, not over what is written
  aim(mother, to.mother, !to.away);
  if (to.paid) aim(paid, to.paid, true);
  else paid.style.opacity = 0;
  for (const phone of [elif, stranger]) {
    const here = phone === payer && ["pay", "watch", "steal"].includes(name);
    aim(phone, here ? to.payer : narrow.matches ? [-innerWidth, to.payer[1], to.payer[2]] : positions("open", width, height).payer, here);
    phone.classList.toggle("here", here);
    phone.inert = !(here && name !== "watch");
  }
  mother.inert = !["cover", "open", "draw"].includes(name);
}

/** The layout around these phones is about to change. Returns what puts them back where they are on the page now. */
export function hold(...phones) {
  const spots = phones.map((phone) => phone.getBoundingClientRect());
  return () => {
    const box = stage.getBoundingClientRect();
    still(() => phones.forEach((phone, i) => {
      const { left, top, width, height } = spots[i];
      put(phone, [left + width / 2 - box.left - box.width / 2, top + height / 2 - box.top - box.height / 2, width / PHONE.width]);
    }));
  };
}

/** Where the code stands: from the middle of the stage, and its size. */
export function placeOfCode() {
  const { width, height } = stage.getBoundingClientRect();
  return positions("invite", width, height).code;
}

/** Page coordinates of a point on a phone once it stands in scene `name`; the phone itself may still be moving. */
function spot(name, which, x = 0, y = 0) {
  const box = stage.getBoundingClientRect(), to = positions(name, box.width, box.height), [px, py, s] = to[which];
  return { x: box.left + box.width / 2 + px + x * s, y: box.top + box.height / 2 + py + y * s, s, tall: to.tall ?? PHONE.height };
}

/** Everything the wall needs to know about the room in that scene. */
export function room(name) {
  const hers = name === "cover" ? "paid" : "mother", box = stage.getBoundingClientRect(), { tall } = spot(name, hers), at = name === "cover" ? lower(tall) : SQUARE_AT;
  const lamp = spot(name, hers, LAMP.x, LAMP.y + (PHONE.height - tall) / 2 + at.y - SQUARE_AT.y); // the lamp hangs behind the drawing
  const square = spot(name, hers, 9 + at.x - PHONE.width / 2, 9 + at.y - tall / 2);
  const boxOf = (which) => {
    const { x, y, s } = spot(name, which), wide = (PHONE.width / 2) * s, high = (tall / 2) * s;
    return { left: x - wide, right: x + wide, top: y - high, bottom: y + high };
  };
  const other = boxOf(name === "cover" ? "mother" : "payer"), close = innerWidth < 1100; // here the words end right beside her phone
  return {
    lamp: { x: lamp.x, y: lamp.y, reach: narrow.matches ? Math.hypot(innerHeight, innerWidth) * (stage.classList.contains("follow") ? 0.3 : 0.38) : clamp(box.height * (name === "cover" ? 0.46 : 0.42), 250, 430) },
    at: { x: square.x, y: square.y, scale: square.s },
    hers: boxOf(hers),
    phones: ["cover", "watch"].includes(name) && other.right > 0 ? [other] : [],
    throwing: narrow.matches ? 2.5 : 3.6,
    hush: narrow.matches ? { shadow: 0.9, soft: 70 }
      : name === "cover" ? { light: close ? 0.72 : 0.56, soft: Math.min(300, innerWidth * 0.21) }
      : name === "fool" ? { light: sideways.matches ? 0.88 : close ? 0.82 : 0.74, soft: Math.min(190, innerWidth * 0.135), over: 0.45 }
      : name === "alone" ? { light: close ? 0.64 : 0.5, soft: Math.min(300, innerWidth * 0.21), over: close ? 0.45 : 0.2 }
      : { light: 0.5, soft: Math.min(300, innerWidth * 0.21) },
  };
}

/** Where something on a phone will be in scene `name`, in stage pixels, for whatever flies there. */
export function placeOf(name, thing) {
  const phone = thing.closest(".phone"), box = stage.getBoundingClientRect();
  let left = -PHONE.width / 2, top = -PHONE.height / 2;
  for (let one = thing; one !== phone; one = one.offsetParent) [left, top] = [left + one.offsetLeft, top + one.offsetTop];
  const { x, y, s } = spot(name, phone === mother ? "mother" : "payer", left, top);
  return { x: x - box.left, y: y - box.top, scale: s };
}

/** Both phones as they are at this very moment, in stage pixels: the way the coins take. */
export function route() {
  const box = stage.getBoundingClientRect();
  const read = (phone) => {
    const r = phone.getBoundingClientRect();
    return { left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height, x: r.left - box.left + r.width / 2 };
  };
  const from = read(payer), to = read(mother), sum = payer.querySelector(".sum").getBoundingClientRect();
  return { from: { ...from, y: sum.top + sum.height / 2 - box.top }, to, scale: to.width / PHONE.width, sky: narrow.matches && box.height > 460 ? 24 : 0 };
}
