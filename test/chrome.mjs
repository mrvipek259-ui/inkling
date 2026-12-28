// Somebody in front of a page: it is opened in this computer's own Chrome, over the line that Chrome keeps for debuggers.
// They only see what can be seen, and only press what could be pressed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLACES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
];
export const chrome = [process.env.CHROME ?? [], PLACES].flat().find(existsSync);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** What never comes must not keep the tests waiting for good. */
const within = (seconds, promise, what) =>
  new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error(what)), seconds * 1000);
    promise.then(resolve, reject).finally(() => clearTimeout(late));
  });

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => process.exit(1)); // or there would be no "exit"
process.stdout.on("error", () => process.exit(1)); // whoever started the tests is gone
const starter = process.ppid;
setInterval(() => process.ppid === starter || process.exit(1), 1000).unref(); // or was ended so hard that nobody could say so

/** Starts a program. `heard` is what it says of what we are waiting for. */
export function start(command, args, word, options) {
  const running = spawn(command, args, options);
  process.on("exit", () => running.kill()); // whatever goes wrong with the tests, it doesn't stay behind
  const says = new Promise((resolve, reject) => {
    let text = "";
    const hear = (part) => {
      const found = (text += part).match(word);
      if (found) resolve(found[1]);
    };
    running.stdout.on("data", hear);
    running.stderr.on("data", hear);
    running.on("error", reject);
    running.on("exit", () => reject(new Error(text || `${command} didn't start`)));
  });
  return { running, heard: within(30, says, `${command} started and says nothing`) };
}

/** Everything a visitor needs from Chrome, over its own debugging line. */
export async function browser() {
  const folder = await mkdtemp(join(tmpdir(), "inkling-chrome-"));
  const quiet = ["--headless=new", "--mute-audio", "--no-first-run", "--disable-background-networking", "--disable-component-update"];
  const flags = [...quiet, "--remote-debugging-port=0", `--user-data-dir=${folder}`, "about:blank"];
  const { running, heard } = start(chrome, flags, /listening on (ws:\S+)/), gone = new Promise((done) => running.on("exit", done));
  const close = async () => {
    running.kill();
    await within(10, gone, "Chrome stays").catch(() => running.kill("SIGKILL"));
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  const calling = heard.then((address) => new Promise((open) => Object.assign(new WebSocket(address), { onopen: ({ target }) => open(target) })));
  const line = await within(40, calling, "Chrome doesn't answer").catch(async (error) => {
    await close();
    throw error;
  });
  const waiting = new Map(), listeners = new Map();
  let count = 0;
  line.onmessage = ({ data }) => {
    const { id, result, error, method, params, sessionId } = JSON.parse(data);
    if (method) return listeners.get(sessionId)?.(method, params);
    const asked = waiting.get(id);
    if (!waiting.delete(id)) return; // nobody waits for it any more
    error ? asked.reject(new Error(error.message)) : asked.resolve(result);
  };
  /** A page that got stuck never answers, and must not keep the tests waiting for good. */
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++count;
      waiting.set(id, { resolve, reject });
      setTimeout(() => waiting.delete(id) && reject(new Error(`no answer to ${method}: the page is stuck`)), 30_000).unref();
      line.send(JSON.stringify({ id, method, params, sessionId }));
    });
  return { send, listeners, close };
}

/** Whatever has to be seen, as [what it says, left, right, top, bottom]: the phones, and every line of the words by the middle half of its height, where its letters are. No text counts twice. */
const SEEN = `(() => {
  const all = (places) => [...document.querySelectorAll(places)].filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !one.closest("[inert]"));
  const round = (what, { left, right, top, bottom }, spare) => [what, ...[left, right, top + (bottom - top) * spare, bottom - (bottom - top) * spare].map(Math.round)];
  const read = new Set(), boxesOf = (one) => {
    const texts = document.createTreeWalker(one, NodeFilter.SHOW_TEXT), range = document.createRange(), boxes = [];
    while (texts.nextNode()) {
      if (read.has(texts.currentNode) || !texts.currentNode.parentElement.checkVisibility({ visibilityProperty: true })) continue;
      read.add(texts.currentNode);
      range.selectNode(texts.currentNode);
      boxes.push(...range.getClientRects());
    }
    return boxes;
  };
  const lines = all("#cover span, .you, #big, #small, .aside, .under, .notes p, .acts > *, .pair :is(td, th), .slip :is(h2, code, p, button), .own :is(.bar, .told, .bill, .ways) > *, .truth").flatMap((one) => boxesOf(one).map((box) => round(one.innerText, box, 0.25)));
  const spilt = all(".phone button").filter((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    return boxesOf(one).some((box) => box.left < left - 1 || box.right > right + 1 || box.top < top - 1 || box.bottom > bottom + 1);
  });
  const seen = (one) => { // of a button: its box, or only its letters
    const range = document.createRange();
    range.selectNodeContents(one);
    return (one.matches(".quiet") ? range : one).getBoundingClientRect();
  };
  const [golden] = all("#acts .main").map(seen);
  const close = !golden ? [] : all("button, a").map((one) => [one.innerText, seen(one)]).flatMap(([what, box]) => {
    const gap = Math.round(Math.max(box.left - golden.right, golden.left - box.right, box.top - golden.bottom, golden.top - box.bottom));
    return gap >= 0 && gap < 10 ? [\`\${what} / the golden button, \${gap} pixels\`] : [];
  });
  const phones = all(".phone, .pair canvas, .own .tile").map((one) => round("a phone", one.getBoundingClientRect(), 0));
  const torn = all(".pair tbody td").filter((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    const tops = [...range.getClientRects()].map(({ top }) => top);
    return Math.max(...tops) - Math.min(...tops) > 12;
  });
  const letters = (one) => {
    const range = document.createRange(), size = parseFloat(getComputedStyle(one).fontSize);
    range.selectNodeContents(one);
    const { top, bottom } = range.getClientRects()[0], middle = (top + bottom) / 2;
    return [middle - 0.5 * size, middle + 0.6 * size]; // from the top of a capital to the foot of a g
  };
  const [name, sentence] = [".mark [aria-hidden]", "#big"].map((one) => all(one)[0]), air = name && sentence ? Math.round(letters(sentence)[0] - letters(name)[1]) : null;
  const says = (places) => all(places).map((one) => one.innerText);
  return { air, close, width: innerWidth, height: innerHeight, words: says("#cover span, .you, #big, #small, .aside, .own :is(.bar, .told, .bill, .ways) > *"), aside: says(".under"), lines, phones, torn: torn.map((cell) => cell.innerText), spilt: spilt.map((one) => one.innerText) };
})()`;
/** What isn't in the window, or not all of it, what stands on something else, the words that run into a phone, or into the page's name, an address torn in two, what doesn't fit on its button, and what a finger could hit instead of the golden one. Only what stands under a phone may leave with it. */
function unreadable({ air, close, width, height, words, aside, lines, phones, torn, spilt }) {
  const gone = ([what, left, right]) => aside.includes(what) && (right <= 0 || left >= width);
  const cut = (line) => !gone(line) && (line[1] < 0 || line[2] > width || line[3] < 0 || line[4] > height);
  const meet = ([, aLeft, aRight, aTop, aBottom], [, left, right, top, bottom]) => aRight - 2 > left && right - 2 > aLeft && aBottom > top && bottom > aTop;
  // The sentence and what stands at a phone don't belong together. So these may not even touch.
  const whole = ([what, left, right, top, bottom]) => [what, left, right, top - 0.4 * (bottom - top), bottom + 0.4 * (bottom - top)];
  const clash = (line, other) => (words.includes(line[0]) && aside.includes(other[0]) ? meet(whole(line), whole(other)) : meet(line, other));
  const pairs = lines.flatMap((line, i) => [...lines.slice(i + 1), ...(words.includes(line[0]) ? phones : [])].filter((other) => clash(line, other)).map((other) => `${line[0]} / ${other[0]}`));
  return [...new Set([...lines.filter(cut).map(([what]) => `${what} / the edge`), ...pairs, ...torn.map((what) => `${what} / its second line`), ...spilt.map((what) => `${what} / its button`), ...close, ...(air !== null && air < 10 ? [`the sentence / the name above it, ${air} pixels`] : [])])];
}

/**
 * Somebody in front of the page, with a screen of this size. What stands in `lost` never arrives, and what stands in
 * `late` so many milliseconds later; `instead` has other text for a file; `first` runs before the page does. `calm`: they
 * have asked their computer for less motion.
 */
export async function visitor({ send, listeners }, address, { width, height, phone = false, lost = [], late = {}, instead = {}, first = "", calm = false }) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const tell = (method, params) => send(method, params, sessionId);
  const errors = [], home = new URL(address).origin;
  const fetched = async ({ requestId, request: { url } }) => {
    const { pathname } = new URL(url), text = instead[pathname];
    if (late[pathname]) await pause(late[pathname]);
    if (!url.startsWith(home)) errors.push(`it asked ${url}`);
    if (!url.startsWith(home) || lost.some((part) => url.includes(part))) return tell("Fetch.failRequest", { requestId, errorReason: "Failed" });
    if (!text) return tell("Fetch.continueRequest", { requestId });
    return tell("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/javascript" }], body: Buffer.from(text).toString("base64") });
  };
  listeners.set(sessionId, (method, params) => {
    if (method === "Fetch.requestPaused") fetched(params);
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && params.type === "error") errors.push(params.args.map((arg) => arg.description ?? arg.value).join(" "));
    if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(`${params.entry.text} ${params.entry.url ?? ""}`);
  });
  await Promise.all([tell("Page.enable"), tell("Runtime.enable"), tell("Log.enable"), tell("Emulation.setFocusEmulationEnabled", { enabled: true }), tell("Fetch.enable", { patterns: [{ urlPattern: "http*" }] })]);
  await tell("Page.addScriptToEvaluateOnNewDocument", { source: first });
  const size = (width, height) => tell("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: phone });
  await size(width, height);
  if (calm) await tell("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  if (phone) await tell("Emulation.setTouchEmulationEnabled", { enabled: true });
  await tell("Page.navigate", { url: address });

  const ask = async (question) => {
    const { result, exceptionDetails } = await tell("Runtime.evaluate", { expression: `(${question})`, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  /** Another size for the window. The page takes a moment before it follows: by its own clock, for this computer may be busy. */
  const resize = async (width, height) => {
    await size(width, height);
    await ask("new Promise((done) => setTimeout(() => requestAnimationFrame(() => setTimeout(done)), 250))");
  };
  /** What it says: the sentence and the line under it, or the same two on Elif's own phone. */
  const SAYS = `[...document.querySelectorAll("#big, #small, #told-big, #told-small, #cover .terms")].filter((line) => line.checkVisibility()).map((line) => line.innerText).join(" ").replace(/\\s+/g, " ")`;
  const screen = () => ask(SAYS);
  /** Asks again and again until there is an answer. */
  const until = async (question, what, seconds = 20) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(40)) {
      const answer = await ask(question).catch(() => null); // the page may still be on its way
      if (answer) return answer;
    }
    throw new Error(`${what}. The page says: ${await screen().catch(({ message }) => message)}`);
  };
  /** The middle of a button that can be seen and pressed, with nothing in front of it. */
  const middle = (name) => `(() => {
    for (const button of document.querySelectorAll("button, a")) {
      if (!button.checkVisibility({ visibilityProperty: true }) || button.disabled || button.ariaDisabled === "true" || button.closest("[inert]")) continue;
      if (!(button.ariaLabel ?? button.innerText).replace(/\\s+/g, " ").includes(${JSON.stringify(name)})) continue;
      const box = button.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (button.contains(document.elementFromPoint(x, y))) return [Math.round(x), Math.round(y)];
    }
  })()`;
  const mouse = (type, [x, y]) => tell("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  const finger = (type, at) => tell("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  /** Goes down at the first point, over all the others, and up again: with a finger on a phone, with a mouse elsewhere. */
  const stroke = async (points) => {
    await (phone ? finger("touchStart", points[0]) : mouse("mousePressed", points[0]));
    for (const point of points.slice(1)) await (phone ? finger("touchMove", point) : mouse("mouseMoved", point));
    await (phone ? finger("touchEnd") : mouse("mouseReleased", points.at(-1)));
  };

  return {
    errors, ask, until, resize,
    /** Waits until the button stands still, as a hand would: it is no longer new then, either. Whoever is in a `hurry` presses again and again, for a third of a second by the page's own clock: this computer may be busy. */
    async press(name, { hurry = false } = {}) {
      for (const late = Date.now() + 20_000; ; ) {
        assert.ok(Date.now() < late, `the button "${name}" never stands still`);
        const before = await until(middle(name), `no button "${name}"`);
        await pause(450);
        const at = await ask(middle(name));
        if (String(at) !== String(before)) continue;
        if (!hurry) return stroke([at]);
        return ask(`new Promise((done) => {
          const end = performance.now() + 380;
          (function again() {
            if (performance.now() > end) return done();
            document.elementFromPoint(${at}).click();
            requestAnimationFrame(again);
          })();
        })`);
      }
    },
    /** Presses it with the Enter key, and keeps that down for some seconds. */
    async hold(name, seconds) {
      const enter = (type, more) => tell("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...more });
      await until(middle(name), `no button "${name}"`);
      await ask(`[...document.querySelectorAll("button")].find((one) => one.innerText.includes(${JSON.stringify(name)})).focus()`);
      await enter("keyDown", { text: "\r" });
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(33)) await enter("keyDown", { text: "\r", autoRepeat: true });
      await enter("keyUp");
    },
    /** Lines on her paper: [0, 0] is where it begins, [1, 1] is as far down as it is wide. */
    async draw(...lines) {
      const paper = `document.body.dataset.scene === "draw" && [document.getElementById("ink").getBoundingClientRect()].map(({ x, y, width }) => [x, y, width])[0]`;
      let at = await until(paper, "no paper to draw on"), before;
      while (`${at}` !== before) { // the phone is still coming closer
        before = `${at}`;
        await pause(250);
        at = await ask(paper);
      }
      const [x, y, width] = at;
      for (const line of lines) await stroke(line.map(([dx, dy]) => [x + dx * width, y + dy * width]));
    },
    /** What the page says, once it says this. */
    reads: (words) => until(`${SAYS}.includes(${JSON.stringify(words)})`, `it never says "${words}"`, 30),
    lit: () => ask(`document.body.classList.contains("is-lit")`),
    /** Once everything stands still, every line can be read. A button that comes after the words moves some of them: `next` waits for it. */
    async tidy(next) {
      if (next) await until(middle(next), `no button "${next}"`);
      const moving = `document.getAnimations().some(({ playState, effect }) => playState === "running" && !effect.pseudoElement && Number.isFinite(effect.getComputedTiming().endTime))`;
      let seen = await ask(SEEN), before;
      for (const end = Date.now() + 6000; Date.now() < end && (JSON.stringify(seen) !== before || (await ask(moving))); seen = await ask(SEEN)) {
        before = JSON.stringify(seen);
        await pause(300);
      }
      assert.deepEqual(unreadable(seen), [], "what can't be read");
    },
    again: () => tell("Page.reload"),
    close: () => send("Target.closeTarget", { targetId }),
  };
}
