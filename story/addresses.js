// Addresses, wherever the page shows one. The end of a W… address is a stamp, and it always looks like one.
import { qr } from "../qr.js";
import { elif, narrow } from "../stage.js";
import { calm, settle, wait } from "../time.js";
import { byId, practice, run } from "./visit.js";
import { span, stamped } from "./words.js";

const STAMP_AT = 52; // where it begins in a W… address
export const inShort = (address) => [`${address.slice(0, 4)}…`, stamped(address.slice(-4))];
export const stampOf = (address) => `…${address.slice(-4)}`; // for a sentence

/** Elif's app shows the address she just paid until it is her turn again. */
export const showNext = () => {
  if (run.next && !elif.classList.contains("sent")) byId("to-elif").replaceChildren(...inShort(run.next));
};
/** Elif's phone puts the stamp in: it lands on the end of the address like a seal. */
export function press(address) {
  byId("to-elif").replaceChildren(...inShort(address));
  byId("to-elif").lastChild.classList.add("lands");
}
/** Before a new stamp lands the last one goes, together with the last words. */
export const unstamp = () => byId("to-elif").lastChild.classList.add("used");

/** The stranger looks up what Elif paid to. The ledger shows it to anyone, stamp and all. */
export function copyAddress(address) {
  byId("to-stranger").replaceChildren(...inShort(address));
  byId("code").replaceChildren(...address.match(/.{4}(?=.{4})|.+$/g).map((four, i) => (i * 4 < STAMP_AT ? span(four) : stamped(four)))); // the end stays in one piece: it is what one compares
  fitCode();
}
/** Four groups in a row, or three where the letters run wider. On a phone that is full with them everything moves closer together. */
export function fitCode() {
  const code = byId("code"), box = code.parentElement, pane = box.parentElement, last = byId("copy");
  for (const columns of [4, 3]) {
    code.style.setProperty("--columns", columns);
    if (code.offsetWidth <= box.clientWidth - 14) break;
  }
  pane.classList.remove("full");
  pane.classList.toggle("full", last.offsetTop + last.offsetHeight > pane.clientHeight - 14);
}

/**
 * The address on show is `run.shown`, and Elif's phone is further already: once it has lit the drawing it stays here,
 * worn, because sending to it a second time is what everyone wants to try. Only a wide screen has its code, too.
 */
export function showAddresses() {
  const { shown, worn, twice, account } = run, coded = !practice && !narrow.matches && innerHeight > 520, it = coded ? "code" : "address";
  byId("next").replaceChildren(shown.slice(0, STAMP_AT), stamped(shown.slice(STAMP_AT)));
  byId("plain").textContent = account.wallet.address;
  const titles = ["The next address from Elif's phone: lights up once", `This ${it} is used: it won't light up again`, `Same ${it}, second time. The light stayed off.`];
  [...byId("next-title").children].forEach((line, i) => {
    line.textContent = titles[i];
    line.classList.toggle("now", i === (twice ? 2 : worn ? 1 : 0));
  });
  byId("next-hint").textContent = !coded || twice ? "" : worn ? "Scan it again: the money arrives, the light stays off." : "Scan it with a wallet that takes W…\u00a0addresses, on the test network.";
  byId("fresh").hidden = !worn;
  byId("fresh").textContent = `New ${it}`;
  byId("fool").classList.toggle("coded", coded);
  if (coded) drawCode(byId("next-code"), shown, 212, 200);
}

let turn = 0;
/** The same where it can be seen: the `parts` that will change go first, and come back as what they are then. */
export async function turnAddresses(...parts) {
  const mine = ++turn;
  for (const { classList } of parts) classList.add("turning");
  await wait(calm.matches ? 0 : 170);
  if (mine !== turn) return; // the next turn shows them
  settle(...parts);
  showAddresses();
  void byId("fool").offsetWidth; // the old ones are gone by now, and have to be when their place comes back
  for (const { classList } of document.querySelectorAll(".slip > .turning")) classList.remove("turning");
}

/** A code for a phone's camera: dark squares inside the light border that it can't be read without. It is up to `room` pixels wide, so that every square gets the same number of dots, but not below `least`. */
export function drawCode(svg, text, room, least) {
  if (svg.dataset.text !== text) {
    const { size, path } = qr(text);
    svg.dataset.text = text;
    svg.dataset.squares = size + 8;
    svg.setAttribute("viewBox", `-4 -4 ${size + 8} ${size + 8}`);
    svg.innerHTML = `<path d="${path}"/>`;
  }
  const { squares } = svg.dataset, dots = devicePixelRatio || 1, even = (Math.floor((room * dots) / squares) * squares) / dots;
  svg.style.width = svg.style.height = `${even < least ? room : even}px`;
}

const labels = new WeakMap(); // what a button says when it isn't saying "Copied"
export async function copy(button, text) {
  if (!labels.has(button)) labels.set(button, button.textContent);
  const copied = await navigator.clipboard.writeText(text).then(() => true, () => false);
  button.textContent = copied ? "Copied" : "Not copied";
  setTimeout(() => (button.textContent = labels.get(button)), 1600);
}
for (const button of document.querySelectorAll("[data-copy]")) button.onclick = () => copy(button, byId(button.dataset.copy).textContent);
