// Three rules for whatever can be pressed. Both pages keep them.

/** What has only just come on screen doesn't listen yet: the second half of a double click was meant for what stood there before. */
const DEAF = 400, arrivals = new WeakMap();
export const arrive = (...things) => things.forEach((thing) => arrivals.set(thing, performance.now()));
const justCame = (thing) => thing && (performance.now() - arrivals.get(thing) < DEAF || justCame(thing.parentElement));
addEventListener(
  "click",
  (event) => {
    if (!justCame(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);

/** What goes is made to look as it does now, whatever changes around it: in its box, or where it is in the window. */
const LOOKS = ["color", "background", "boxShadow", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "textAlign", "padding"];
export function freeze(one, place, dimmed = 1) {
  const now = getComputedStyle(one), looks = [one, ...one.querySelectorAll("*")].map((part) => {
    const style = getComputedStyle(part);
    return LOOKS.map((what) => [what, style[what]]);
  });
  const { width, height } = now, opacity = now.opacity * dimmed;
  return (it) => {
    [it, ...it.querySelectorAll("*")].forEach((part, i) => looks[i]?.forEach(([what, how]) => (part.style[what] = how)));
    Object.assign(it.style, { width, height, minHeight: 0, maxWidth: "none", margin: 0, right: "auto", bottom: "auto", animation: "none", transition: "none", opacity: 0, pointerEvents: "none", ...place });
    it.classList.add("going");
    it.ariaHidden = "true";
    it.inert = true;
    it.animate({ opacity: [opacity, 0] }, 170).onfinish = () => it.remove();
  };
}

/** The second: what gives way to something else doesn't go all at once. It fades where it stood, and nothing waits for it. What stays isn't touched. */
export function swap(box, ...things) {
  const { opacity } = getComputedStyle(box); // it may be on its way out, with everything in it
  const going = [...box.children].filter((one) => !things.includes(one)).map((one) => {
    const { left, top } = one.getBoundingClientRect();
    return [one, one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && freeze(one, { position: "fixed", zIndex: 2, left: `${left}px`, top: `${top}px`, translate: "none" }, opacity)];
  });
  for (const [one, fade] of going) {
    one.remove();
    if (!fade) continue;
    fade(one);
    box.after(one);
  }
  things.forEach((thing, i) => box.children[i] === thing || box.insertBefore(thing, box.children[i]));
}

/** And a key that is held down presses once. */
addEventListener("keydown", (event) => event.repeat && ["Enter", " "].includes(event.key) && event.target.closest("button, a") && event.preventDefault(), true);
