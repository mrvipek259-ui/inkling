// A thief has her phone, and the key inside it.
import { dollars } from "../chain-common.js";
import { SQUARE } from "../draw.js";
import { POCKET, others } from "../drawings.js";
import { knock } from "../sound.js";
import { SCREEN, list, mother, narrow, placeOf, stage, stranger } from "../stage.js";
import { arrive } from "../taps.js";
import { calm, clamp, mix, play, smooth, startReading, toRead, wait } from "../time.js";
import { handOver, newTab, offer } from "./buttons.js";
import { SENDING } from "./payments.js";
import { coins, lantern, paintDrawing, place } from "./picture.js";
import { byId, practice, run } from "./visit.js";
import { caption, clear, holdWords, hush, scene, words } from "./words.js";

export const keys = [...stranger.querySelectorAll("[data-try]")], mug = byId("mug");
export let listed = false; // whether her screen shows her list instead of the one drawing
export const unlist = () => (listed = false);

/** What her wallet holds, in whole dollars, by what this page has seen. More than a hundred coins don't fit. */
export const purse = () => clamp(Math.floor(run.payments.reduce((sum, { amount }) => sum + dollars(amount), 0) - run.spent), 0, 100);

/** Her phone the way a thief sees it: what she drew for each of them, and all her money below. */
const SMALL = SCREEN.width / 2 / SQUARE;
export function openList() {
  const { y, front, rows } = list();
  listed = true;
  lantern.list([lantern.lines, others().grocer].map((lines, i) => ({ lines, scale: SMALL, x: (i * SCREEN.width) / 2, y })));
  coins.purse(purse(), { front, rows });
}
const pocket = () => ({ x: SCREEN.width / 2 + POCKET.x * SMALL, y: list().y + POCKET.y * SMALL });
async function closeList() {
  mother.classList.add("turning");
  await wait(calm.matches ? 0 : 200);
  listed = false;
  lantern.show(lantern.lines);
  coins.stack(purse());
  mother.classList.remove("turning");
}

/** The answer in words. In practice nobody asks the network, so it has refused nothing. */
const said = (code) => {
  const no = practice ? "The network would refuse." : "The network refused.";
  return {
    stranger: [no, "You're not on her list."],
    owners: [no, "Someone new needs Elif's key and her mother's lock. You have neither."],
    limit: [no, "That's over $20 this week."],
    empty: [`Her wallet ${practice ? "would be" : "is"} empty.`, "Send her something as Elif first."],
    offline: ["The test network didn't answer.", "Nothing was sent."],
    busy: ["The test network is busy.", "Nothing was sent."],
    refused: [no, "Nothing left her wallet."],
  }[code];
};
const NEVER_LEFT = ["offline", "busy"]; // no answer from the network at all, so this try doesn't count
const JOINING = practice ? "Practice: sending your drawing." : "Sending your drawing.";
const PASSED = practice ? "That one would go through." : "That one went through.";
const ONLY = "With her money, all you can do is pay her grocer. Up to $20 a week.";
const STOLEN = "Now you've stolen her phone.", KEY = "Its key is on your own phone now, so no app can stop you. Take her money.";

/** Every button here asks the network, with the key from her phone. What comes back is the network's answer, not the page's. */
export async function theTheft() {
  const mine = run, { chain, wallet } = mine.account, thief = (mine.thief ??= chain.strangerAddress());
  const calls = {
    take: () => chain.pay(wallet, thief, 5),
    join: () => chain.addPerson(wallet, thief, { alone: true }),
    shop: () => (purse() ? chain.pay(wallet, wallet.grocer, 5) : Promise.reject({ code: "empty" })), // no question to the network
  };
  const proof = Object.assign(document.createElement("p"), { className: "proof" }), tried = new Set();
  let leave, here = true, asking = "", latest = 0, turn = 0, offered = "", came;
  const left = new Promise((done) => (leave = done));

  const giveBack = (kind = "quiet") => ["pair", "Give it back", kind];
  /** The ways out, and beside them what the ledger has to show for the last try. */
  const ways = (...options) => {
    if (offered === (offered = JSON.stringify(options))) return;
    offer(...options, proof).then(leave);
  };
  /** That changes as the words do: it goes, and the next comes in its place. The last one wins. */
  const show = async (...what) => {
    const mineNow = ++turn;
    proof.classList.add("turning");
    await wait(calm.matches ? 0 : 170);
    if (mineNow !== turn) return;
    proof.replaceChildren(...what);
    void proof.offsetWidth; // it stands there now, still unseen: that has to be noticed, or it would be there at once
    proof.classList.remove("turning");
  };
  const setKeys = (what) => {
    asking = what;
    const next = keys.find((key) => !tried.has(key.dataset.try));
    for (const key of keys) {
      key.setAttribute("aria-disabled", Boolean(asking));
      key.classList.toggle("next", !asking && key === next);
      key.classList.toggle("held", asking === key.dataset.try);
    }
  };

  const attempt = async (what) => {
    const mineNow = ++latest, move = what === "join" ? pushDrawing(() => here) : coins.want(what === "shop" ? pocket() : null);
    setKeys(what);
    show();
    if (what !== "shop" || purse()) words(what === "join" ? JOINING : SENDING, "With the key from her phone.");
    const slow = () => {
      startReading();
      words("The network is slow right now.", `Still sending ${what === "join" ? "your drawing" : "the $5"}.`);
    };
    const late = setTimeout(slow, 15_000);
    let answer, passed = false;
    try {
      answer = await calls[what]();
      passed = true;
      if (what !== "join") mine.spent += 5; // the money has moved, even if nobody is looking any more
    } catch (error) {
      answer = error;
      answer.trace?.catch(() => {});
    }
    clearTimeout(late);
    await wait(toRead());
    if (!here) return;
    const { code } = answer;
    if (code === "slow") slow(); // it may still arrive, so nothing goes back yet
    else {
      if (passed) words(PASSED, what !== "shop" ? "" : purse() ? ONLY : `That's all of it. Every dollar ${practice ? "would go" : "went"} to her grocer.`);
      else {
        if (!code) console.error(answer);
        else if (!NEVER_LEFT.includes(code)) knock();
        words(...(said(code) ?? said(answer.trace ? "refused" : "offline")));
      }
      await (what === "join" ? move() : passed ? coins.give() : coins.keep());
      if (!here) return;
      if (passed || (code && !NEVER_LEFT.includes(code))) tried.add(what);
      if (code === "empty" && purse()) {
        mine.spent += purse(); // the network knows better than this page
        openList();
      }
    }
    setKeys("");
    if (code === "empty") ways(["again", "Send again as Elif", "main"], giveBack());
    else ways(giveBack(tried.size === keys.length ? "main" : "quiet"));

    // In practice nothing is written to a ledger, so there is nothing to show.
    if (chain.simulated || mineNow !== latest) return;
    if (passed && answer.link) show(newTab(answer.link, "See the payment", "quiet"));
    if (!answer.trace) return;
    show("Writing the refusal to the ledger…");
    const { link, code: silence } = await answer.trace.catch((error) => error);
    if (mineNow === latest) show(link ? newTab(link, "See it on the ledger, refused", "quiet") : silence === "slow" ? "The ledger hasn't answered yet." : "This refusal didn't reach the ledger.");
  };

  mine.interrupt = () => leave((came = "light")); // also while this scene is already leaving
  scene("steal", "thief");
  if (!narrow.matches) holdWords([[STOLEN, KEY], said("owners"), [PASSED, ONLY]]); // the way out stands right under the words
  stranger.dataset.pane = "key";
  void stranger.offsetWidth; // it comes in with this on its screen
  stranger.classList.remove("sent");
  mug.classList.remove("slipped");
  byId("holder").textContent = "Your phone, with her key in it";
  caption("Her phone. She only pays her grocer.");
  place("steal", { who: stranger });
  openList();
  paintDrawing(mug, 232, others().thief, true);
  setKeys("the door");

  const opened = wallet.ready.then(() => "open", () => "shut");
  if (!(await Promise.race([opened, wait(30)]))) {
    await words(STOLEN, "Her wallet is still opening on the test network.");
    ways(giveBack());
  }
  const door = await Promise.race([opened, left]);
  if (door === "open") {
    await words(STOLEN, KEY);
    ways(giveBack());
    setKeys("");
    arrive(...keys);
    for (const key of keys) key.onclick = () => asking || attempt(key.dataset.try);
    handOver(keys[0]);
  } else if (door === "shut") {
    await words("The test network didn't open her wallet.");
    ways(["over", "Start over", "main"]);
  }

  const pick = await left;
  here = false;
  if (tried.size || calls[asking]) mine.tried = mine.closing = true;
  for (const key of keys) key.onclick = null;
  if (pick !== "pair") stranger.style.opacity = 0; // on a small screen it shows more in every other scene: it goes before that is seen
  await Promise.all([pick === "pair" ? clear() : hush(), closeList()]);
  mine.interrupt = null;
  return came ?? pick;
}

/** His drawing goes over to her list and pushes, for as long as the network thinks and he is `here`. Nothing gives. Returns the way back. */
function pushDrawing(here) {
  if (calm.matches) return async () => {};
  const sheet = byId("flying"), follow = stage.classList.contains("follow"), out = mug.offsetParent !== null;
  const screen = placeOf("steal", byId("ink")), button = placeOf("steal", keys[1]), { y } = list();
  const scale = (SMALL * SQUARE * screen.scale) / 232, size = 232 * scale; // as large as the drawings on her list
  const to = follow ? { x: screen.x + (SCREEN.width * screen.scale - size) / 2, y: screen.y + (y + 134) * screen.scale } : { x: screen.x - 9 * screen.scale - size, y: screen.y + y * screen.scale };
  const from = out ? placeOf("steal", mug) : { x: button.x + (keys[1].offsetWidth * button.scale - size) / 2, y: button.y - size * 0.2, scale: scale * 0.6 };
  let pushing = true, now;
  const show = (next) => {
    now = next;
    sheet.style.transform = `translate(${now.x}px, ${now.y}px) scale(${now.scale}) rotate(${now.turn}deg)`;
    sheet.style.opacity = now.seen;
  };
  paintDrawing(sheet.firstElementChild, 232, others().thief, true);
  show({ ...from, turn: 0, seen: out ? 1 : 0 });
  sheet.hidden = false;
  mug.classList.add("away");
  const pushed = play(
    90_000,
    (_, ms) => {
      const k = smooth(clamp(ms / 520)), push = ms < 520 ? 0 : (0.5 - 0.5 * Math.cos(((ms - 520) / 340) * Math.PI)) * 7 * screen.scale;
      show({ x: mix(from.x, to.x, k) - (follow ? 0 : push), y: mix(from.y, to.y, k) + (follow ? push : 0), scale: mix(from.scale, scale, k), turn: follow ? 0 : push * 0.35, seen: out ? 1 : clamp(ms / 160) });
    },
    () => pushing && here(),
  );
  const land = () => {
    sheet.hidden = true;
    mug.classList.remove("away");
  };
  pushed.then(() => here() || land());
  return async () => {
    pushing = false;
    await pushed;
    const at = now;
    const hopBack = (t) => {
      const k = smooth(t), hop = Math.sin(Math.PI * t) * 26;
      show({ x: mix(at.x, from.x, k), y: mix(at.y, from.y, k) - hop, scale: mix(at.scale, from.scale, k), turn: mix(at.turn, -4, k), seen: out ? 1 : 1 - clamp(t * 2 - 1) });
    };
    await play(460, hopBack, here);
    land();
    mug.classList.add("slipped");
  };
}
