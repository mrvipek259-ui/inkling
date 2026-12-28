// The sentence, the line under it, and the line next to her phone.
import { hold, mother, narrow } from "../stage.js";
import { arrive } from "../taps.js";
import { calm, settle, wait } from "../time.js";
import { noButtons, relabel } from "./buttons.js";
import { byId } from "./visit.js";

const SENTENCE = /([^.?\s][^.?]*[.?])/, TOGETHER = /(…[A-Z2-7]{4}|You can't read, so it looks like this\.|Tap Elif's voice message\.|A neighbor reads it to her\.|same address, same \$5\.|If the light comes on, your next lie works\.|(?:same|your) \$5|Send test USDC, 50 cents or more\.|Her phone is listening\.|You have neither\.|That's all of it\.|Every dollar (?:went|would go) to her grocer\.)/;
export const span = (textContent) => Object.assign(document.createElement("span"), { textContent });
/** The heading gets a span for each sentence, the text under it one for whatever should not be split between lines. The end of an address is a stamp here too. */
const put = (line, text) => line.replaceChildren(...text.split(line.id === "big" ? SENTENCE : TOGETHER).map((part, i) => (i % 2 ? (part[0] === "…" ? stamped(part) : span(part)) : part)));

const asides = [...document.querySelectorAll("#say .aside")];
let turn = 0;
/** The sentence and the line under it. `aside` names a third, small one: where a trick is known from, or what a link can do. */
export async function words(big, small = "", { aside } = {}) {
  const mine = ++turn;
  for (const [line, text] of [[byId("big"), big], [byId("small"), small]]) line.classList.toggle("turning", line.textContent !== text);
  for (const line of asides) line.classList.add("turning");
  await wait(calm.matches ? 0 : 170);
  if (mine === turn) setWords(big, small, aside);
}
/** Puts them where they belong, all at once. Those that were hidden come in with the next frame. */
export function setWords(big, small, aside) {
  for (const [line, text] of [[byId("big"), big], [byId("small"), small]]) {
    if (line.textContent === text) continue;
    settle(line); // the old words may still be turning with the lamp
    put(line, text);
  }
  for (const line of asides) line.hidden = line.id !== aside;
  if (aside) arrive(byId(aside));
  fit();
  requestAnimationFrame(() => [byId("big"), byId("small"), ...asides].forEach((line) => line.classList.remove("turning")));
}

/** What leaves has faded within 230 milliseconds. A busy computer begins later, and then we wait until nobody can see it any more. */
async function faded() {
  if (calm.matches) return;
  await wait(230);
  const fades = document.getAnimations().filter(({ transitionProperty, effect }) => transitionProperty === "opacity" && effect.getTiming().duration <= 230 && effect.getKeyframes().at(-1).opacity === "0");
  await Promise.allSettled(fades.map(({ finished }) => finished));
}

/** The words and whatever stands around the phones leave together, each in its place. Then the phones may move, and words() brings the next sentence. */
export async function hush() {
  const { classList } = document.body;
  turn++;
  for (const line of byId("say").children) line.classList.add("turning");
  classList.add("hushing");
  await faded();
  const back = hold(mother); // with all that gone the stage has another size, and her phone glides from where it was
  noButtons();
  for (const id of ["pair", "varial", "fool", "invite"]) byId(id).hidden = true;
  back();
  classList.remove("hushing");
}

let cleared = null;
/** The same with the phones, where something else takes their place: nothing may be read through it. */
export function clear() {
  cleared ??= (async () => {
    turn++;
    for (const line of byId("say").children) line.classList.add("turning");
    document.body.classList.add("clearing");
    await faded();
  })();
  return cleared;
}
/** What comes next stands in its place by now, and may be seen. */
export function reveal() {
  cleared = null;
  document.body.classList.remove("clearing");
}

export const LIT = ["That light means Elif.", "A message can lie. This light needs the money and Elif's stamp."];
export const OFF = "The money is hers. The light stays off.";
export const DARK = {
  copy: "That stamp was already used.",
  unknown: "There is no stamp from Elif on it.",
};
export const DUST = ["The money is hers. Nothing else changes.", "Less than 50 cents brings no coin and no light."];
let held = null;
/** The words get the height of the tallest `sentences` that will stand here, so that her phone and the buttons stay in place when they change. scene() lets go. */
export function holdWords(sentences = held) {
  held = sentences;
  const say = byId("say"), twin = say.cloneNode(true), [big, small, ...others] = twin.children;
  say.style.minHeight = "";
  const heightOf = (words) => Math.ceil(words.getBoundingClientRect().height); // half a pixel would show, too
  let tallest = heightOf(say);
  twin.removeAttribute("aria-live");
  twin.style.cssText = `position: absolute; visibility: hidden; width: ${say.offsetWidth}px`;
  for (const line of others) line.hidden = true;
  say.after(twin);
  const dark = [OFF, DARK.copy], usual = document.body.dataset.scene === "fool" ? [LIT, dark, DUST] : narrow.matches ? [LIT, dark] : [LIT];
  for (const [sentence, under] of held ?? usual) {
    put(big, sentence);
    fit(big);
    put(small, under);
    tallest = Math.max(tallest, heightOf(twin));
  }
  twin.remove();
  say.style.minHeight = `${tallest}px`;
}

/** A sentence that almost fits on one line less is set a little smaller, so that it does. */
export function fit(big = byId("big")) {
  const { style } = big;
  style.fontSize = "";
  const { fontSize, lineHeight } = getComputedStyle(big), size = parseFloat(fontSize), lead = parseFloat(lineHeight) / size;
  if (narrow.matches) {
    style.whiteSpace = "nowrap";
    const over = big.scrollWidth / big.clientWidth;
    style.whiteSpace = "";
    const most = document.body.dataset.scene === "steal" ? 2 : 1.2; // there her phone comes up close to the words
    if (over > 1 && over < most) style.fontSize = `${(size / over) * 0.995}px`;
    return;
  }
  const lines = (part) => {
    style.fontSize = `${size * part}px`;
    return Math.round(big.offsetHeight / (size * part * lead));
  };
  const usual = lines(1), tight = ["fool", "invite"].includes(document.body.dataset.scene) || innerHeight < 640; // there more has to stand under the words
  const sizes = usual < 3 ? [] : tight || usual > 3 ? [0.955, 0.88] : [0.955];
  if (!sizes.some((part) => lines(part) < usual)) style.fontSize = "";
}

export const HER = "Her mother, who can't read";
/** The line next to her phone: whose it is, or that it speaks. */
export function caption(text, speaks = false) {
  relabel(() => {
    byId("caption").replaceChildren(...text.split(SENTENCE).map((part, i) => (i % 2 ? span(part) : part)));
    byId("caption").classList.toggle("heard", speaks);
  });
}

const ROLES = { mother: "her mother", elif: "Elif", stranger: "a stranger", thief: "a thief" };
export function scene(name, role) {
  const next = () => (document.body.dataset.scene = name);
  if (document.body.dataset.scene === "cover") next(); // which has a way of its own to leave
  else relabel(next); // in another scene the lines at the phones may stand elsewhere, and look different
  byId("say").style.minHeight = "";
  held = null;
  const old = byId("role");
  if (!role || old.textContent === ROLES[role]) return;
  old.removeAttribute("id");
  old.ariaHidden = "true";
  old.classList.add("going");
  old.after(Object.assign(document.createElement("b"), { id: "role", textContent: ROLES[role] }));
  old.animate({ opacity: [1, 0] }, 200).onfinish = () => old.remove(); // it goes in its place while the new one comes in
}
/** The part of an address that is the stamp always has the stamp's colour. */
export const stamped = (textContent) => Object.assign(document.createElement("b"), { className: "stamped", textContent });
