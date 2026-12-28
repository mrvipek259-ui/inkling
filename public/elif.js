// Elif's money app, on a phone of its own. The link that her mother's page shows opens it.
// It knows three things, all from that link: her mother's wallet, the secret the two phones share, and the drawing.
import { Coins } from "./coins.js";
import { SQUARE, paintInk, redraw } from "./draw.js";
import { readInvite } from "./invite.js";
import { dayPaper } from "./light.js";
import { newStamp } from "./stamp.js";
import { arrive, swap } from "./taps.js";
import { LONG, arrived, calm, once, startReading, toRead, wait } from "./time.js";

const byId = (id) => document.getElementById(id);
const practice = new URLSearchParams(location.search).has("sim");
const invite = readInvite(location.hash);
const tap = byId("send"), sheet = byId("sheet-own"), ways = byId("ways"), air = byId("out");

/* ---- what stands on the screen ---- */

let turn = 0;
/** The sentence and the line under it, as on her mother's page. */
async function tell(big, small = "") {
  const mine = ++turn, texts = [[byId("told-big"), big], [byId("told-small"), small]];
  for (const [line, text] of texts) line.classList.toggle("turning", line.textContent !== text);
  await wait(calm.matches ? 0 : 170);
  if (mine !== turn) return;
  for (const [line, text] of texts) line.replaceChildren(...text.split(/(…[A-Z2-7]{4})/).map((part, i) => (i % 2 ? element("b", part, { className: "stamped" }) : part))); // a stamp looks like one here too
  requestAnimationFrame(() => texts.forEach(([line]) => line.classList.remove("turning")));
}

const element = (tag, textContent, more = {}) => Object.assign(document.createElement(tag), { textContent, ...more });
const button = (label, onclick, className = "quiet") => element("button", label, { type: "button", className, onclick });
function show(...things) {
  if (ways.contains(document.activeElement)) tap.focus({ preventScroll: true }); // the pressed button goes, whoever is on a keyboard stays
  swap(ways, ...things);
  arrive(ways);
}

let paper = null; // her mother's sheet by daylight, once it is there
const lines = invite?.strokes.map(redraw) ?? [];
function paint() {
  const size = Math.round(sheet.clientWidth * Math.min(3, devicePixelRatio || 1));
  if (!size) return;
  sheet.width = sheet.height = size;
  const context = sheet.getContext("2d");
  if (paper) context.drawImage(paper, 0, paper.height * 0.13, paper.width, paper.width, 0, 0, size, size);
  context.scale(size / SQUARE, size / SQUARE);
  paintInk(context, lines);
}
async function loadPaper() {
  const lit = Object.assign(new Image(), { src: "art/paper-lit.webp" });
  await arrived(lit, "rgb(220, 176, 120)");
  await new Promise((done) => (window.requestIdleCallback ?? setTimeout)(done));
  const day = Object.assign(document.createElement("canvas"), { width: 420, height: 885 });
  dayPaper(lit, day);
  paper = day;
  paint();
}

/** The stamp is the end of the address, and it has the lamp's colour here too. */
function address(whole, lands) {
  byId("bill-to").replaceChildren(`${whole.slice(0, 4)}…`, element("b", whole.slice(-4), { className: lands ? "stamped lands" : "stamped" }));
}

/** The coins come up from under the drawing and leave through the top of this screen. They are gone before they get to the words, wherever these end by now. */
const coins = new Coins({
  air,
  tray: document.createElement("canvas"),
  lamp: false,
  route() {
    const { clientWidth: width, clientHeight: height } = air, scale = 1.25, drawing = sheet.getBoundingClientRect(), x = drawing.left + drawing.width / 2;
    const words = [byId("told"), document.querySelector(".bar")].map((line) => line.getBoundingClientRect()).find(({ right }) => right > drawing.left); // on a wide screen only the bar stands above the drawing
    air.style.setProperty("--sky", `${words.bottom}px`);
    air.style.setProperty("--ground", `${drawing.bottom}px`);
    const from = { left: -60, top: -50, width: width + 120, height: height + 100, x, y: drawing.bottom + 30 };
    return { from, to: { left: x, top: -900, width: 1, height: 1, x }, scale, sky: 0 };
  },
});
function resize() {
  coins.resize({ air: { width: air.clientWidth, height: air.clientHeight, sharp: Math.min(2, devicePixelRatio || 1) }, tray: { width: 1, height: 1, sharp: 1 } });
  paint();
}

/* ---- the payment ---- */

const START = ["You're Elif, working abroad.", "Your mother drew this. Tap it to send her $5."];
const MAYBE = ["Your last $5 may have arrived.", "Look at her screen before you send more."];
const TROUBLE = { busy: "The test network is busy.", refused: "The network refused this payment.", offline: "The test network didn't answer." };

let chain; // chain.js, or its stand-in for practice
let account = null; // { ready: Promise<App>, app }: this phone's own test money, so its payments come from somebody else
let next = null; // where the next payment goes: her mother's wallet, with a stamp that has never been used
let sending = false, paid = false;

/**
 * A payment on its way arrives even if this page is closed meanwhile. The browser keeps a note of when it left, for this
 * wallet and for a day, so that nobody pays twice by mistake. `doubt`: when one left that got no answer. It may still
 * arrive, whatever becomes of the next.
 */
const NOTE = `inkling:${invite?.wallet}`, DAY = 24 * 60 * 60 * 1000;
const remember = (task) => {
  try {
    if (!practice) return task(localStorage);
  } catch {} // some browsers keep nothing. That must not stop a payment
};
const note = (left) => remember((notes) => (left ? notes.setItem(NOTE, left) : notes.removeItem(NOTE)));
let doubt = remember((notes) => (Date.now() - notes.getItem(NOTE) < DAY ? Number(notes.getItem(NOTE)) : 0)) ?? 0;

async function stampNext() {
  next = chain.stampedAddress({ address: invite.wallet }, await newStamp(invite.seal));
}

/** The faucet is quick, or it takes a minute. Meanwhile the drawing can be tapped: the payment goes as soon as there is money. */
function getMoney() {
  const mine = (account = {}), slow = setTimeout(() => show(element("p", "The test network is slow today. Still trying.")), 12_000);
  show(element("p", "Getting your test money…"));
  mine.ready = (async () => {
    chain ??= await (practice ? import("./chain-sim.js") : import("./chain.js"));
    if (!next) {
      await stampNext();
      address(next);
    }
    return (mine.app = await chain.openApp());
  })().finally(() => clearTimeout(slow));
  mine.ready.then(
    () => sending || show(...(paid ? [button("Send again", pay)] : [])),
    (error) => {
      if (account === mine) account = null; // the next try begins from the beginning
      if (!sending) failed(error, "Your test money isn't here yet.", () => (tell(...(doubt ? MAYBE : START)), getMoney()));
    },
  );
}

async function pay() {
  if (sending) return;
  sending = true;
  tap.classList.remove("ready");
  tap.setAttribute("aria-disabled", true);
  const timers = [], later = (ms, act) => timers.push(setTimeout(act, ms));
  let left = 0;
  try {
    if (!account) getMoney();
    if (!account.app) {
      tell("Getting your test money.", practice ? "Only for practice: nothing will be sent." : "Your $5 goes the moment it's here.");
      show();
    }
    const app = await account.ready;
    show();
    const last = `…${next.slice(-4)}`;
    tell(practice ? "Practice: sending $5." : "Sending $5.", paid ? `A new payment, a\u00a0new\u00a0stamp:\u00a0${last}.` : `Your phone put a one-time stamp in the address: ${last}. Hers looks for it.`);
    if (paid) byId("bill-to").lastChild.classList.add("used"); // the last stamp goes with the last words
    // The network gets it at once. On screen the stamp lands first, then the coins leave.
    const lands = paid && !calm.matches ? 700 : 0, stamp = once(() => address(next, true));
    later(lands, stamp);
    later(lands + 420, () => coins.launch(5));
    later(LONG, () => (startReading(), tell("The network is slow right now.", "Still sending your $5.")));
    note(left = Date.now());
    const { link } = await chain.send(app, next, 5).finally(() => timers.forEach(clearTimeout));
    stamp(); // the network may be quicker than the page
    doubt = 0; // she looks at her mother's screen now
    note(doubt);
    paid = true;
    await wait(toRead());
    if (practice) tell("Practice: nothing sent.", "On the network, the drawing would light up on her phone.");
    else tell("Sent. Look at her screen.", "When the drawing lights\u00a0up, she knows it's you.");
    show(...(link ? [element("a", "See the payment", { href: link, target: "_blank", rel: "noopener", className: "quiet" })] : []), button("Send again", pay));
    coins.clear();
    await stampNext();
  } catch (error) {
    if (error.code === "slow" && !practice) doubt = left;
    note(doubt);
    if (next) address(next);
    await wait(toRead());
    await failed(error, "Nothing was sent.", pay);
    if (error.code === "slow") {
      paid = true;
      await stampNext();
    }
  }
  tap.removeAttribute("aria-disabled");
  arrive(tap); // the last payment is over
  sending = false;
}

/** What went wrong, and the way on. "slow" is not a failure: it was sent, and it may still arrive. */
async function failed(error, small, retry) {
  const { code } = error;
  if (!code) console.error(error);
  if (code === "slow") {
    tell("The network is slow right now.", "Your $5 may still arrive. Look at her screen.");
    show(button("Send again", retry));
    coins.clear();
    return;
  }
  await coins.back(); // first the money, then the words about it
  if (code === "empty") {
    tell("You're out of test dollars.", small);
    show(button("Get more", () => ((account = null), retry()), "main"));
    return;
  }
  tell(TROUBLE[code] ?? TROUBLE.offline, small);
  show(button("Try again", retry, "main"));
}

/* ---- begin ---- */

const page = document.documentElement, { early } = page.dataset;
page.dataset.early = "over"; // from now on the drawing answers at once
page.classList.remove("lost"); // it was only slow
document.title = "You're Elif · Inkling";
if (practice) byId("truth").textContent = "Practice mode: nothing is sent to the network.";
if (invite) {
  resize();
  new ResizeObserver(resize).observe(sheet);
  addEventListener("resize", resize);
  tap.onclick = pay;
  loadPaper();
  coins.loaded();
  getMoney();
  byId("own").classList.remove("broken");
  if (doubt) {
    paid = true;
    tap.classList.remove("ready");
  }
  if (early && !doubt) pay();
  else tell(...(doubt ? MAYBE : START));
} else {
  byId("own").classList.add("broken");
  byId("told-big").textContent = "This invite is incomplete.";
  byId("told-small").textContent = "Ask for the link again.";
}
