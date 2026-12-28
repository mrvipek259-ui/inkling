// The two who pay her: Elif, and a stranger who tries a lie first and then a copy.
import { drawOthers } from "../drawings.js";
import { write } from "../letters.js";
import { ping, wakeSound } from "../sound.js";
import { elif, hold, mother, narrow, placeOf, stranger } from "../stage.js";
import { arrive } from "../taps.js";
import { calm, clamp, mix, play, smooth, wait } from "../time.js";
import { copyAddress } from "./addresses.js";
import { ask, handOver, noButtons, pressed } from "./buttons.js";
import { pay, watchIn } from "./payments.js";
import { coins, darken, place, warmWall } from "./picture.js";
import { byId, run } from "./visit.js";
import { HER, caption, scene, words } from "./words.js";

export async function asElif({ again = false } = {}) {
  const tap = byId("tap"), back = hold(mother);
  scene("pay", "elif");
  watchIn("watch");
  warmWall("watch");
  if (again) {
    back();
    darken(400);
    coins.aside();
    caption(HER);
    place("pay", { who: elif });
    return pay("elif", { again });
  }
  if (!run.eager) {
    words("Now you're Elif.", "Your mother drew this for you. Tap it to send her $5.");
    tap.classList.add("ready");
  }
  await run.tapped;
  const { opacity } = getComputedStyle(tap, "::after");
  tap.classList.remove("ready");
  tap.animate([{ opacity }, { opacity: 0 }], { duration: 250, pseudoElement: "::after" }); // no transition begins where an animation ends
  wakeSound();
  return pay("elif");
}

export const note = byId("note"), draft = byId("draft"), letter = byId("letter");
note.innerHTML = ["elir vano 50 ki sate.", "velo dene ti vako."].map((line) => write(line, 1.02)).join("");
letter.lastElementChild.innerHTML = note.innerHTML;
letter.firstElementChild.textContent = draft.textContent;

/** What a stranger can do for free. No network, no money: only a message, and she can't read. */
export async function theLie() {
  const send = byId("lie");
  scene("stranger", "stranger");
  noButtons();
  stranger.dataset.pane = "lie";
  void stranger.offsetWidth;
  stranger.classList.remove("sent");
  byId("holder").textContent = "A stranger";
  send.disabled = false;
  arrive(send);
  darken(1100);
  coins.aside();
  caption(HER);
  words("Now you're a stranger.", "An hour later, you want her money. Start with a lie: it's free.", { aside: "source" });
  place("pay", { who: stranger });
  drawOthers(); // whoever comes later in the story
  handOver(send);
  await pressed(send);
  send.disabled = true;
  await sendNote();
  await wait(1200);
  words("No new coins. No light.", "A neighbor reads it to her. She checks her drawing and keeps her cash.");
  await wait(850);
  await ask(["next", "Then send her money", "main"]);
}

/** The message goes over to her phone. On the way its letters turn into what letters are to her. */
async function sendNote() {
  const [mine, hers] = letter.children, from = placeOf("pay", draft);
  place("watch");
  draft.classList.add("gone");
  if (!calm.matches) {
    const to = placeOf("watch", note), a = { ...from, width: draft.offsetWidth, height: draft.offsetHeight }, b = { ...to, width: note.offsetWidth, height: note.offsetHeight };
    mine.style.width = `${a.width}px`;
    hers.style.width = `${b.width}px`;
    letter.hidden = false;
    await play(950, (t) => {
      const u = smooth(t), at = (what) => mix(a[what], b[what], u), lift = Math.sin(Math.PI * u) * (narrow.matches ? 30 : 54);
      letter.style.transform = `translate(${at("x")}px, ${at("y") - lift}px) scale(${at("scale")}) rotate(${-4 * Math.sin(Math.PI * u)}deg)`;
      letter.style.width = `${at("width")}px`;
      letter.style.height = `${at("height")}px`;
      mine.style.opacity = 1 - clamp(t * 3 - 1);
      hers.style.opacity = clamp(t * 3 - 1.2);
    });
    letter.hidden = true;
  }
  note.classList.remove("gone");
  ping();
}

/** Then with real money: the same payment as Elif's, down to the last letter of the address. */
export async function theCopy() {
  const copy = byId("copy");
  noButtons();
  note.classList.add("gone");
  copyAddress(run.used);
  copy.disabled = false;
  arrive(copy);
  stranger.dataset.pane = "copy";
  words("Now copy Elif's payment.", "It's public: same app, same address, same $5. If the light comes on, your next lie works.");
  place("pay", { who: stranger });
  handOver(copy);
  await pressed(copy);
  copy.disabled = true;
  return pay("stranger");
}
