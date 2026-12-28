// What there is to press, and who listens when.
import { SQUARE, paintInk } from "../draw.js";
import { arrive, freeze, swap } from "../taps.js";
import { byId, sharp } from "./visit.js";

export const pressed = (button) => new Promise((done) => button.addEventListener("click", done, { once: true }));

export let onKeys = false;
addEventListener("keydown", () => (onKeys = true), true);
addEventListener("pointerdown", () => (onKeys = false), true);

/** Someone on a keyboard should land on the next thing to press, not at the top of the page. */
export function handOver(button) {
  const now = document.activeElement;
  if (button && (onKeys || !now || now === document.body || now.closest("[inert]"))) button.focus({ preventScroll: true });
}

export const newTab = (href, textContent, className = "") => Object.assign(document.createElement("a"), { href, target: "_blank", rel: "noopener", textContent, className });

/** Changes what the lines at the phones say, or where they stand. The old one fades in its place while the new one comes in, unless it is hidden there. */
export function relabel(change) {
  const seen = [...document.querySelectorAll("#stage .under:not(.going)")].filter((line) => line.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  const before = seen.map((line) => ({ line, old: line.cloneNode(true), top: line.offsetTop, fade: freeze(line, { left: `${line.offsetLeft}px`, top: `${line.offsetTop}px`, translate: getComputedStyle(line).translate }) }));
  change();
  for (const { line, old, top, fade } of before) {
    if (line.offsetTop === top && line.textContent === old.textContent) continue;
    old.removeAttribute("id");
    fade(old);
    line.after(old);
    line.animate([{ opacity: 0 }, {}], 250); // it has to be over when the coins leave: nothing fades out while it still comes in
  }
}
/** On a phone the buttons need the place of the line under hers, and that moves above it. */
const putIn = (...buttons) => relabel(() => swap(byId("acts"), ...buttons));

/**
 * Buttons under the sentence: [key, label, kind, more]. Resolves with the key of the one that was pressed. One with an
 * `href` is a link and opens beside this page, or `apart` in a window of its own; one with an `act` does that, and the
 * story waits where it is. One with a `drawing` is a sheet with that on it, and a line `under` the label. A plain one
 * can have a small line under it, too. What isn't a button, but a line of text, stands among them as it is.
 */
export function offer(...options) {
  return new Promise((done) => {
    putIn(
      ...options.map((option) => {
        if (option instanceof Element) return option;
        const [key, label, kind = "quiet", { href, apart, act = () => done(key), under, drawing } = {}] = option;
        const one = href ? newTab(href, label, kind) : Object.assign(document.createElement("button"), { type: "button", className: kind, textContent: label, onclick: act });
        one.dataset.key = key;
        if (apart) one.onclick = (event) => open(href, "elif", apart()) && event.preventDefault(); // a browser that refuses opens a tab
        arrive(one);
        if (drawing) {
          const text = document.createElement("span"), sheet = document.createElement("canvas");
          text.append(Object.assign(document.createElement("b"), { textContent: label }), " ", Object.assign(document.createElement("small"), { textContent: under }));
          one.replaceChildren(text, sheet);
          sheet.width = sheet.height = Math.round(116 * sharp);
          const context = sheet.getContext("2d");
          context.scale(sheet.width / SQUARE, sheet.width / SQUARE);
          paintInk(context, drawing);
        } else if (under) one.append(" ", Object.assign(document.createElement("small"), { textContent: under }));
        return one;
      }),
    );
  });
}
/** The same, when pressing one of them is the next thing to do. */
export function ask(...options) {
  const choice = offer(...options);
  requestAnimationFrame(() => handOver(byId("acts").querySelector(":is(a, button:enabled):not([hidden])")));
  return choice;
}
export const noButtons = () => putIn();
export const act = (key) => byId("acts").querySelector(`[data-key="${key}"]`);
