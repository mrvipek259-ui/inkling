// Waiting, and moving things frame by frame.
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

export const LONG = 9000; // milliseconds without news before a page calls the network slow

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Ends what still fades or changes colour there. What comes next in that place begins in the colour it will have. */
export const settle = (...things) => {
  if (calm.matches) return;
  for (const change of things.flatMap((thing) => thing.getAnimations({ subtree: true }))) if (change instanceof CSSTransition) change.finish();
};

/** News that the next would replace at once is only a flicker. When some comes: startReading(). Before the next: wait(toRead()). */
const READ = 2500; // milliseconds that it stays at least, coming and going included
let told = -READ;
export const startReading = () => (told = performance.now());
export const toRead = () => Math.max(0, told + READ - performance.now());

/** Something that happens once, whoever asks for it first. */
export const once = (act) => {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    act();
  };
};

/** Waits for a picture. If none comes, a dot of that colour takes its place: a canvas refuses to paint a broken one. */
export const arrived = (image, colour = "transparent") =>
  image.decode().catch(() => {
    if (image.naturalWidth) return; // it's here, whatever decode() says
    const dot = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }), context = dot.getContext("2d");
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    image.src = dot.toDataURL();
    return image.decode().catch(() => {});
  });

/** Calls frame(progress, milliseconds) until progress is 1, or until `going` says no: the first time at once, so that nothing is seen where it was before. */
export const play = (ms, frame, going = () => true) =>
  new Promise((done) => {
    const start = performance.now();
    const step = (now) => {
      if (!going()) return done();
      const past = Math.max(0, now - start);
      frame(Math.min(1, past / ms), past);
      if (past < ms) requestAnimationFrame(step);
      else done();
    };
    step(start);
  });

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
export const smooth = (t) => t * t * (3 - 2 * t);
