// First a cover that says what this is. Then one sentence at a time, three people: her mother, Elif, and a stranger who tries it three ways.
// What her phone shows is decided by the payment that arrives from the network, never by this script. Every part of the story is a file in story/.
import { others } from "./drawings.js";
import { wakeSound } from "./sound.js";
import { SCREEN, elif, narrow, paid, stage } from "./stage.js";
import { fitCode, showAddresses } from "./story/addresses.js";
import { ask, noButtons } from "./story/buttons.js";
import { back, givePictures, openHow, theTwo } from "./story/compare.js";
import { claim, cover, dressCover, theCover } from "./story/cover.js";
import { theDrawing, theHandover, theMessage, thread, voice } from "./story/mother.js";
import { beElif, handheld, hereOnly, layCode, savePhone, tryToFool } from "./story/outside.js";
import { watching } from "./story/payments.js";
import { coins, darken, lantern, paperByDay, pictures, place, wall, warmWall } from "./story/picture.js";
import { asElif, draft, letter, note, theCopy, theLie } from "./story/senders.js";
import { listed, mug, openList, purse, theTheft, unlist } from "./story/thief.js";
import { OVER, byId, idle, newVisit, practice, run, sharp } from "./story/visit.js";
import { fit, holdWords, hush, scene } from "./story/words.js";
import { wait } from "./time.js";
import { setSound, soundOn } from "./voice.js";

function resize() {
  const covered = document.body.dataset.scene === "cover";
  fit();
  if (byId("say").style.minHeight) holdWords();
  const { bottom } = document.querySelector(".words").getBoundingClientRect(), box = stage.getBoundingClientRect(), fine = Math.min(2, sharp);
  wall.resize(innerWidth, innerHeight, { later: covered, ...(narrow.matches ? { clear: bottom + 44, foot: innerHeight - 90 } : { clear: 76, foot: innerHeight * 1.12, side: box.left }) });
  place(undefined, { still: true });
  coins.resize({ air: { width: box.width, height: box.height, sharp: fine }, tray: { ...SCREEN, sharp: fine * 1.15 } });
  if (listed) openList();
  fitCode();
  if (run?.shown) showAddresses();
  givePictures();
  if (!byId("invite").hidden) layCode();
  if (run?.seal) warmWall(watching);
  if (covered) dressCover();
}

async function story() {
  if (run.begun) {
    run.stop?.();
    newVisit();
  }
  run.begun = true;
  darken(500);
  coins.clear();
  lantern.show([]);
  byId("ink").setAttribute("aria-hidden", true); // until she draws, a message lies over the paper
  byId("ink").setAttribute("aria-label", "A sheet of paper to draw on");
  unlist();
  thread.classList.remove("gone");
  note.classList.add("gone");
  draft.classList.remove("gone");
  elif.classList.remove("sent");
  byId("tap").classList.remove("ready");
  mug.classList.remove("away");
  byId("flying").hidden = letter.hidden = byId("pair").hidden = byId("varial").hidden = byId("fool").hidden = byId("invite").hidden = true;
  voice.classList.remove("playing");
  for (const bar of voice.querySelectorAll(".past")) bar.classList.remove("past");
  noButtons();

  await theMessage();
  await theDrawing();
  await theHandover();
  const first = await asElif();
  await wait(850); // the sentence first, then the next thing to do
  await ask(["next", "Now be a stranger", "main"]);
  await theLie();
  const second = await theCopy();
  run.pair = [first, second].map((payment) => run.payments.find((one) => one.hash === payment.hash));
  await wait(700);
  await ask(["next", "See both payments", "main"]);

  let pick = "pair";
  while (pick !== "over") {
    if (pick === "pair") {
      const light = new Promise((done) => (run.interrupt = () => done("light"))); // money from outside, even while the table is still on its way
      await theTwo();
      const real = !run.account.chain.simulated;
      const yours = handheld.matches && !hereOnly ? ["Let a friend be Elif", "You watch it light up here."] : ["Be Elif on your own phone", "Tap the drawing there. Watch it light up here."];
      // First what is left to see: the theft, and then how it all works.
      const theft = { under: "See how much you can take.", drawing: others().thief }, reasons = { under: "The stamp, the light, her wallet.", drawing: lantern.lines, act: openHow };
      const { tried } = run;
      const choice = ask(
        tried ? ["how", "How it works", "choice", reasons] : ["steal", "Steal her phone", "choice cold", theft],
        // Without the network nothing outside this page can pay her, and there is nothing worth saving.
        ...(real ? [["invite", yours[0], "choice", { under: yours[1], drawing: lantern.lines }]] : []),
        ["again", "Send again as Elif"],
        ...(real ? [["fool", "Pay from any Stellar tool"], ["save", "Save phone.json", "quiet", { act: savePhone, under: "It holds her test phone's key and its secret." }]] : []),
        ...(tried && purse() ? [["steal", "Steal it again"]] : []), // from an empty wallet there is nothing to take
        ["over", "Start over"],
        ...(tried ? [] : [["how", "How it works", "quiet", { act: openHow }]]),
      );
      givePictures();
      pick = await Promise.race([light, choice]);
    } else if (pick === "steal") pick = await theTheft();
    else if (["fool", "invite", "light"].includes(pick)) {
      const brought = pick === "light"; // by money from outside, which her phone is about to show
      pick = await (pick === "invite" || (brought && run.invited) ? beElif({ brought }) : tryToFool({ brought }));
      run.idle = null;
    } else {
      const { hash } = await asElif({ again: true }), latest = run.payments.find((one) => one.hash === hash);
      if (latest.verdict === "lit") Object.assign(run, { pair: [latest, run.pair[1]], renewed: true, closing: false });
      await wait(850);
      pick = await ask(back("main"));
    }
    if (pick === "pair") continue; // its scene clears the whole stage
    run.interrupt = () => (pick = "light"); // money from outside while this scene is leaving: then that is what comes next
    await hush();
    run.interrupt = null;
  }
}

if (practice) {
  byId("practice").textContent = "Practice mode: nothing is sent to the network.";
  document.querySelector(".mark").href = "?sim";
}
byId("sound").onclick = () => {
  setSound(!soundOn());
  wakeSound();
  byId("sound").setAttribute("aria-pressed", soundOn());
  byId("sound").lastElementChild.textContent = soundOn() ? "Sound on" : "Sound off";
};
const known = document.documentElement.classList.contains("known"); // back here in the middle of the story
if (known) {
  scene("open", "mother");
  place("open", { still: true });
  for (const element of [cover, claim, paid]) element.remove();
}
newVisit();
lantern.resize(SCREEN.width, SCREEN.height, Math.min(3, sharp * 1.2));
resize();
let settling;
addEventListener("resize", () => {
  clearTimeout(settling);
  settling = setTimeout(resize, 120);
});
pictures.then(() => idle(() => coins.loaded())); // large, and not needed before the first payment
lantern.loaded().then(() => idle(paperByDay));

if (!known) await theCover();
for (;;) {
  try {
    await story();
  } catch (error) {
    if (error !== OVER) throw error;
  }
}
