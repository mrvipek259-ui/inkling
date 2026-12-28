// Runs in the page before anything else and looks at every frame, once that is on the screen. Whatever is there, gone or
// elsewhere all of a sudden, or has another size or colour, is noted in `jumps`. Phones glide and take their lines along;
// everything else should fade. What came late from a busy computer doesn't count.
(() => {
  const PRESS = ":is(#acts, #ways) > *";
  const THINGS = `#practice, #varial, #sound, #pair, #fool, #invite, #flying, .proof, .you, .you b, #stage .phone, #stage .under, .slip > :not(button), #next-title > *, #fresh, .going, ${PRESS}`;
  const LINES = ".mark, .you, .you b, #big > *, #small > *, #small b, .notes p, .slip > *, .slip h2 > *, .slip b, #acts > *, #stage .under";
  const COMES = `#sound, #pair, #fool, #invite, #fresh, ${PRESS.replace("> *", "> :not(:empty)")}, [data-scene=hand] #flying`;
  const byId = (id) => document.getElementById(id);

  /** How much of it can be seen, from 0 to 1. */
  const shown = (one) => {
    if (!one.isConnected || !one.checkVisibility({ visibilityProperty: true })) return 0;
    let all = 1;
    for (let at = one; at; at = at.parentElement) all *= getComputedStyle(at).opacity;
    return all;
  };
  /** How bright a colour is, from 0 to 255. */
  const spot = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true }), lights = new Map();
  const light = (colour) => {
    if (!lights.has(colour)) {
      spot.clearRect(0, 0, 1, 1);
      spot.fillStyle = colour;
      spot.fillRect(0, 0, 1, 1);
      const [red, green, blue] = spot.getImageData(0, 0, 1, 1).data;
      lights.set(colour, (red + green + blue) / 3);
    }
    return lights.get(colour);
  };

  const look = (one) => {
    const { left, right, top, bottom, width, height } = one.getBoundingClientRect(), { color, fontSize } = getComputedStyle(one), home = one.closest(".phone")?.getBoundingClientRect();
    return {
      out: right < 0 || left > innerWidth || bottom < 0 || top > innerHeight,
      thing: one.matches(THINGS), shown: shown(one), text: one.textContent, light: light(color), size: parseFloat(fontSize),
      top: Math.round(top), at: one.offsetTop, left: Math.round(left), beside: one.offsetLeft, width, shape: height / width,
      x: left - (home?.left ?? 0), y: top - (home?.top ?? 0), // on its phone
    };
  };
  /** What of it nobody would call a fade. The quickest one here takes a sixth of a second: half of it may pass in a `gap` of 50 milliseconds. */
  function* jumped(one, was, is, gap) {
    const seen = Math.min(was.shown, is.shown), by = (what) => Math.abs(is[what] - was[what]), same = was.text === is.text, still = !one.matches(".going");
    if (one.matches(LINES) && seen > 0.5 && same) {
      if (by("light") > 90 && !one.matches(":hover, .main")) yield `"${is.text}" turns from ${Math.round(was.light)} to ${Math.round(is.light)}`;
      if (by("width") > 8 && one.matches("#acts > *")) yield `"${is.text}" was ${Math.round(was.width)} wide, and is ${Math.round(is.width)}`;
    }
    // A sentence may turn dark when the lamp lights up behind it. But nothing is written in ink while the lamp goes out.
    const { came } = was, soon = performance.now() - came.at < 2000;
    if (came.dims && soon && is.shown > 0.9 && is.light > came.light + 60 && one.matches(":is(#big, #small) > *")) yield `"${is.text}" came in another colour`;
    if (!was.thing) return;
    const name = one.id || was.text;
    const going = [...document.querySelectorAll(".going")].filter((line) => line.textContent === was.text);
    if (was.shown > 0.5 && is.shown < 0.05 && !going.length && one.id !== "flying") yield `${name} is gone`;
    if (was.shown < 0.05 && is.shown > 0.5 && one.matches(COMES)) yield `${name} is there`;
    if (by("shown") > 0.25 + gap / 125 && one.matches(".proof, body:not([data-scene=cover]) .under") && !going.length) yield `${name} flickers`;
    if (seen > 0.5 && !same && one.matches(".proof, .slip > *")) yield `"${was.text}" turns into "${is.text}"`;
    const back = still && !same && going.find((line) => line.closest("#stage"));
    if (back && shown(back) > was.shown + 0.3) yield `"${was.text}" was going, and is back`;
    if (was.least < 0.1 && is.shown > was.least + 0.05 && same && one.matches("#next-title > :not(.now)")) yield `"${was.text}" was gone, and is back`;
    if (one.matches(".phone") && seen > 0.5 && by("shape") > 0.2) yield `${name} has another shape`;
    // The small print never glides: where it leaps, nothing of it may be seen. From the cover her phone glides by its margin.
    const small = one.id === "practice", free = one.matches(".leaving #stage *, .proof:empty"), far = 2 + gap / 25;
    if (seen > (small ? 0.05 : 0.5) && by("top") > far && (small || by("at") > 2) && !free) yield `${name} leaps from ${was.top} to ${is.top}`;
    if (seen > 0.5 && by("left") > far && by("beside") > 2 && (same || one.matches(".you")) && !free) yield `${name} leaps sideways from ${was.left} to ${is.left}`;
  }
  /** What goes looks the way it did, and stands where it stood. */
  function* changed(is, was) {
    for (const what of ["x", "y", "width", "size"]) if (Math.abs(is[what] - was[what]) > (what === "size" ? 0.5 : 3)) yield `"${is.text}" goes, and its ${what} was ${Math.round(was[what])} and is ${Math.round(is[what])}`;
    if (Math.abs(is.light - was.light) > 60) yield `"${is.text}" goes, and turns from ${Math.round(was.light)} to ${Math.round(is.light)}`;
  }

  /** The two that no element stands for: the soft edge under a phone that runs on below, and the golden frame that asks for a tap. */
  const edges = (stage) => {
    const floor = stage.getBoundingClientRect().bottom + 3, tap = byId("tap");
    const below = (phone) => (({ left, right, bottom }) => right > 0 && left < innerWidth && bottom > floor)(phone.getBoundingClientRect());
    return {
      soft: getComputedStyle(stage).maskImage !== "none",
      over: [...stage.querySelectorAll(".phone")].some((phone) => shown(phone) > 0.2 && below(phone)),
      frame: getComputedStyle(tap, "::after").opacity * shown(tap),
    };
  };
  /** Whether money lies in front of the shelf on her screen: one row of it, or the one behind that. */
  const paid = () => {
    const { width, height } = byId("tray"), context = byId("tray").getContext("2d");
    return [0.867, 0.91].some((at) => context.getImageData(0, Math.round(height * at), width, 1).data.some((value, i) => i % 4 === 3 && value > 250));
  };

  const before = new Map();
  let last = 0, looked = 0, lamp = 0, stood = null, asks = null, burnt = false;
  globalThis.jumps = [];
  function frame() {
    const now = document.timeline.currentTime, time = performance.now(), gap = Math.max(now - last, time - looked), intime = gap <= 50, stage = byId("stage"), found = [], level = Number(byId("mother")?.style.getPropertyValue("--lamp"));
    if (stage) {
      const stands = edges(stage), burns = byId("halo").style.opacity > 0;
      if (intime && stood?.soft && !stands.soft && stands.over) found.push("a phone has a hard edge below");
      if (intime && stood && Math.abs(stands.frame - stood.frame) > 0.6) found.push(`the golden frame is ${stands.frame ? "there" : "gone"}`);
      asks = byId("tap").matches(".ready") ? asks ?? now : null;
      if (asks !== null && now - asks < 150 && stands.frame > 0.1) found.push("the golden frame is there before the words that ask for a tap");
      if (burns && !burnt && !paid()) found.push("the drawing catches light before there is money");
      stood = stands;
      burnt = burns;
    }
    const known = [...before.values()], begun = last > 0;
    for (const one of new Set([...before.keys(), ...document.querySelectorAll(`${THINGS}, ${LINES}`)])) {
      const was = before.get(one), is = look(one);
      if (intime && was && !was.out) found.push(...jumped(one, was, is, gap));
      if (intime && !was && one.matches(".going")) {
        const it = known.find(({ text, shown }) => text === is.text && shown > 0.5);
        if (it) found.push(...changed(is, it));
      } else if (intime && begun && !was && !is.out && is.shown > 0.5 && one.matches(COMES)) found.push(`${one.id || is.text} is there at once`);
      is.came = was?.came ?? { at: now, light: is.light, dims: gap < 40 && level < lamp }; // the lamp is dark 40 milliseconds before the words come
      if (level > lamp) is.came.dims = false; // it was only flickering
      is.least = one.matches(".now") ? 1 : Math.min(was?.least ?? 1, is.shown);
      if (one.isConnected) before.set(one, is);
      else before.delete(one);
    }
    jumps.push(...found.map((what) => `${what}, in the scene "${document.body?.dataset.scene}"`));
    last = now;
    looked = time;
    lamp = level;
  }
  // To ask how something looks makes the browser work that out. So we ask when it has done so by itself: right after it has
  // painted. Any earlier, and we would mend what is broken just by looking. On a busy computer that is sometimes later, and
  // another frame has begun: so the page's own clock says which one we see.
  const painted = new MessageChannel();
  painted.port1.onmessage = frame;
  requestAnimationFrame(function next() {
    painted.port2.postMessage(null);
    requestAnimationFrame(next);
  });
})();
