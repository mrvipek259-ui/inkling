// The wall, the lamp, her drawing and the coins, and the small pictures made from them.
import { Coins } from "../coins.js";
import { SQUARE, paintInk } from "../draw.js";
import { Lantern, Wall, dayPaper } from "../light.js";
import { clink } from "../sound.js";
import { SCREEN, SQUARE_AT, elif, mother, narrow, place as arrange, room, route, stage } from "../stage.js";
import { byId, run, sharp } from "./visit.js";

export const wall = new Wall({ dusk: byId("dusk"), night: byId("night"), lamp: byId("lamp"), embers: byId("embers") });
const lamps = document.querySelectorAll("#lamp, [data-lamp]");
export const lantern = new Lantern({
  sheet: byId("sheet"),
  ink: byId("ink"),
  halo: byId("halo"),
  fuse: byId("fuse"),
  dimPaper: mother.querySelector(".paper"),
  litPaper: "art/paper-lit.webp",
  at: SQUARE_AT,
  wall,
  onLevel(level) {
    for (const element of lamps) element.style.opacity = level;
    mother.style.setProperty("--lamp", level);
    coins.warm(level);
    if (level > 0.5 || level < 0.3) document.body.classList.toggle("is-lit", level > 0.5); // the words don't flicker with the lamp
    describe();
  },
});
/** Her light goes out. On a phone it reaches the words, and the next ones are written for the dark: so it is dark before they come. */
export const darken = (ms) => lantern.out(narrow.matches ? 200 : ms);

/** The way the coins take. On a small phone a third line of words reaches into their sky, and they pass under it. */
function way() {
  const both = route();
  if (narrow.matches) both.sky = Math.max(both.sky, byId("say").getBoundingClientRect().bottom - stage.getBoundingClientRect().top);
  return both;
}
export const coins = new Coins({ air: byId("air"), tray: byId("tray"), route: way, onLand: clink, onCount: describe });

/** Her screen in words, for whoever can't see it. Before there is a drawing it is a sheet of paper. */
export function describe() {
  if (!run?.seal) return;
  const { count } = coins, label = `Her phone: the drawing ${document.body.classList.contains("is-lit") ? "shines" : "is dark"}${count ? `, ${count} coin${count > 1 ? "s" : ""}` : ""}`;
  if (byId("ink").getAttribute("aria-label") !== label) byId("ink").setAttribute("aria-label", label);
}
/** Moves the phones. Nothing on hers can be pressed in most scenes, but as long as it stands there it can be read. */
export function place(name, how) {
  arrange(name, how);
  mother.inert = mother.style.opacity === "0";
}

let painted = ""; // the room the lit wall was last painted for
const half = matchMedia("(min-width: 621px) and (max-width: 1100px) and (min-height: 521px)"); // about half a screen: there the lamp hangs close to the words
/** Gets the lit wall ready for the scene in which money will arrive, or for the cover, where it has. */
export function warmWall(name, lines = lantern.lines) {
  const { at, lamp, throwing, ...rest } = room(name), near = half.matches && name === "watch", close = half.matches && !narrow.matches;
  if (close) lamp.reach = Math.min(lamp.reach, 0.38 * innerWidth); // in a tall window it reaches no further than the wall is wide
  if (close && near) Object.assign(rest.hush, { light: 0.75, over: 0.5 });
  const { soft, over = 0 } = rest.hush, { bottom } = document.querySelector(".words").getBoundingClientRect(), past = close && near ? soft : 0; // there the calm goes on past the edges of the window
  const right = Math.max(...[...document.querySelectorAll(".words, #fool, #cover h1 span")].map((element) => element.getBoundingClientRect().right)) + over * soft; // the addresses reach further
  const words = [{ left: -past, right, top: -past, bottom: narrow.matches ? bottom : innerHeight + past }];
  if (name === "cover") words.push(underLie());
  if (near) words.push(...aroundElif(rest.phones[0]));
  const key = JSON.stringify([lamp, right, innerWidth, innerHeight, run.seal && [...run.seal]]);
  if (key !== painted) wall.warm({ ...rest, lamp, throwing, words, drawing: { lines, ...at } });
  painted = key;
  return wall.throwOnto(at, lamp, throwing);
}

/** Where the line at Elif's phone will stand. On a wide wall all of the corner under it is calm, in one piece with what lies behind the words. */
function aroundElif({ left, right, top, bottom }) {
  const wide = (elif.querySelector(".under").offsetWidth * (right - left)) / 600, x = (left + right) / 2, side = { left: x - wide - 30, right: x + wide + 40 };
  if (!narrow.matches) return [{ left: -innerWidth, right: side.right - 4, top: bottom - 100, bottom: 2 * innerHeight, soft: 76, more: 1.2 }];
  return [{ ...side, top: bottom - 8, bottom: bottom + 100, soft: 70 }, { ...side, top: top - 60, bottom: top + 10, soft: 50 }]; // above it where a button takes its place
}
export const pictures = Promise.all([lantern.loaded(), coins.lying()]); // the two small ones the light needs

/** Where the line under the dark phone stands, for the wall behind it: the lamp is not far. */
function underLie() {
  const { left, right, top, bottom } = byId("caption").getBoundingClientRect();
  return { left: left - 30, right: right + 34, top: top - 24, bottom: bottom + 60, soft: 70, more: 1.24 };
}

/** A drawing on a square of her paper. Someone she never drew gets a sheet with no warmth in it. */
export function paintDrawing(canvas, size, lines = lantern.lines, cold = false) {
  canvas.width = canvas.height = Math.round(size * sharp);
  const context = canvas.getContext("2d"), scale = canvas.width / SQUARE, day = paperByDay();
  context.drawImage(day, 0, day.height * 0.13, day.width, day.width, 0, 0, canvas.width, canvas.width);
  if (cold) {
    context.globalCompositeOperation = "color";
    context.fillStyle = "#a9adc4";
    context.fillRect(0, 0, canvas.width, canvas.width);
    context.globalCompositeOperation = "source-over";
  }
  context.setTransform(scale, 0, 0, scale, 0, 0);
  paintInk(context, lines);
}

/** Her screen as it was, small: the paper, her drawing and five coins. By `day` there is only the drawing yet. */
export function snapshot(canvas, light, { lines = lantern.lines, height = 400, at = { x: -6, y: 14 }, size = 0.98, floor = 366, day = false, sharper = 1 } = {}) {
  const { width } = SCREEN, k = Math.min(3, Math.min(2, sharp) * sharper);
  [canvas.width, canvas.height] = [Math.round(width * k), Math.round(height * k)];
  const context = canvas.getContext("2d");
  context.setTransform(k, 0, 0, k, 0, 0);
  if (day) context.drawImage(paperByDay(), 0, 0, width, SCREEN.height);
  else lantern.paper(context, width, height, light);
  context.setTransform(k * size, 0, 0, k * size, k * at.x, k * at.y);
  paintInk(context, lines);
  context.setTransform(k, 0, 0, k, 0, 0);
  if (!day) coins.still(context, 5, floor, light);
}
/** The sheet by daylight is made from the lit one, once: as soon as there is time, or when a picture needs it. */
export function paperByDay() {
  const day = byId("day"), fine = Math.min(2, sharp);
  if (day.width !== SCREEN.width * fine) {
    [day.width, day.height] = [SCREEN.width * fine, SCREEN.height * fine];
    dayPaper(lantern.litPaper, day);
  }
  return day;
}
