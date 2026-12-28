// The two payments side by side, and the sheet about how it works.
import { dollars, short } from "../chain-common.js";
import { elifSample } from "../drawings.js";
import { narrow } from "../stage.js";
import { arrive } from "../taps.js";
import { inShort } from "./addresses.js";
import { newTab, noButtons } from "./buttons.js";
import { lantern, paintDrawing, pictures, place, snapshot } from "./picture.js";
import { byId, run } from "./visit.js";
import { clear, reveal, scene, setWords } from "./words.js";

export const how = byId("how");
how.onclick = ({ target }) => (target === how || target.closest("[data-close]")) && how.close(); // beside the sheet, or its button

/** What the ledger holds about a payment, and what her phone made of its stamp. */
const CELLS = {
  from: ({ from }) => [short(from, 4, 4)],
  to: ({ address }) => inShort(address),
  amount: ({ amount }) => [`$${dollars(amount)}`],
  stamp: ({ verdict }) => [{ lit: "first use", copy: "already used" }[verdict]],
};

/** Elif's payment and the stranger's copy. Once she has sent again from here, hers is the new one, with its new stamp. */
export async function theTwo() {
  const [first, second] = run.pair, { renewed, closing } = run, gone = clear();
  lantern.out(230);
  snapshot(byId("shot-lit"), 1);
  snapshot(byId("shot-dark"), 0);
  await gone;
  // From here on everything has the place in which it will stay, and only comes to light.
  noButtons();
  scene("pair");
  byId("fool").hidden = byId("invite").hidden = true;
  byId("pair").hidden = byId("varial").hidden = false;
  place("pair", { still: true });
  arrive(byId("pair"));
  if (closing) setWords("She can't read. Nobody fooled her.", "Every payment from Elif brings a new stamp.");
  else setWords(renewed ? "A new payment brings a new stamp." : "Same payment twice. The stamp works once.", "Both from the money app: it pays for everyone from one account.");
  byId("who-lit").textContent = renewed ? "Elif's new payment" : "Elif";
  byId("who-dark").textContent = renewed ? "The stranger's copy" : "A stranger";
  for (const cell of document.querySelectorAll("[data-cell]")) cell.replaceChildren(...CELLS[cell.dataset.cell](cell.cellIndex ? second : first));
  byId("links").hidden = !first.link;
  [first, null, second].forEach((payment, i) => {
    if (payment?.link) byId("links").cells[i].replaceChildren(newTab(payment.link, "Open in Stellar Lab"));
  });
  reveal();
}

/** On a phone the two pictures get the height that everything else leaves. How much that is depends on the letters it has. */
export function givePictures() {
  const main = document.querySelector("main"), { style } = main;
  if (document.body.dataset.scene !== "pair" || !narrow.matches) return;
  style.minHeight = 0;
  style.setProperty("--rest", `${main.offsetHeight - byId("shot-lit").offsetHeight + 6}px`);
  style.minHeight = "";
}

/** The sheet about how it works opens with three pictures: Elif as the visitor drew her, or as the ready drawing has her. */
export async function openHow() {
  how.showModal();
  how.scrollTop = 0; // it keeps its place otherwise
  await pictures;
  const lines = run.seal ? lantern.lines : elifSample();
  snapshot(byId("step-drawn"), 0, { lines, height: 340, at: { x: -9, y: 20 }, size: 1, day: true });
  snapshot(byId("step-lit"), 1, { lines, height: 340, at: { x: 3, y: 0 }, size: 0.92, floor: 312 });
  paintDrawing(byId("step-app"), 150, lines);
  if (run.next) byId("step-to").replaceChildren("to ", ...inShort(run.next));
}

export const back = (kind) => ["pair", "Back to the comparison", kind];
