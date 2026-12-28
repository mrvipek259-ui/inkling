// Money from outside this page: from any Stellar tool, or from a phone that is Elif's (elif.js).
import { strokesOf } from "../draw.js";
import { writeInvite } from "../invite.js";
import { placeOfCode } from "../stage.js";
import { arrive } from "../taps.js";
import { copy, drawCode, showAddresses, turnAddresses } from "./addresses.js";
import { act, ask, handOver, noButtons, onKeys } from "./buttons.js";
import { back } from "./compare.js";
import { nextAddress, watchIn } from "./payments.js";
import { darken, lantern, place, warmWall } from "./picture.js";
import { byId, run } from "./visit.js";
import { HER, caption, holdWords, reveal, scene, setWords, words } from "./words.js";

const LISTENING = "Send test USDC, 50 cents or more. Her phone is listening.";

/** The addresses her phone answers to, for whoever has a wallet. Whom a payment `brought` here finds them as they were. */
export async function tryToFool({ brought = false } = {}) {
  scene("fool");
  watchIn("fool");
  if (!brought || !run.shown) await handOut();
  run.idle = ["Pay from any Stellar tool.", LISTENING];
  setWords(...run.idle);
  holdWords();
  byId("fool").hidden = false;
  arrive(byId("fool"));
  showAddresses();
  caption(HER);
  place("fool");
  const choice = ask(["again", "Send again as Elif", "main"], back(), ["over", "Start over"]);
  reveal();
  setTimeout(() => byId("fool").hidden || warmWall("fool"), 1070); // it takes a moment to paint: not while the addresses come to light and her phone glides
  return choice;
}

/** One of Elif's addresses for the visitor. It is theirs alone: her phone makes another for its own next payment. */
async function handOut() {
  Object.assign(run, { shown: run.next, worn: false, twice: false });
  await nextAddress();
}
byId("fresh").onclick = async () => {
  await handOut();
  turnAddresses(...document.querySelector(".warm").children);
  if (run.idle) { // unless the visitor has just left
    darken(500); // nobody has paid this one yet
    words(...run.idle);
  }
  if (onKeys) document.querySelector('[data-copy="next"]').focus();
};

export function savePhone() {
  const { chain, wallet } = run.account;
  const seal = Array.from(run.seal, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const saved = { network: "testnet", wallet: wallet.address, seal, ...chain.phoneKey(wallet) };
  const link = Object.assign(document.createElement("a"), { download: "phone.json", href: URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** The link that makes it so. What stands behind its "#" never reaches a server. */
const inviteLink = () => location.origin + location.pathname + writeInvite({ wallet: run.account.wallet.address, seal: run.seal, strokes: strokesOf(lantern.lines) });

export const hereOnly = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname); // no other phone can open this copy of the page
export const handheld = matchMedia("(pointer: coarse) and (max-width: 620px), (pointer: coarse) and (max-height: 520px)"); // the visitor holds a phone already
const INVITE = {
  code: ["Point your phone's camera here.", "You'll be Elif. Tap the drawing there and watch this screen."],
  window: ["This copy runs only on your computer.", "Open the link in another window and you'll be Elif there."],
  friend: ["Send this to a friend: they'll be Elif.", "When they tap the drawing, watch this screen."],
};

export function layCode() {
  const [x, y, size] = placeOfCode(), { style } = byId("invite");
  style.setProperty("--x", `${x}px`);
  style.setProperty("--y", `${y}px`);
  drawCode(byId("invite-code"), inviteLink(), size, 260);
}

/** Her phone waits, and beside it the way to become Elif. A payment that `brought` the visitor here needs no invitation. */
export async function beElif({ brought = false } = {}) {
  const mine = run, link = inviteLink(), way = brought ? null : hereOnly ? "window" : handheld.matches ? "friend" : "code";
  const rest = (kind) => [back(kind), ["over", "Start over"]], copyLink = () => copy(act("copy"), link);
  let leave;
  const left = new Promise((done) => (leave = done));
  /** Money is coming in: the code moves aside, so that nothing stands between the visitor and the light. */
  const makeRoom = async () => {
    mine.idle = ["Her phone is listening."];
    byId("invite").classList.add("gone");
    await words("Here it comes.");
    if (!byId("say").style.minHeight) holdWords();
    ask(...rest("main")).then(leave);
    place("alone");
    reveal();
  };

  scene("invite");
  watchIn("alone");
  mine.invited = true;
  caption(HER);
  if (way) {
    mine.idle = [...INVITE[way], { aside: "whoever" }];
    await words(...mine.idle);
    holdWords();
  }
  if (way === "code") {
    byId("invite").classList.remove("gone");
    byId("invite").hidden = false;
    byId("invite-link").onclick = () => copy(byId("invite-link"), link);
    layCode();
    place("invite");
    mine.interrupt = makeRoom;
    ask(...rest()).then(leave);
    requestAnimationFrame(() => handOver(byId("invite-link")));
  } else if (way === "window") {
    // Both phones should be in view: Elif's comes up over the words, beside her mother's.
    const apart = () => `popup,width=400,height=${Math.min(820, outerHeight - 60)},left=${screenX + 30},top=${screenY + 60}`;
    ask(["open", "Open Elif's window", "main", { href: link, apart }], ["copy", "Copy the link", "quiet", { act: copyLink }], back()).then(leave);
    place("alone");
  } else if (way === "friend") {
    const share = () => navigator.share({ title: "Inkling", text: "You're Elif. Tap the drawing to send your mother $5 of test money.", url: link }).catch(() => {});
    ask(navigator.share ? ["send", "Send the link", "main", { act: share }] : ["copy", "Copy the link", "main", { act: copyLink }], back()).then(leave);
    place("alone");
  } else await makeRoom();
  warmWall("alone");

  const pick = await left;
  mine.interrupt = null;
  return pick;
}
