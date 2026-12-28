// The paper she draws on.
import { BEAT, Nib, READY } from "../draw.js";
import { drawn } from "../drawings.js";
import { SCREEN, SQUARE_AT, mother, narrow, stage } from "../stage.js";
import { calm, clamp, play, wait } from "../time.js";
import { act, handOver } from "./buttons.js";
import { lantern } from "./picture.js";
import { byId } from "./visit.js";

/** Her paper listens to one finger, a pen or a mouse. Every point goes on screen in the same frame it arrives. */
export function openPad() {
  const paper = byId("ink"), past = []; // the paper as it was before every line, and before the ready drawings
  let nib = null, finger = null, busy = false, touched = false, whole = null, next = 0, last;
  let eager = null, hurry = false; // a finger that comes to the paper while a ready drawing still appears there
  /** Where the event is on the paper, and whether that part of the paper can be seen. */
  const read = (event) => {
    const box = paper.getBoundingClientRect(), k = SCREEN.width / box.width, { clientX, clientY } = event;
    const low = narrow.matches ? stage.getBoundingClientRect().bottom - 40 : innerHeight; // on a small screen the phone fades out down there
    const left = Math.max(box.left, 0), right = Math.min(box.right, innerWidth), top = Math.max(box.top, 0), bottom = Math.min(box.bottom, low);
    const x = (at) => (at - box.left) * k - SQUARE_AT.x, y = (at) => (at - box.top) * k - SQUARE_AT.y;
    return { x: x(clientX), y: y(clientY), on: clientX >= left && clientX <= right && clientY >= top && clientY <= bottom, edges: [x(left), x(right), y(top), y(bottom)] };
  };
  const finish = () => {
    past.push(lantern.lines);
    lantern.keep(nib.line({ done: true }));
    nib = null;
    changed();
  };
  const begin = () => {
    nib = new Nib();
    touched = true;
  };
  /** A line that is still being drawn ends here, and that finger is done. */
  const lift = () => {
    finger = null;
    if (nib) finish();
  };
  /** The line ends where the paper ends. Back on the paper, a new one begins. */
  const add = (event) => {
    const now = read(event), press = event.pointerType === "pen" && event.pressure > 0 ? event.pressure : undefined;
    const put = ({ x, y }, late = 0) => nib.add(x, y, event.timeStamp + late, press);
    if (now.on && !last.on) {
      begin();
      put(crossing(now, last, now.edges));
      put(now, 1);
    } else if (now.on) put(now);
    else if (last.on) {
      put(crossing(last, now, now.edges));
      finish();
    }
    last = now;
  };
  const down = (event) => {
    if (finger !== null || event.button > 0) return;
    if (busy) {
      eager ??= event;
      hurry = true;
      return;
    }
    last = read(event);
    event.preventDefault();
    paper.setPointerCapture(event.pointerId);
    finger = event.pointerId;
    if (!last.on) return; // on the frame of her phone: the line begins where the finger comes to the paper
    begin();
    add(event);
    lantern.draft(nib.line());
  };
  const move = (event) => {
    if (event.pointerId !== finger) return;
    const all = event.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [event]) add(one);
    if (!nib) return;
    const ahead = (event.getPredictedEvents?.() ?? []).slice(0, 2).map(read).filter(({ on }) => on);
    lantern.draft(nib.line({ ahead: ahead.map(({ x, y }) => [x, y]) }));
  };
  const up = (event) => {
    if (event.pointerId === finger) lift();
    if (event.pointerId === eager?.pointerId) eager = null;
  };
  const changed = () => {
    const empty = lantern.lines.length === 0 || busy;
    if (!act("done")) return;
    act("done").disabled = empty;
    act("undo").disabled = empty;
    act("ready").disabled = busy;
  };
  hint(() => !touched);
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  for (const [name, listener] of Object.entries(events)) mother.addEventListener(name, listener);
  return {
    changed,
    undo() {
      lift();
      lantern.show(past.pop());
      changed();
      if (act("undo").disabled) handOver(act("ready"));
    },
    /** Every press brings the next one. Nobody has to wait for it: at a touch it is all there, and the new line begins. */
    async drawReady() {
      lift();
      busy = touched = true;
      hurry = false;
      if (lantern.lines !== whole) past.push(lantern.lines); // from one ready drawing to the next is no step
      lantern.show([]);
      changed();
      for (const [x, y] of READY[next++ % READY.length]) {
        const pen = new Nib(), steps = x.length;
        let there = 0;
        const upTo = (n) => {
          while (there < n) pen.add(x[there], y[there], there++ * BEAT);
        };
        if (!calm.matches && !hurry) {
          await play(clamp(steps * 11, 60, 240), (t) => {
            upTo(Math.max(1, Math.ceil(t * steps)));
            lantern.draft(pen.line());
          }, () => !hurry);
        }
        upTo(steps);
        lantern.keep(pen.line({ done: true }));
      }
      whole = lantern.lines;
      busy = false;
      changed();
      handOver(act("done"));
      if (eager) down(eager);
      eager = null;
    },
    close() {
      lift();
      touched = true;
      for (const [name, listener] of Object.entries(events)) mother.removeEventListener(name, listener);
    },
  };
}

/**
 * Until the first touch the paper shows what could stand on it, one after the other: a face, a flower, a bird.
 * Whoever wants less motion sees them side by side.
 */
async function hint(fresh) {
  const drawings = READY.map(drawn);
  await wait(350);
  if (calm.matches) return fresh() && lantern.guide(drawings, 1);
  for (let i = 0; fresh(); i = (i + 1) % drawings.length) {
    const one = [drawings[i]];
    await play(600, (t) => lantern.guide(one, t), fresh);
    await wait(1200);
    await play(600, (t) => lantern.guide(one, 1 - t), fresh);
  }
}

/** Where the way from a point on the paper to one beside it meets the edge. */
function crossing(inside, outside, [left, right, top, bottom]) {
  const dx = outside.x - inside.x, dy = outside.y - inside.y;
  const t = Math.min(1, dx < 0 ? (left - inside.x) / dx : dx > 0 ? (right - inside.x) / dx : 1, dy < 0 ? (top - inside.y) / dy : dy > 0 ? (bottom - inside.y) / dy : 1);
  return { x: inside.x + dx * t, y: inside.y + dy * t };
}
