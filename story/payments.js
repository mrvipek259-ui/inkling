// Paying, and what her phone makes of what arrives. Her phone decides; the page only shows what it decided.
import { dollars } from "../chain-common.js";
import { fizz, glow } from "../sound.js";
import { elif, stranger } from "../stage.js";
import { MIN_AMOUNT, newStamp } from "../stamp.js";
import { LONG, calm, clamp, once, startReading, toRead, wait } from "../time.js";
import { press, showNext, stampOf, turnAddresses, unstamp } from "./addresses.js";
import { ask, noButtons, offer } from "./buttons.js";
import { how } from "./compare.js";
import { coins, lantern, place, warmWall } from "./picture.js";
import { OVER, byId, practice, run } from "./visit.js";
import { DARK, DUST, LIT, OFF, words } from "./words.js";

let network;
/** The Stellar library is large, so it loads once the first picture is up. */
function loadNetwork() {
  network ??= (practice ? import("../chain-sim.js") : import("../chain.js")).catch((error) => {
    network = null;
    throw error;
  });
  network.catch(() => {});
  return network;
}

/** Opens the shared app and her wallet as soon as the first picture is up. The message and the drawing cover the wait. */
export function openAccounts() {
  const mine = run;
  mine.stop?.();
  Object.assign(mine, { account: null, next: null, open: false, shut: false });
  mine.opening = (async () => {
    const chain = await loadNetwork(), app = await chain.openApp();
    const wallet = chain.openWallet(app);
    if (mine !== run) return;
    mine.account = { chain, app, wallet };
    mine.stop = chain.watch(wallet, (payment) => received(mine, payment), (error) => mine === run && (error ? lostNetwork() : foundNetwork()));
    await wallet.open;
    await nextAddress();
    mine.open = true;
  })();
  mine.opening.catch(() => (mine.shut = true));
}

/** A fresh stamp for Elif's next payment. Needs both the drawing and the wallet. */
export async function nextAddress() {
  if (!run.seal || !run.account) return;
  const { chain, wallet } = run.account;
  run.next = chain.stampedAddress(wallet, await newStamp(run.seal));
  showNext();
}

const SLOW = ["The network is slow right now.", "Still sending your $5."];
const WRITTEN = ["The payment is on the ledger.", "Her phone hasn't heard yet."];
const TROUBLE = {
  offline: ["The test network didn't answer.", "Nothing was sent.", ["again", "Try again", "main"], ["practice", "Practice without the network"]],
  busy: ["The test network is busy.", "Nothing was sent.", ["again", "Try again", "main"], ["practice", "Practice without the network"]],
  refused: ["The network refused this payment.", "Nothing left the app.", ["again", "Try again", "main"]],
  empty: ["The app is out of test dollars.", "", ["over", "Start over", "main"]],
};
export const SENDING = practice ? "Practice: sending $5." : "Sending $5.";

let telling; // the next piece of news
function tell(...sentence) {
  startReading();
  words(...sentence);
}

/** What is known about the story's own payment only ever grows, and the sentence follows from that. So the page never takes a word back. */
function news(more) {
  const mine = run.expecting;
  if (!mine) return;
  Object.assign(mine, more);
  clearTimeout(telling);
  telling = setTimeout(() => {
    const { receipt, lost, late } = mine;
    if (mine !== run.expecting) return;
    if (lost && receipt) tell("Her phone lost the network.", "The money is hers. The\u00a0phone will catch up.");
    else if (late) tell(...(receipt ? WRITTEN : SLOW));
  }, toRead());
}

function practise() {
  location.search = "?sim&story";
  return new Promise(() => {}); // the page is on its way out
}

/**
 * Nothing can leave the app before it has its test money, nor before her mother has a wallet: what is sent to an address
 * without one may be lost. Both are quick, or take a minute.
 */
async function testMoney() {
  if (run.shut) openAccounts();
  if (run.open) return;
  const getting = run.account ? "Your mother's wallet is opening." : "Your app is getting its test money.";
  words(getting, run.account ? "Your $5 goes the moment it's there." : "It's free, and only good on the test network.");
  const late = setTimeout(() => {
    words(getting, "The test network is slow today. Still trying.");
    if (!practice) offer(["practice", "Practice without the network"]).then(practise);
  }, 12_000);
  await run.opening.finally(() => clearTimeout(late));
  noButtons();
}

/** One payment, from the tap until her phone has answered. A payment that never left can be tried again. */
export async function pay(who, { again = false } = {}) {
  const phone = who === "elif" ? elif : stranger;
  for (;;) {
    const timers = [];
    const later = (ms, act) => timers.push(setTimeout(act, ms)), stop = () => timers.forEach(clearTimeout);
    noButtons();
    phone.classList.add("sent");
    try {
      await testMoney();
      if (!run.next) await nextAddress();
      const { chain, app } = run.account, to = who === "elif" ? run.next : run.used;
      // The network gets it at once. On screen the stamp lands first; then the coins leave and the eye goes with them.
      const stamp = once(() => who === "elif" && press(to));
      const leave = once(() => {
        stamp();
        coins.launch(5);
        place("watch");
      });
      if (who === "elif") {
        words(SENDING, again ? `A new payment, a\u00a0new\u00a0stamp:\u00a0${stampOf(to)}.` : `Your phone put a one-time stamp in the address: ${stampOf(to)}. Your mother's phone looks for it.`);
        if (again) unstamp();
        later(again ? 700 : 0, stamp);
        later(again ? 1120 : 420, leave);
      } else {
        words(SENDING, "Will it fool her phone?");
        leave();
      }
      const arrived = new Promise((done) => (run.expecting = { from: app.address, done, stop: () => (stop(), leave()) })); // money that is there sooner takes the eye along
      later(LONG, () => news({ late: true }));
      try {
        news({ receipt: await Promise.race([chain.send(app, to, 5), arrived]) });
      } catch (error) {
        if (error.code !== "slow") throw error;
        news({ late: true });
      }
      return await answered(arrived);
    } catch (error) {
      stop();
      run.expecting = null;
      if (error === OVER) throw error;
      if (!error.code) console.error(error);
      const [big, small, ...options] = TROUBLE[error.code] ?? TROUBLE.offline;
      await wait(toRead());
      words(big, small);
      await coins.back();
      again = false; // the phones are in their places by now
      phone.classList.remove("sent");
      showNext();
      place("pay");
      const pick = await ask(...options);
      if (pick === "practice") await practise();
      if (pick === "over") throw OVER;
    }
  }
}

/** Her phone's answer, however late it comes. After twenty silent seconds the page says how things stand and offers a way out. */
async function answered(arrived) {
  await Promise.race([arrived, wait(20_000)]);
  if (run.expecting) {
    news({ late: true });
    await Promise.race([arrived, startOver(run.expecting.receipt)]);
  }
  const payment = await arrived;
  document.body.classList.remove("waiting");
  if (!payment.broken) return payment;
  words("The payment is on the ledger.", "This page couldn't show it.");
  return startOver(payment);
}

async function startOver(receipt) {
  document.body.classList.add("waiting"); // the coins may still be in the air
  await ask(...(receipt?.link ? [["see", "See the payment", "main", { href: receipt.link }], ["over", "Start over"]] : [["over", "Start over", "main"]]));
  document.body.classList.remove("waiting");
  throw OVER;
}

export let watching = "watch"; // the scene her phone stands in while money can arrive
export const watchIn = (scene) => (watching = scene);
let returning; // the moment between a connection that comes back and what we say about it

const LOST = ["Her phone lost the network.", "It will catch up."];
/** The network has gone quiet for her phone. What was paid waits on the ledger, so the phone only has to catch up. */
function lostNetwork() {
  clearTimeout(returning);
  news({ lost: true, late: true });
  if (run.expecting || !run.idle) return;
  const [what, more] = run.idle;
  tell(...(more ? [what, LOST.join(" ")] : LOST)); // a heading with nothing under it says that she's listening
}
/** What was paid meanwhile comes right behind the connection, and then the light says enough. Only without it are words needed. */
function foundNetwork() {
  clearTimeout(returning);
  returning = setTimeout(() => {
    news({ lost: false });
    if (!run.expecting && run.idle) words(...run.idle);
  }, Math.max(700, toRead()));
}

/** Her phone writes down less than 50 cents, and nothing on it changes: otherwise anyone could put her light out for a cent. */
const isDust = ({ amount }) => BigInt(amount) < MIN_AMOUNT;

/** Payments are handled one at a time, in the order the network gives them, whoever sent them. */
function received(mine, payment) {
  mine.line = mine.line.then(async () => {
    if (mine !== run) return;
    const expected = mine.expecting?.from === payment.from && !isDust(payment) ? mine.expecting : null;
    if (expected) {
      mine.expecting = null;
      expected.stop();
      noButtons();
      if (expected.late && !toRead()) words(WRITTEN[0], ""); // her phone has caught up, and the light says the rest
    }
    try {
      await judge(payment, expected);
    } catch (error) {
      // What goes wrong with one payment must not silence the next, nor leave the story waiting.
      console.error(error);
      expected?.done({ link: payment.link, broken: true });
    }
  });
}

/** Her phone decides, and the page shows what it decided. `expected` is the story's own payment, if this is the one. */
async function judge(payment, expected) {
  const mine = run, { chain, wallet } = mine.account;
  const verdict = await mine.phone.receive(payment);
  const paidTo = payment.id === undefined || payment.id === null ? null : chain.stampedAddress(wallet, payment.id);
  const entry = { ...payment, verdict, address: paidTo ?? payment.to };
  const dust = isDust(payment), said = !dust || document.body.dataset.scene === "fool"; // whoever tries a cent there gets an answer
  if (said && !mine.expecting) clearTimeout(returning); // and that says enough about the network, too
  if (dust) {
    mine.payments.push(entry);
    if (said) words(...DUST);
    return;
  }
  if (verdict === "lit") {
    mine.used = paidTo;
    // If it was the stamp Elif's phone had ready, that phone needs a new one.
    if (paidTo === mine.next) await nextAddress();
  }
  // Money from outside while her phone is away, covered or in the wrong hands: it comes back first.
  if (!expected && mine.interrupt) {
    if (how.open) how.close();
    mine.interrupt();
    mine.interrupt = null;
    await wait(calm.matches ? 100 : 1200);
  }
  mine.payments.push(entry); // not before: her phone comes back with the coins it had, and these are about to fall
  const seen = () => {
    expected?.done({ ...payment, verdict });
    if (paidTo !== mine.shown || !["lit", "copy"].includes(verdict)) return;
    mine.twice = mine.worn && verdict === "copy";
    mine.worn = true;
    turnAddresses(byId("next-hint"));
  };
  await answer(mine, payment, verdict, { flown: Boolean(expected), seen });
}

/** What she sees and hears: coins either way, and the light only for Elif's stamp. `seen` is called when the sentence is up. */
async function answer(mine, payment, verdict, { flown, seen }) {
  const count = clamp(Math.round(dollars(payment.amount)), 1, 100), here = document.body.dataset.scene;
  const left = () => mine !== run || document.body.dataset.scene !== here; // the visitor didn't wait for someone else's payment, or has started over
  if (left()) return;
  if (lantern.level > 0) await lantern.out(240);
  if (left()) return;
  if (verdict === "lit") {
    let landing;
    await new Promise((onFirst) => (landing = coins.land(count, { flown, onFirst }))); // first the money, then the light: it needs both
    if (left()) return;
    await lantern.burn({
      throwOnto: warmWall(watching),
      onFuse: (ms) => fizz(ms / 1000),
      onLamp() {
        glow();
        words(...LIT);
        seen();
      },
    });
    await landing;
  } else {
    const landing = coins.land(count, { flown, gap: 0.11 });
    await wait(Math.max(1050, toRead()));
    if (left()) return;
    words(OFF, DARK[verdict]);
    seen();
    await landing;
  }
}
