// Plays the page in your own Chrome the way a visitor does: it draws, presses what can be seen, reads what is said and
// looks at the light. Then again with a bad connection, a translator, less motion, and money from outside. All that in about
// two minutes, in many windows at once. A computer can be too busy for one of them: what goes wrong is played once more, alone,
// and then it counts.
// Nothing is sent to the network: the page is in practice mode, or it gets a stand-in for chain.js.
//
//   npm run test:page      set CHROME to the browser's path if it isn't found
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { READY } from "../public/draw.js";
import { writeInvite } from "../public/invite.js";
import { browser, chrome, start, visitor } from "./chrome.mjs";

const { running: server, heard } = start(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], /(http:\S+)/, { env: { ...process.env, PORT: "0" } });
const home = await heard, options = { skip: !chrome && "no Chrome found: set CHROME to its path", concurrency: 2 * availableParallelism() };
const window = chrome && (await browser());
after(async () => {
  server.kill();
  await window?.close();
});

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const circle = Array.from({ length: 25 }, (_, i) => [0.5 + 0.22 * Math.cos(i / 4), 0.62 + 0.27 * Math.sin(i / 4)]);
const mouth = Array.from({ length: 9 }, (_, i) => [0.4 + i * 0.025, 0.72 + 0.03 * Math.sin((i / 8) * Math.PI)]);
const hair = Array.from({ length: 20 }, (_, i) => [-0.02 + i * 0.03, 0.5 + 0.1 * Math.sin(i / 3)]); // it begins on the frame of the phone, as a finger may

/** The first thing anybody sees, once its light is on. */
async function theCover(she) {
  await she.until(`document.body.classList.contains("shines")`, "the light on the cover never comes on");
  await she.tidy();
}
/** How far her phone jumps when the first scene takes the cover's place. From where it stands it should glide. */
const JUMP = `new Promise((done) => {
  const top = () => document.getElementById("mother").getBoundingClientRect().top, before = top();
  new MutationObserver(() => done(Math.abs(top() - before))).observe(document.body, { attributeFilter: ["data-scene"] });
})`;
/** In how many places something is seen within a few seconds: where it was and where it is now, or a lot more if it glides. */
const places = (id, seconds) => `new Promise((done) => {
  const seen = new Set(), end = performance.now() + ${seconds * 1000};
  (function look() {
    const { left, top } = document.getElementById("${id}").getBoundingClientRect();
    seen.add([left, top].map(Math.round).join());
    performance.now() < end ? requestAnimationFrame(() => setTimeout(look)) : done(seen.size); // once the frame is on screen
  })();
})`;
/** How much of the window's width the last sun on the wall takes. */
const SUN = `((wall) => {
  const { width, height } = wall, { data } = wall.getContext("2d").getImageData(0, 0, width, height);
  let left = width, right = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 118 || data[i] - data[i + 2] < 28) continue;
    left = Math.min(left, (i / 4) % width);
    right = Math.max(right, (i / 4) % width);
  }
  return (right - left) / width;
})(document.getElementById("dusk"))`;
/** Her screen, as it is told to whoever can't see it. */
async function tells(she, what) {
  const wanted = `Her phone: the drawing ${what}`;
  let told;
  for (const end = Date.now() + 10_000; told !== wanted && Date.now() < end; await pause(100)) told = await she.ask(`document.getElementById("ink").ariaLabel`);
  assert.equal(told, wanted);
}

/** From the cover to the first payment that lights the drawing. */
async function toTheLight(she, { draw = () => she.press("Use a sample"), patient = false, meanwhile = () => {} } = {}) {
  await theCover(she);
  const leaving = she.ask(JUMP);
  await she.press("Try it as her mother");
  const jump = await leaving;
  assert.ok(jump < 1, `her phone jumps ${jump} pixels`);
  await she.reads("Tap Elif's voice message.");
  await she.tidy();
  const sun = await she.ask(SUN);
  assert.ok(sun > 0.2, `the evening sun is no larger than a stamp: ${sun}`);
  await she.press("Your daughter's voice message");
  await draw();
  await she.press("Give it to Elif");
  if (patient) await she.reads("Tap it to send her $5."); // others tap the drawing as soon as they see it
  await she.press("Your mother's drawing for you");
  await meanwhile();
  await she.reads("That light means Elif.");
  await tells(she, "shines, 5 coins");
  await she.tidy("Now be a stranger");
}
/**
 * From there to the two payments side by side: a lie, and a copy of what Elif paid. Returns the address on the stranger's screen.
 * If the copy is `late`, it arrives right after the page has called the network slow.
 */
async function toTheTable(she, { late = false } = {}) {
  if ((await she.ask("document.body.dataset.scene")) !== "stranger") await she.press("Now be a stranger");
  await she.reads("An hour later"); // or why would her light be out?
  await she.press("Send it");
  await she.reads("keeps her cash.");
  assert.equal(await she.lit(), false);
  await tells(she, "is dark, 5 coins");
  await she.tidy("Then send her money");
  await she.press("Then send her money");
  await she.reads("Now copy Elif's payment.");
  await she.tidy();
  const copied = await she.ask(`document.getElementById("code").textContent`);
  if (late) await she.ask(UNDECIDED);
  await she.press("Send the copy");
  if (late) await givesUp(she, undefined, { up: false, next: "The light stays off." });
  await she.reads("The light stays off.");
  assert.equal(await she.lit(), false);
  await tells(she, "is dark, 10 coins");
  await she.tidy("See both payments");
  await she.press("See both payments", { hurry: true });
  const scene = "document.body.dataset.scene";
  await she.until(`${scene} === "pair"`, "the table never comes");
  await pause(400);
  assert.equal(await she.ask(scene), "pair", "one press, however quickly it is repeated");
  return copied;
}

const COMPUTER = { width: 1440, height: 900 }, LAPTOP = { width: 1280, height: 593 }, SMALL = { width: 800, height: 600 };
const TABLET = { width: 820, height: 1180 }, LITTLE = { width: 600, height: 960 }, PHONE = { width: 390, height: 844, phone: true }, SIDEWAYS = { width: 844, height: 390, phone: true }, SMALLEST = { width: 360, height: 640, phone: true };

/** Links to Elif's page, each for another mother: the browser remembers what was sent to whom. The first of the ready drawings is in all of them. */
const [TAPPED, CLOSED, SLOW] = ["CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA", "CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5", "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4"].map((wallet) => writeInvite({ wallet, seal: new Uint8Array(32).fill(7), strokes: READY[0] }));

/** Notes in `jumps` what is there, gone or elsewhere all of a sudden, where it should fade or glide. */
const JUMPS = readFileSync(new URL("jumps.js", import.meta.url), "utf8");

const styled = (rule) => `addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: "${rule}" })));`;
/** A computer so busy that a line at her phone is only half gone when the next one comes, */
const BUSY = styled(".leaving .under { transition-duration: 0.4s !important }");
/** and one on which the words haven't begun to fade when the lamp goes out behind them, the small print still fades when it should have gone, and the lamp on the cover is only coming on when somebody begins. */
const LATE = styled("#say > .turning { opacity: 1 !important } :is(.clearing, .hushing) .notes p { transition-delay: 0.1s !important } [data-scene=cover]:not(.leaving) #paid .under { transition-duration: 99s !important }");

/** How often the page draws within a second. Where nothing moves it should rest. */
const DRAWN = `new Promise((done) => {
  const next = requestAnimationFrame;
  let count = 0;
  globalThis.requestAnimationFrame = (task) => (count++, next(task));
  setTimeout(() => done(count, (globalThis.requestAnimationFrame = next)), 1000);
})`;

/** Whether the coins on Elif's page are seen only where no words stand. */
const CLEAR = `(() => {
  const at = (line) => document.getElementById(line).getBoundingClientRect(), edge = (name) => parseFloat(document.getElementById("out").style.getPropertyValue(name));
  return edge("--sky") >= at("told").bottom && edge("--ground") <= at("bill").top;
})()`;

/** How many spots on her lit screen are so dark that a shadow must have fallen on the coins, not under them. */
const DARK = `(() => {
  const tray = document.getElementById("tray"), { data } = tray.getContext("2d").getImageData(0, 0, tray.width, tray.height);
  let spots = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250 && 0.21 * data[i] + 0.72 * data[i + 1] + 0.07 * data[i + 2] < 45) spots++;
  return spots;
})()`;

/** Every sentence from now on, in `said`. */
const SAID = `((big) => {
  globalThis.said = [];
  new MutationObserver(() => said.at(-1) !== big.textContent && said.push(big.textContent)).observe(big, { childList: true, characterData: true, subtree: true });
})(document.getElementById("big"))`;

/** How much of the window's height the comparison leaves empty. */
const LEFT = `((main) => {
  main.style.minHeight = 0;
  const { offsetHeight } = main;
  main.style.minHeight = "";
  return innerHeight - offsetHeight;
})(document.querySelector("main"))`;

/** How far her phone gets over the addresses beside it, in the two seconds in which both come. */
const CROSSED = `new Promise((done) => {
  const end = performance.now() + 2000, her = document.getElementById("mother"), addresses = document.getElementById("fool");
  let most = -1000;
  (function look() {
    if (addresses.checkVisibility() && getComputedStyle(her).opacity > 0.05) most = Math.max(most, her.getBoundingClientRect().right - addresses.getBoundingClientRect().left);
    performance.now() < end ? requestAnimationFrame(look) : done(Math.round(most));
  })();
})`;

/** Whether the sentence and the address name the same stamp. Otherwise the one in the address is on its way out. */
const ONE_STAMP = (sentence, address) => `((stamp) => document.getElementById("${sentence}").textContent.includes(stamp.textContent) || getComputedStyle(stamp).opacity < 1)(document.querySelector("#${address} b"))`;

/** Whether an address shows the stamp that the last payment went to. */
const STAMPED = (address) => `((stamp) => addresses.at(-1).endsWith(stamp.textContent) && getComputedStyle(stamp).opacity === "1")(document.querySelector("#${address} b"))`;

/** What the browser remembers about a payment to the mother of this link. All these visits share one memory. */
const NOTE = `Object.keys(localStorage).find((key) => location.hash.includes(key.split(":")[1]))`;

/**
 * The practice network again, only that the page takes it for the real one. outside() pays her the way any wallet could.
 * If the page is told to be `quick`, what Elif sends is there at once; `silence` is what becomes of a refusal on its way;
 * it comes `after` some time; a `dry` faucet gives nothing, once; once nobody answers, if the network is `down`, or whatever else that says, whenever
 * it says so; and once a wallet stays `shut`, or as long as that says.
 */
const NETWORK = `
  import * as practice from "./chain-sim.js";
  import { ChainError, units } from "./chain-common.js";
  export * from "./chain-sim.js";
  export const simulated = false;
  const stamps = new Map(), nobody = new Set(); // address → its stamp; the addresses without a wallet
  export const openApp = async () => {
    const { dry } = globalThis;
    globalThis.dry = false;
    if (dry) throw new ChainError("busy");
    return practice.openApp();
  };
  export const openWallet = () => {
    const wallet = practice.openWallet(), { shut } = globalThis;
    globalThis.shut = false;
    globalThis.hers = wallet.address;
    return shut ? { ...wallet, open: shut === true ? Promise.reject(new ChainError("busy")) : shut } : wallet;
  };
  export const stampedAddress = (wallet, stamp) => {
    const address = practice.stampedAddress(wallet, stamp);
    if (wallet.open) nobody.add(address);
    wallet.open?.then(() => nobody.delete(address), () => {});
    if (!stamps.has(address)) globalThis.latest = address; // the page also asks for the ones it has seen
    stamps.set(address, stamp);
    return address;
  };
  export const watch = (wallet, onPayment, onTrouble) => {
    let count = 0;
    globalThis.outside = (address, dollars, from = "somebody") =>
      onPayment({ hash: "outside " + ++count, link: null, from, to: wallet.address, id: stamps.get(address), amount: units(dollars), ledger: count });
    globalThis.trouble = onTrouble;
    return practice.watch(wallet, (payment) => onPayment({ ...payment, link: "https://ledger.example/" + payment.hash }), onTrouble);
  };
  const answered = async () => {
    const { down } = globalThis;
    globalThis.down = false;
    const wrong = await down;
    if (wrong) throw new ChainError(wrong === true ? "offline" : wrong);
  };
  export const addPerson = async (...call) => (await answered(), practice.addPerson(...call));
  export const send = async (app, to, dollars) => {
    (globalThis.addresses ??= []).push(to);
    await answered();
    if (nobody.has(to)) throw new Error("there is no wallet at that address");
    if (globalThis.quick) {
      globalThis.outside?.(to, dollars, app.address); // on Elif's own phone nobody hears it
      return { hash: "quick", link: null };
    }
    const receipt = await practice.send(app, to, dollars);
    (globalThis.sent ??= []).push(receipt.hash);
    return receipt;
  };
  export const pay = async (wallet, to, dollars) => {
    if (to === wallet.grocer) return practice.pay(wallet, to, dollars);
    const trace = new Promise((_, fail) => setTimeout(() => fail(new ChainError(globalThis.silence ?? "busy")), globalThis.after ?? 0));
    throw Object.assign(new ChainError("stranger"), { trace });
  };
`;
/** What a browser does to a page that it translates: every text moves into elements of its own, also later, with longer words and letters of another language. */
const TRANSLATOR = `addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("translated-ltr");
  const wrap = (text) => {
    if (!text.data.trim() || text.parentElement?.closest("font, script, style, svg")) return;
    const [outer, inner] = [document.createElement("font"), document.createElement("font")];
    text.replaceWith(outer);
    outer.append(inner);
    inner.append(text);
    text.data = text.data.replace("mistake", "yanlış").replace("This light means", "Dieses Licht bedeutet,").replace("her daughter paid.", "dass ihre Tochter das Geld geschickt hat.");
  };
  const all = (root) => {
    const texts = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(wrap);
  };
  all(document.body);
  new MutationObserver((changes) => changes.forEach(({ addedNodes }) => addedNodes.forEach((node) => (node.nodeType === 3 ? wrap(node) : all(node))))).observe(document.body, { childList: true, subtree: true });
});`;

/** What was sent last is on its way, the network gets slow, and right after the page has said so it gives up. */
const UNDECIDED = `void (globalThis.down = new Promise((done) => (globalThis.giveUp = done)))`;
/** Or it says after all that all is well: then what comes next has to wait for the reader, too. */
async function givesUp(she, still = "Still sending your $5.", { up = true, next = "Nothing was sent." } = {}) {
  await she.reads(still);
  const since = Date.now();
  await she.ask(`void (globalThis.quick = ${!up}, giveUp(${up}))`);
  await she.reads(next);
  await she.ask(`void (globalThis.quick = false)`);
  assert.ok(Date.now() - since > 1500, "news that is gone before anybody can read it");
}

/** A thief tries everything until her wallet is empty, and then Elif sends again. Whatever the ledger answers stands beside the way out. */
async function takeItAll(she) {
  const tries = [["Send $5 to myself", "You're not on her list."], ["Add me to her list", "You have neither."], ["Pay her grocer $5", "That one went through."]];
  await she.press("Steal her phone");
  await she.ask(`void (globalThis.after = 400)`); // as a ledger would
  for (const [what, says] of [...tries, tries[0], ["Pay her grocer $5", "That's all of it."]]) {
    await she.press(what);
    await she.reads(says);
    await she.tidy("Give it back");
  }
  await she.press("Pay her grocer $5");
  await she.reads("Her wallet is empty.");
  await she.press("Send again as Elif");
  await she.reads("That light means Elif.");
}

/** Somebody pays the address on the screen, and pays it again. What stands under the visitor's finger stays there. */
async function payTwice(she) {
  const given = await she.until(`document.getElementById("next").innerText`, "no address");
  const places = `["next", "plain", "acts"].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().top))`, before = await she.ask(places);
  for (const [times, says] of [["once", "That light means Elif."], ["twice", "The light stays off."]]) {
    await she.ask(`outside(${JSON.stringify(given)}, 5)`);
    await she.reads(says);
    await she.tidy("New "); // address, or code
    assert.deepEqual(await she.ask(places), before, `paid ${times}, and something else stands under the finger`);
  }
}

test("the page, played to its end", options, async (t) => {
  const parts = [], again = [];
  const part = (name, play) => parts.push(t.test(name, (own) => play().catch((error) => {
    again.push([name, play]);
    own.diagnostic(`Went wrong next to all the others, and is played again below: ${error.message}`);
  })));

  for (const [name, size, ...lines] of [["on a computer", COMPUTER, circle, mouth], ["on a phone", PHONE, hair], ["on a phone lying on its side", SIDEWAYS, mouth], ["in a small window, with the ready drawing", SMALL]]) {
    part(name, async () => {
      const she = await visitor(window, `${home}/?sim`, { ...size, first: (size === PHONE ? LATE : "") + JUMPS });
      await toTheLight(she, { patient: true, ...(lines.length && { draw: () => she.draw(...lines) }) });
      const copied = await toTheTable(she);
      const [from, to, amount, stamp] = await she.until(
        `((all) => all.every(([one, two]) => one && two) && all)(["from", "to", "amount", "stamp"].map((what) => [...document.querySelectorAll(\`[data-cell="\${what}"]\`)].map((cell) => cell.innerText)))`,
        "the two payments never come",
      );
      await she.tidy();
      for (const [elifs, strangers] of [from, to, amount]) assert.equal(elifs, strangers);
      assert.equal(to[0].replace(/\s/g, ""), `${copied.slice(0, 4)}…${copied.slice(-4)}`, "what stood on the stranger's screen");
      assert.deepEqual([amount[0], ...stamp], ["$5", "first use", "already used"]);

      await she.press("Steal her phone");
      await she.press("Send $5 to myself");
      await she.reads("You're not on her list.");
      await she.tidy();
      await she.press("Add me to her list");
      await she.reads("You have neither.");
      await she.tidy();
      await she.press("Pay her grocer $5");
      await she.reads("all you can do is pay her grocer.");
      await tells(she, "is dark, 5 coins");
      await she.tidy();
      await she.press("Pay her grocer $5");
      await she.reads("Every dollar would go to her grocer.");
      await tells(she, "is dark");
      await she.press("Pay her grocer $5");
      await she.reads("Her wallet would be empty.");
      await she.tidy();
      await she.press("Give it back");
      await she.reads("Nobody fooled her.");
      assert.match(await she.until(`document.querySelector("#acts .choice")?.innerText`, "there is nothing big to press"), /^How it works/, "all has been seen: now how it works");

      await she.press("Send again as Elif");
      await she.reads("That light means Elif.");
      assert.equal(await she.lit(), true);
      await tells(she, "shines, 5 coins"); // Elif's ten and the stranger's five, without the grocer's ten
      await she.press("Back to the comparison");
      await she.reads("A new payment brings a new stamp.");
      await she.tidy();
      if (size === PHONE) {
        await she.press("Steal it again");
        await she.press("Pay her grocer $5");
        await she.reads("Every dollar would go to her grocer.");
        await she.press("Pay her grocer $5");
        await she.reads("Her wallet would be empty.");
        await she.press("Send again as Elif"); // the thief's phone is still there
        await she.reads("That light means Elif.");
      }
      assert.deepEqual(await she.ask("jumps"), []);
      assert.deepEqual(she.errors, []);
    });
  }

  part("on the smallest phone, for somebody who asked for less motion", async () => {
    const she = await visitor(window, `${home}/?sim`, { ...SMALLEST, calm: true });
    assert.ok(await she.ask(`matchMedia("(prefers-reduced-motion: reduce)").matches`));
    let sheet;
    await toTheLight(she, {
      draw: async () => {
        await she.press("Use a sample");
        sheet = she.ask(places("flying", 4)); // on its way to Elif's phone
      },
    });
    const phone = she.ask(places("mother", 1.5));
    await she.press("Now be a stranger");
    for (const [what, count] of [["the drawing", await sheet], ["her phone", await phone]]) assert.ok(count <= 2, `${what} is seen in ${count} places`);
    await toTheTable(she);
    await she.tidy();
    assert.equal(await she.ask(DRAWN), 0, "it goes on drawing, although nothing moves");
    assert.deepEqual(she.errors, []);
  });

  part("by somebody who reads how it works first, and then stays on the cover", async () => {
    const she = await visitor(window, `${home}/?sim`, COMPUTER);
    await theCover(she);
    await she.press("How it works");
    await she.press("Close");
    await pause(8500);
    await she.reads("One-minute demo in practice mode.");
  });

  part("on a line so slow that the page complains before it answers", async () => {
    const she = await visitor(window, `${home}/?sim`, { ...PHONE, late: { "/app.js": 18_000 } }); // it complains after eight, and this computer may be busy
    await she.press("How it works");
    await she.reads("Part of this page didn't arrive.");
    await she.press("Close"); // so it is open: the rest has come after all
    await she.reads("One-minute demo in practice mode.");
    await she.press("Try it as her mother");
    await she.reads("Tap Elif's voice message.");
  });

  part("with a key that is held down for too long", async () => {
    const she = await visitor(window, `${home}/?sim`, COMPUTER);
    await theCover(she);
    await she.hold("Try it as her mother", 2.5);
    await she.reads("Tap Elif's voice message.");
  });

  part("its cover, in windows of other sizes", async () => {
    const sizes = [[1920, 1080], [1024, 768], [960, 950], [700, 600], [768, 1024], [360, 640], [344, 882], [844, 390]];
    await Promise.all(sizes.map(async ([width, height]) => theCover(await visitor(window, `${home}/?sim`, { width, height }))));
  });

  part("its cover, where a computer has none of the page's fonts, only a wide one", async () => {
    const first = `new MutationObserver((_, me) => {
      const { style } = document.documentElement ?? {};
      if (!style) return;
      me.disconnect();
      for (const font of ["--display", "--text"]) style.setProperty(font, 'Verdana, "DejaVu Sans", sans-serif');
    }).observe(document, { childList: true })`;
    await Promise.all([COMPUTER, PHONE].map(async (size) => theCover(await visitor(window, `${home}/?sim`, { ...size, first }))));
  });

  part("with files that never arrive", async () => {
    const lost = ["/stage.js"], she = await visitor(window, `${home}/?sim`, { ...COMPUTER, lost });
    await she.reads("Part of this page didn't arrive.");
    lost[0] = "/art/"; // the script is back; now every picture is missing
    await she.press("Try it as her mother"); // it only loads the page again
    await she.until(`!document.documentElement.classList.contains("lost")`, "it isn't loaded again");
    await toTheLight(she);
  });

  part("without its very first script", async () => {
    const lost = ["/start.js"], she = await visitor(window, `${home}/?sim`, { ...PHONE, lost });
    await she.until(`document.querySelector(".late").checkVisibility({ visibilityProperty: true })`, "it keeps quiet");
    lost.pop();
    await she.again();
    await she.press("Try it as her mother");
    await she.reads("A text says Elif sent money.");
  });

  part("while her phone has no network just when the money comes", async () => {
    const she = await visitor(window, `${home}/?sim&fail=silent`, SMALL);
    const meanwhile = async () => {
      await she.reads("Still sending your $5."); // nobody knows yet whether it got there, so nothing is promised
      await she.reads("The money is hers. The phone will catch up.");
      await she.tidy();
    };
    await toTheLight(she, { meanwhile });
    assert.deepEqual(she.errors, []);
  });

  part("in a browser that translates it", async () => {
    const she = await visitor(window, `${home}/?sim`, { ...PHONE, first: TRANSLATOR });
    await she.until(`document.querySelector("#cover h1").innerText.includes("geschickt")`, "the cover isn't translated");
    await toTheLight(she);
    assert.ok(await she.ask(`document.querySelectorAll("font").length > 100`));
    assert.deepEqual(she.errors, []);
  });

  part("by somebody who draws, shares the invite, saves the phone and pays from outside", async () => {
    const first = `Object.defineProperty(navigator.clipboard, "writeText", { value: async (text) => void (globalThis.copied = text) });
      globalThis.shut = new Promise((open) => (globalThis.unlock = open));`;
    const she = await visitor(window, home, { ...LAPTOP, instead: { "/chain.js": NETWORK }, first });
    const paper = `document.querySelector('[data-key="ready"]:not(:disabled)') && document.getElementById("ink").toDataURL()`;
    const dashes = `document.getElementById("fuse").getContext("2d").getImageData(0, 0, 999, 999).data.some(Boolean)`;
    const draw = async () => {
      await she.until(dashes, "nothing shows what could stand on the paper");
      await she.draw(circle, hair);
      assert.equal(await she.ask(`new Promise((done) => setTimeout(() => done(${dashes}), 1300))`), false, "once she draws, the example is gone for good");
      await she.press("Undo");
      const seen = [await she.until(paper, "the paper is busy")];
      for (const once of [1, 2]) {
        await she.press("Use a sample");
        await she.until(paper, `ready drawing ${once} is never done`);
        await she.draw(hair);
        await she.press("Undo");
        seen.push(await she.ask(paper));
      }
      assert.equal(new Set(seen).size, 3, "her own drawing, and two different ready ones");
      await she.press("Undo");
      assert.equal(await she.ask(paper), seen[0], "one Undo, and her own drawing is back");
      await she.press("Use a sample");
      await she.until(paper, "the third is never done");
      await she.press("Use a sample"); // the first again
      await she.draw(hair); // but now she doesn't wait for it
      await she.press("Undo");
      assert.equal(await she.ask(paper), seen[1], "her line lies on the whole sample");
      await she.press("Undo");
      assert.equal(await she.ask(paper), seen[0], "and under both is her own drawing");
    };
    const meanwhile = async () => {
      await she.reads("Your mother's wallet is opening.");
      await she.ask("unlock()");
    };
    await toTheLight(she, { draw, meanwhile });
    await toTheTable(she);
    await she.tidy();
    assert.deepEqual(await she.ask(`[...document.querySelectorAll("#links a")].map((link) => link.pathname.slice(1))`), await she.ask("sent"), "each payment has its own link");
    await she.press("Be Elif on your own phone");
    await she.press("Copy the link");
    const link = await she.until(`globalThis.copied?.includes("#elif=") && copied`, "no link is copied"), line = Buffer.from(link.split("#")[1].split(".")[2], "base64url");
    assert.equal(line.length, 1 + 2 * line[0], "of all that was drawn only the circle is left, in one line");
    assert.ok(line[0] > 8, "and all of it");
    const [wallet, seal] = link.split("#elif=")[1].split(".");
    assert.equal(wallet, await she.ask("hers"), "it leads to her mother's wallet");
    await she.press("Back to the comparison");
    await she.ask(`void (URL.createObjectURL = (file) => (file.text().then((text) => (globalThis.saved = text)), ""), HTMLAnchorElement.prototype.click = () => {})`);
    await she.press("Save phone.json");
    const saved = JSON.parse(await she.until("globalThis.saved", "nothing is saved"));
    assert.deepEqual([saved.wallet, saved.seal], [wallet, Buffer.from(seal, "base64url").toString("hex")], "the file holds the same phone");
    await she.press("Pay from any Stellar tool");
    const theirs = `document.getElementById("next").innerText`, worn = await she.until(theirs, "no address");
    await she.tidy();
    await she.ask(`void trouble(new Error("offline"))`);
    await she.reads("Her phone lost the network. It will catch up.");
    await she.ask(`void trouble(null)`);
    await she.reads("Her phone is listening.");
    await she.ask(`outside(${JSON.stringify(worn)}, 5)`);
    await she.reads("That light means Elif.");
    await she.ask(`outside("any address", 0.01)`);
    await she.reads("Nothing else changes.");
    assert.equal(await she.lit(), true, "a cent doesn't put it out");
    const button = `document.getElementById("fresh").getBoundingClientRect().top`, before = await she.ask(button);
    await she.ask(`outside(${JSON.stringify(worn)}, 5)`);
    await she.reads("That stamp was already used.");
    assert.equal(await she.ask(button), before, "the button moves away from under the finger");
    await she.tidy();
    await she.press("New code");
    await she.until(`${theirs} !== ${JSON.stringify(worn)}`, "it's still the used one");
    await she.ask(`void (globalThis.down = true)`);
    await she.press("Send again as Elif");
    await she.reads("Nothing was sent.");
    await she.press("Try again");
    await she.reads("That light means Elif.");
    await tells(she, "shines, 25 coins");
    assert.deepEqual(she.errors, []);
  });

  part("on a tablet, by somebody who has a phone, too", async () => {
    const published = home.replace("localhost", "inkling.localhost"); // no other phone can open "localhost", so there the page shows no code
    const she = await visitor(window, published, { ...TABLET, instead: { "/chain.js": NETWORK }, first: JUMPS });
    await toTheLight(she);
    await toTheTable(she);
    const crossed = she.ask(`document.body.dataset.scene === "pair" && ${CROSSED}`);
    await she.press("Pay from any Stellar tool");
    assert.ok((await crossed) <= 0, `her phone comes over the addresses, ${await crossed} pixels far`);
    await she.tidy();
    const wide = await she.ask(`document.getElementById("mother").getBoundingClientRect().width / innerWidth`);
    assert.ok(wide > 0.3, `her phone is lost on this screen: ${wide}`);
    await she.press("Back to the comparison");
    await she.press("Be Elif on your own phone");
    await she.reads("Point your phone's camera here.");
    await she.tidy();
    await she.ask(`void trouble(new Error("offline"))`);
    await she.reads("Her phone lost the network. It will catch up.");
    await pause(2600); // that has been read, so the next news may come at once
    await she.ask(SAID);
    await she.ask(`void (trouble(null), outside(latest, 5))`);
    await she.reads("That light means Elif.");
    assert.deepEqual(await she.ask("said"), ["Here it comes.", "That light means Elif."]);
    await she.tidy();
    await she.ask(`void trouble(new Error("offline"))`);
    await she.reads("Her phone lost the network. It will catch up.");
    assert.equal(await she.ask(`document.getElementById("big").textContent`), "Her phone lost the network.", "it doesn't listen meanwhile");
    await she.ask(`void trouble(null)`);
    await she.reads("Her phone is listening.");
    assert.deepEqual(await she.ask("jumps"), []);
    assert.deepEqual(she.errors, []);
  });

  part("on a small tablet, by somebody who pays the same address twice, and then asks for a new one", async () => {
    const she = await visitor(window, home, { ...LITTLE, instead: { "/chain.js": NETWORK }, first: JUMPS });
    await toTheLight(she);
    await toTheTable(she);
    await she.tidy("Send again as Elif");
    assert.deepEqual(await she.ask("jumps"), []);
    for (const { width, height } of [LITTLE, { width: 412, height: 915 }, LITTLE]) {
      await she.resize(width, height);
      await she.tidy("Send again as Elif");
      const left = await she.ask(LEFT);
      assert.ok(left >= 0 && left < 10, `the pictures should take what is left of the window, ${width} by ${height}: ${left}`);
    }
    await she.ask("void (jumps.length = 0)"); // in a window of another size things may stand elsewhere at once
    await she.press("Pay from any Stellar tool");
    await she.tidy();
    const wide = await she.ask(`document.getElementById("mother").getBoundingClientRect().width / innerWidth`);
    assert.ok(wide > 0.27, `her phone is lost on this screen: ${wide}`);
    await payTwice(she);
    const worn = await she.ask(`document.getElementById("next").innerText`);
    await she.press("New address");
    await she.until(`document.getElementById("next").innerText !== ${JSON.stringify(worn)}`, "it's still the used one");
    await she.ask(`void outside(document.getElementById("next").innerText, 5)`);
    await she.reads("That light means Elif.");
    await she.press("New address");
    await she.reads("Her phone is listening.");
    await she.until(`!document.body.classList.contains("is-lit")`, "a light beside an address that nobody has paid", 3);
    await she.press("Back to the comparison");
    await she.press("Steal her phone");
    await she.ask(UNDECIDED);
    await she.press("Add me to her list");
    await she.reads("Sending your drawing.");
    await givesUp(she, "Still sending your drawing.");
    assert.deepEqual(await she.ask("jumps"), []);
    assert.deepEqual(she.errors, []);
  });

  for (const [name, size] of [["on a phone lying on its side", SIDEWAYS], ["on the smallest phone", SMALLEST], ["in a low window", LAPTOP]]) {
    part(`by a thief who takes all there is, and by somebody who pays from outside, ${name}`, async () => {
      const she = await visitor(window, home, { ...size, instead: { "/chain.js": NETWORK }, first: (size === SIDEWAYS ? LATE : "") + JUMPS });
      await toTheLight(she);
      await toTheTable(she);
      await takeItAll(she);
      await she.press("Back to the comparison");
      await she.press("Pay from any Stellar tool");
      await she.reads("Her phone is listening.");
      await payTwice(she);
      assert.deepEqual(await she.ask("jumps"), []);
      assert.deepEqual(she.errors, []);
    });
  }

  part("with money that comes from outside while her phone is stolen", async () => {
    const she = await visitor(window, home, { ...COMPUTER, instead: { "/chain.js": NETWORK }, first: BUSY + JUMPS });
    await toTheLight(she);
    await toTheTable(she, { late: true });
    await she.press("Pay from any Stellar tool");
    const given = await she.until(`document.getElementById("next").innerText`, "no address");
    await she.press("Send again as Elif");
    await she.reads("A new payment, a new stamp");
    assert.ok(await she.ask(ONE_STAMP("small", "to-elif")), "Elif's phone still shows the last stamp");
    await she.reads("That light means Elif.");
    await she.press("Back to the comparison");
    await she.press("Steal her phone");
    await she.press("Send $5 to myself");
    await she.until(`document.querySelector(".proof").innerText.includes("This refusal didn't reach the ledger.")`, "it keeps quiet about the refusal that got lost");
    await she.press("Pay her grocer $5");
    await she.reads("That one went through.");
    await she.tidy(); // a link that leads nowhere would take a moment to come
    assert.equal(await she.ask(`document.querySelector(".proof").innerText`), "", "what became of the last try stands beside this one");
    await she.ask(`outside(${JSON.stringify(given)}, 50)`); // nobody else has used what the visitor was given
    await she.reads("That light means Elif.");
    await tells(she, "shines, 60 coins"); // each payment once, although her phone was away
    await she.press("Back to the comparison");
    await she.press("Steal it again");
    await she.ask(`void (globalThis.silence = "slow")`);
    await she.press("Add me to her list");
    await she.reads("You have neither.");
    await she.press("Pay her grocer $5");
    await she.reads("That one went through.");
    await she.press("Send $5 to myself"); // the last of the three: now the way out is the golden button
    await she.until(`document.querySelector(".proof").innerText.includes("The ledger hasn't answered yet.")`, "it says more than it knows");
    await she.press("Give it back");
    for (const late of [0, 120, 240]) {
      await she.press("Steal it again");
      await she.ask(`void addEventListener("click", () => setTimeout(() => outside(latest, 5), ${late}), { capture: true, once: true })`);
      await she.press("Give it back");
      await she.reads("That light means Elif.");
      assert.equal(await she.lit(), true, `${late} ms after her phone is hers again`);
      await pause(1000); // and the coins lie still
      assert.equal(await she.ask(DARK), 0, "a black ring around a pile of coins");
      await she.press("Back to the comparison");
    }
    await she.ask(`void (globalThis.before = outside)`);
    await she.press("Start over");
    await she.reads("Tap Elif's voice message.");
    await she.ask(`before(latest, 5)`);
    await pause(1500);
    assert.equal(await she.lit(), false, "that was for the wallet of the visit before");
    assert.deepEqual(await she.ask("jumps"), []);
    assert.deepEqual(she.errors, []);
  });

  part("on a phone, with a wallet that only opens the second time, and then a network that is quicker than the page", async () => {
    const she = await visitor(window, home, { ...PHONE, instead: { "/chain.js": NETWORK }, first: `globalThis.shut = true; ${JUMPS}` });
    await toTheLight(she);
    await toTheTable(she);
    await she.press("Pay from any Stellar tool");
    await she.reads("Her phone is listening.");
    for (const { width, height } of [PHONE, { width: 360, height: 640 }, PHONE]) {
      await she.resize(width, height);
      await she.tidy("Send again as Elif");
    }
    assert.deepEqual(await she.ask("jumps.splice(0).filter((jump) => !jump.includes('leaps') && !jump.includes('wide'))"), []); // in a window of another size things may stand elsewhere at once
    await payTwice(she);
    await she.ask(`void (globalThis.quick = true)`);
    await she.press("Send again as Elif");
    await she.reads("That light means Elif.");
    await she.until(`((phone) => phone.left >= 0 && phone.right <= innerWidth)(document.getElementById("mother").getBoundingClientRect())`, "her light isn't on the screen");
    const stamped = STAMPED("to-elif");
    await she.until(stamped, "the new stamp never gets onto Elif's phone");
    await she.press("Back to the comparison");
    await she.ask(`void (globalThis.down = true)`);
    await she.press("Send again as Elif");
    await she.reads("Nothing was sent.");
    await she.until(stamped, "Elif's phone doesn't show the stamp that it will use");
    await she.ask(UNDECIDED);
    await she.press("Try again");
    await she.reads("Sending $5.");
    await she.ask(`void trouble(new Error("offline"))`);
    await givesUp(she);
    await she.ask(`void trouble(null)`);
    await she.press("Try again");
    await she.reads("That light means Elif.");
    await she.press("Back to the comparison");
    await she.press("Steal her phone");
    await she.ask(`void (globalThis.after = 400)`); // as a ledger would
    for (const [what, says] of [["Add me to her list", "You have neither."], ["Pay her grocer $5", "That one went through."], ["Send $5 to myself", "You're not on her list."]]) {
      await she.press(what);
      await she.reads(says);
    }
    await she.until(`document.querySelector(".proof").innerText.includes("This refusal didn't reach the ledger.")`, "it keeps quiet about the refusal that got lost");
    await she.tidy("Give it back");
    assert.deepEqual(await she.ask("jumps"), []);
    assert.deepEqual(she.errors, []);
  });

  /** What Elif's page says once it is awake. Until then it says what stands in the file. */
  const wakes = async (she, says) => {
    await she.until(`document.documentElement.dataset.early === "over"`, "it never wakes up");
    await pause(500);
    await she.reads(says);
  };

  part("on Elif's own phone, tapped before the page can answer, and loaded again while her money is on its way", async () => {
    // Two impatient taps: the first time it is loaded, and the second.
    const first = `globalThis.dry = Boolean(${NOTE});
      sessionStorage.times = 1 + Number(sessionStorage.times ?? 0);
      if (sessionStorage.times < 3) addEventListener("DOMContentLoaded", () => document.getElementById("send").click());`;
    const she = await visitor(window, `${home}/${TAPPED}`, { ...PHONE, late: { "/elif.js": 700 }, instead: { "/chain.js": NETWORK }, first: first + JUMPS });
    await she.reads("Hers looks for it.");
    await she.until(CLEAR, "coins that fly between the words above the drawing and the ones below it");
    await she.again();
    await she.reads("Your test money isn't here yet."); // she hasn't seen the warning, so that tap doesn't count
    await she.press("Try again");
    await she.reads("Your last $5 may have arrived.");
    const since = await she.ask(`localStorage[${NOTE}]`);
    await she.ask(`void (globalThis.down = true)`);
    await she.press("Send again");
    await she.reads("Nothing was sent.");
    assert.equal(await she.ask(`localStorage[${NOTE}]`), since, "the uncertain one gets no younger");
    await she.again();
    await she.press("Try again");
    await she.reads("Your last $5 may have arrived."); // the first may still come, whatever became of the second
    await she.tidy();
    await she.ask(`void (globalThis.down = "slow")`);
    await she.press("Send again");
    await she.reads("Your $5 may still arrive.");
    for (const time of ["after the uncertain one", "after the one that arrived"]) {
      await she.press("Send again");
      await she.reads("A new payment, a new stamp");
      assert.ok(await she.ask(ONE_STAMP("told-small", "bill-to")), "the address still shows the last stamp");
      await she.reads("When the drawing lights");
      assert.equal(await she.ask("addresses.length - new Set(addresses).size"), 0, `the same stamp again, ${time}`);
    }
    await she.ask(`void (globalThis.quick = true)`);
    const count = await she.ask("addresses.length");
    await she.press("Send again");
    await she.until(`addresses.length > ${count} && ${STAMPED("bill-to")}`, "a network that is quicker than the page: the new stamp never gets into the address");
    await she.tidy();
    await she.again();
    await wakes(she, "Tap it to send her $5.");
    await she.press("Your mother's drawing for you");
    await she.reads("When the drawing lights");
    assert.deepEqual(await she.ask("jumps"), []);
    assert.deepEqual(she.errors, []);
  });

  part("on Elif's own phone, closed while her money is on its way, and opened again from the link", async () => {
    const phone = { ...PHONE, instead: { "/chain.js": NETWORK } }, she = await visitor(window, `${home}/${CLOSED}`, phone);
    await she.press("Your mother's drawing for you");
    await she.reads("Hers looks for it.");
    await she.close();
    const again = await visitor(window, `${home}/${CLOSED}`, phone);
    await again.reads("Your last $5 may have arrived.");
    await again.press("Send again");
    await again.reads("When the drawing lights");
    await again.close();
    const third = await visitor(window, `${home}/${CLOSED}`, phone);
    await wakes(third, "Tap it to send her $5."); // that one surely arrived
    await third.ask(UNDECIDED);
    await third.press("Your mother's drawing for you");
    await givesUp(third);
    await third.ask(UNDECIDED);
    await third.press("Try again");
    await givesUp(third, undefined, { up: false, next: "When the drawing lights" });
    await third.again();
    await wakes(third, "Tap it to send her $5."); // and that one surely never left
    await third.press("Your mother's drawing for you");
    await third.reads("Hers looks for it.");
    await third.again();
    await third.reads("Your last $5 may have arrived.");
    await third.ask(`void (localStorage[${NOTE}] -= 24 * 60 * 60 * 1000)`);
    await third.again();
    await wakes(third, "Tap it to send her $5."); // a day later nobody waits for it any more
    assert.deepEqual([...she.errors, ...again.errors, ...third.errors], []);
  });

  part("on Elif's own phone, on a line so slow that the page complains before anybody taps", async () => {
    const she = await visitor(window, `${home}/${SLOW}`, { ...PHONE, late: { "/elif.js": 18_000 }, instead: { "/chain.js": NETWORK } });
    await she.reads("Part of this page didn't arrive.");
    await she.reads("You're Elif, working abroad."); // the rest has come after all, and her drawing with it
    await she.press("Your mother's drawing for you");
    await she.reads("When the drawing lights");
    assert.deepEqual(she.errors, []);
  });

  await Promise.all(parts);
  for (const [name, play] of again) await t.test(`once more, alone: ${name}`, play);
});

test("the little server only hands out what is in public/", async () => {
  assert.equal((await fetch(`${home}/stamp.js`)).status, 200);
  for (const path of ["..%2fserver.mjs", "story/..%2f..%2fserver.mjs"]) assert.equal((await fetch(`${home}/${path}`)).status, 404, path);
});
