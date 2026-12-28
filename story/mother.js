// Her mother's part: a message she can't read, the drawing, and its way to Elif.
import { SQUARE, strokesOf } from "../draw.js";
import { write } from "../letters.js";
import { wakeSound } from "../sound.js";
import { SCREEN, SQUARE_AT, elif, placeOf, stage } from "../stage.js";
import { createPhone, makeSeal } from "../stamp.js";
import { arrive } from "../taps.js";
import { calm, clamp, mix, play, smooth, wait } from "../time.js";
import { lasts, say } from "../voice.js";
import { ask, handOver, noButtons, onKeys, pressed } from "./buttons.js";
import { openPad } from "./pad.js";
import { nextAddress, openAccounts } from "./payments.js";
import { describe, lantern, paintDrawing, place } from "./picture.js";
import { byId, idle, run } from "./visit.js";
import { HER, caption, scene, words } from "./words.js";

export const thread = byId("thread"), voice = byId("voice");
thread.querySelector(".bank").innerHTML =
  write("kano vael", 1.5, true) + ["tiro kane selum", "vorane gida 5.00", "melu tisa kerano", "veti 4774 sano."].map((line) => write(line, 1.24)).join("");
document.querySelector(".wave").innerHTML = [33, 26, 14, 40, 21, 9, 29, 31, 33, 29, 13, 32, 28, 35, 22, 12].map((h) => `<i style="height:${h}px"></i>`).join("");

// Nothing on her phone can be read, so the voice is the only way on. A tap anywhere else points to it.
thread.onclick = ({ target }) => {
  if (voice.contains(target) || voice.classList.contains("playing")) return;
  voice.classList.remove("nudged");
  void voice.offsetWidth;
  voice.classList.add("nudged");
};

export async function theMessage() {
  scene("open", "mother");
  caption("Elif, your daughter, left a voice message.");
  place("open", { who: elif });
  words("A text says Elif sent money. Is it true?", "You can't read, so it looks like this. Tap Elif's voice message.");
  if (onKeys) wait(calm.matches ? 0 : 800).then(() => handOver(voice)); // back at the start; her phone has to come up first
  arrive(voice);
  idle(() => run.opening || openAccounts());
  await pressed(voice);
  wakeSound();
  voice.classList.remove("nudged");
  voice.classList.add("playing");
  const message = ["Mom, draw something for me.", "When I send money, it will light up."], bars = [...voice.querySelectorAll(".wave i")];
  const heard = (part) => bars.forEach((bar, i) => bar.classList.toggle("past", i < part * bars.length));
  words(message[0]);
  caption("Elif's voice message", true);
  const start = performance.now(), whole = lasts();
  let long = whole; // 3.8 seconds are enough to read it, if the browser won't play it
  const speech = say().then(() => performance.now() - start < 500 && (long = 3800));
  Promise.race([speech, wait(2400)]).then(() => words(...message)); // each line as she says it
  play(whole, (t) => heard((t * whole) / long));
  await Promise.all([speech, wait(3800)]);
  heard(1);
}

export async function theDrawing() {
  scene("draw", "mother");
  caption(""); // first the line, then the phone: with that it changes its size
  place("draw");
  thread.classList.add("gone");
  byId("ink").removeAttribute("aria-hidden");
  const pad = openPad();
  await words("Draw anything for Elif.", "Her face, a flower, a bird. From now on it's her sign.");
  const done = ask(["done", "Give it to Elif", "main"], ["ready", "Use a sample", "quiet", { act: pad.drawReady }], ["undo", "Undo", "quiet", { act: pad.undo }]);
  pad.changed();
  await done;
  pad.close();
  noButtons();
  words(GIVEN);
  const lines = await lantern.settle();
  run.seal = await makeSeal(strokesOf(lines));
  run.phone = createPhone(run.seal);
  describe();
  await nextAddress();
}

const GIVEN = "Elif has your drawing now.";
export async function theHandover() {
  const tap = byId("tap"), sheet = byId("flying"), drawing = elif.querySelector(".tile canvas"), box = stage.getBoundingClientRect(), paper = byId("ink").getBoundingClientRect();
  paintDrawing(drawing, 232);
  paintDrawing(sheet.firstElementChild, 300);
  drawing.style.opacity = 0;
  const k = paper.width / SCREEN.width, size = (k * SQUARE) / 232;
  const from = { x: paper.left - box.left + SQUARE_AT.x * k, y: paper.top - box.top + SQUARE_AT.y * k, scale: size };
  scene("hand", "mother");
  caption(HER);
  place("pay", { who: elif });
  run.tapped = pressed(tap).then(() => (run.eager = true)); // from now on a tap counts, even one that comes before the sheet has landed
  const to = placeOf("pay", drawing);
  sheet.hidden = false;
  let secret; // while the drawing flies nobody reads, so this is said when it lands
  await play(calm.matches ? 400 : 1150, (t) => {
    if (t > 0.8) secret ??= words(GIVEN, "And a secret only your two phones share.");
    const u = smooth(t), lift = calm.matches ? 0 : 70 * Math.sin(Math.PI * u);
    const at = calm.matches ? to : { x: mix(from.x, to.x, u), y: mix(from.y, to.y, u) - lift, scale: mix(from.scale, to.scale, u) };
    sheet.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.scale}) rotate(${calm.matches ? 0 : -5 * Math.sin(Math.PI * u)}deg)`;
    sheet.style.opacity = clamp(t * 6);
  });
  drawing.style.opacity = 1;
  sheet.hidden = true;
  handOver(tap);
  await secret;
  await wait(3450); // it takes a third of a second to come up
}
