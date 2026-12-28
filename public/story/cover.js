// The cover: what this is, before anyone plays a part in it.
import { paintInk } from "../draw.js";
import { elifSample, others } from "../drawings.js";
import { signs } from "../letters.js";
import { hold, lower, mother, narrow, paid } from "../stage.js";
import { calm, wait } from "../time.js";
import { pressed } from "./buttons.js";
import { openHow } from "./compare.js";
import { thread } from "./mother.js";
import { openAccounts } from "./payments.js";
import { lantern, pictures, snapshot, wall, warmWall } from "./picture.js";
import { byId, idle, run, sharp } from "./visit.js";
import { fit, scene } from "./words.js";

export const cover = byId("cover"), claim = byId("claim");
const lampLight = byId("lamp").style;

/** Both of her phones: the one with a lie on it, and the one that shines as soon as it can, because the money is Elif's. */
export function dressCover() {
  const drawing = elifSample(), { offsetHeight: tall } = mother, at = lower(tall);
  lantern.list([{ lines: drawing, ...at, scale: 1 }]);
  const liar = byId("liar"), size = Math.round(110 * sharp), pen = liar.getContext("2d");
  liar.width = liar.height = size;
  pen.setTransform(size / 190, 0, 0, size / 190, (-56 * size) / 190, (-8 * size) / 190); // no more than his head
  paintInk(pen, others().thief);

  // A small screen has too little wall to light up: there only her phone shines.
  const { classList } = document.body, whole = !narrow.matches;
  if (whole) warmWall("cover", drawing);
  Promise.all([pictures, whole && wall.painted]).then(() => {
    if (!cover.isConnected || classList.contains("leaving") || tall !== mother.offsetHeight) return;
    snapshot(byId("shining"), 1, { lines: drawing, height: tall - 18, at, floor: tall - 72, sharper: 1.2 });
    classList.add("shines");
    lampLight.opacity = Number(whole);
  });
}

/** What a stranger's lie says turns into what letters are to her, one after the other. */
function unread() {
  let from = 0;
  for (const line of claim.querySelectorAll(".says span")) {
    const text = line.textContent;
    line.innerHTML = [...text].map((letter, i) => `<i style="--i: ${from + i}">${letter}</i>`).join("") + signs(text, 1, { from });
    from += text.length;
  }
}

export async function theCover() {
  const begun = pressed(byId("begin")), page = document.documentElement, { early } = page.dataset;
  byId("ask").onclick = openHow;
  page.dataset.early = "over"; // from now on the buttons answer at once
  page.classList.remove("lost"); // it was only slow
  if (early) byId(early).click();
  pictures.then(() => idle(() => run.opening || openAccounts())); // reading the cover hides the wait
  await begun;

  // The light goes out, and the phone with the lie on it is hers from now on.
  const { classList } = document.body, lines = [byId("big"), byId("small")], bank = thread.querySelector(".bank");
  wall.finish(wall.dusk);
  for (const line of lines) line.classList.add("turning");
  if (!calm.matches) {
    unread();
    claim.style.setProperty("--s", mother.style.getPropertyValue("--s")); // it stays as large on her phone as it is, and the phone grows
    claim.style.setProperty("--high", `${claim.offsetHeight}px`);
    claim.style.setProperty("--higher", `${bank.offsetHeight}px`);
    void claim.offsetWidth;
    classList.add("leaving");
    mother.classList.add("turning");
    lampLight.opacity = 0;
    await wait(190);
  }
  const back = hold(mother, paid);
  paid.style.setProperty("--tall", `${paid.offsetHeight}px`); // the phone grows for the next scene, but this one is only leaving
  scene("open", "mother");
  lampLight.opacity = 0;
  cover.remove();
  fit();
  back();
  mother.classList.remove("turning");
  wait(calm.matches ? 0 : 1000).then(() => {
    classList.remove("shines", "leaving");
    claim.remove();
    paid.remove();
  });
}
