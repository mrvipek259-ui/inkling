// Small sounds made on the spot, no files: a coin landing, a fuse running, a lamp catching.
import { onSound, soundOn } from "./voice.js";

let context, out, volume, hiss;

/** Browsers only allow sound after a tap, so the first tap calls this. */
export function wakeSound() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Context) return;
  if (!context) {
    context = new Context();
    out = context.createDynamicsCompressor();
    out.threshold.value = -16;
    volume = context.createGain();
    out.connect(volume).connect(context.destination);
  }
  if (context.state === "suspended") context.resume().catch(() => {});
}

const ready = () => soundOn() && context?.state === "running";
onSound((on) => volume?.gain.setTargetAtTime(Number(on), context.currentTime, 0.02)); // also for what already sounds

function tone(frequency, { at = 0, long = 0.3, loud = 0.1, attack = 0.002, type = "sine" }) {
  const start = context.currentTime + at;
  const wave = context.createOscillator(), gain = context.createGain();
  wave.type = type;
  wave.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(loud, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + long);
  wave.connect(gain).connect(out);
  wave.start(start);
  wave.stop(start + long + 0.05);
}

/** Struck metal: partials that don't line up, the high ones dying first. Each coin a little higher than the last. */
export function clink(step = 0, loud = 1) {
  if (!ready()) return;
  const base = 2150 * 2 ** ([0, 2, 4, 7, 9][step % 5] / 12) * (0.995 + Math.random() * 0.01);
  for (const [ratio, level, long] of [[1, 0.1, 0.55], [1.51, 0.07, 0.42], [2.37, 0.055, 0.28], [3.14, 0.035, 0.16]]) {
    tone(base * ratio, { loud: level * loud, long });
  }
  tone(240, { loud: 0.12 * loud, long: 0.05, type: "triangle" });
}

/** A message arrives: two short notes. */
export function ping() {
  if (!ready()) return;
  tone(784, { loud: 0.05, long: 0.16, attack: 0.006 });
  tone(1175, { at: 0.1, loud: 0.05, long: 0.26, attack: 0.006 });
}

/** Something that won't give. */
export function knock() {
  if (!ready()) return;
  tone(150, { loud: 0.16, long: 0.09, type: "triangle" });
  tone(96, { loud: 0.12, long: 0.13 });
}

/** A dry hiss that follows the light along the lines. */
export function fizz(seconds) {
  if (!ready()) return;
  if (!hiss) {
    hiss = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.012 ? 1 : 0.22);
  }
  const start = context.currentTime;
  const source = context.createBufferSource(), band = context.createBiquadFilter(), gain = context.createGain();
  source.buffer = hiss;
  source.loop = true;
  band.type = "bandpass";
  band.frequency.setValueAtTime(3200, start);
  band.frequency.linearRampToValueAtTime(5400, start + seconds);
  band.Q.value = 0.8;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.16, start + 0.12);
  gain.gain.setValueAtTime(0.16, start + seconds - 0.1);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds + 0.12);
  source.connect(band).connect(gain).connect(out);
  source.start(start);
  source.stop(start + seconds + 0.2);
}

/** The lamp catches: a low, slow chord that arrives with the light. */
export function glow() {
  if (!ready()) return;
  for (const [note, at] of [[146.8, 0], [220, 0.05], [293.7, 0.12], [370, 0.2], [587.3, 0.34]]) {
    tone(note, { at, attack: 0.4, long: 3.4, loud: 0.05 });
  }
}
