// Whatever happens to the recording on its way, the story goes on.
import test from "node:test";
import assert from "node:assert/strict";

let message;
globalThis.Audio = class {
  constructor() { message = this; }
  play() { this.playing = true; return this.fate(); }
  pause() { this.playing = false; }
};
const { lasts, say, setSound } = await import("../public/voice.js");
const { clink, glow, knock, ping, wakeSound } = await import("../public/sound.js");

for (const [what, seconds, fate] of [
  ["plays to its end", 5, async () => setTimeout(() => message.onended(), 5000)],
  ["isn't allowed to play", 0, async () => { throw new Error("NotAllowedError"); }],
  ["isn't there", 0, () => (queueMicrotask(() => message.onerror?.()), new Promise(() => {}))],
  ["begins and gets stuck", 8, async () => {}],
  ["never comes", 8, () => new Promise(() => {})],
]) {
  test(`when the voice message ${what}, the story goes on after ${seconds} seconds, and nothing talks over it`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    message.fate = fate;
    let over = false;
    const said = say().then(() => (over = true));
    if (seconds) {
      t.mock.timers.tick(1000 * seconds - 1);
      await new Promise(setImmediate);
      assert.equal(over, false);
      t.mock.timers.tick(1);
    }
    await said;
    assert.equal(message.playing, false);
  });
}

test("it says how long the recording is, and has a guess until it has arrived", () => {
  message.duration = NaN;
  assert.equal(lasts(), 5000);
  message.duration = 4.2;
  assert.equal(lasts(), 4200);
});

test("it starts from the beginning every time, and makes no sound for someone who turned it off", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const played = [];
  message.fate = async () => {
    played.push([message.currentTime, message.muted]);
    message.currentTime = 4;
    message.onended();
  };
  await say();
  await say();
  setSound(false);
  await say();
  assert.deepEqual(played, [[0, false], [0, false], [0, true]]);
  setSound(true);
});

test("sound off is off at once, also for what is already sounding", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // A sound card in memory: who is connected to whom, and how loud each knob is.
  class Knob { value = 1; setValueAtTime(v) { this.value = v; } exponentialRampToValueAtTime(v) { this.value = v; } setTargetAtTime(v) { this.value = v; } }
  const speaker = {}, waves = [];
  const part = (more = {}) => ({ connect(to) { return (this.to = to); }, start() {}, stop() {}, ...more });
  globalThis.AudioContext = class {
    state = "running"; currentTime = 0; destination = speaker;
    createDynamicsCompressor() { return part({ threshold: new Knob() }); }
    createGain() { return part({ gain: new Knob() }); }
    createOscillator() { waves.push(part({ frequency: new Knob() })); return waves.at(-1); }
  };
  const loudness = (from) => (from === speaker ? 1 : (from.gain?.value ?? 1) * loudness(from.to));
  wakeSound();
  glow();
  message.fate = async () => {};
  const said = say();
  assert.ok(waves.length > 1 && waves.every((wave) => loudness(wave) > 0) && !message.muted);
  setSound(false);
  assert.ok(waves.every((wave) => loudness(wave) === 0) && message.muted);
  const before = waves.length;
  for (const sound of [clink, ping, knock, glow]) sound();
  assert.equal(waves.length, before, "and nothing new starts");
  setSound(true);
  assert.ok(waves.every((wave) => loudness(wave) > 0) && !message.muted);
  message.onended();
  await said;
});
