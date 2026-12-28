// The pen. How a line looks is for the eye; here is only what the eye can't see.
import test from "node:test";
import assert from "node:assert/strict";

let made = 0;
globalThis.Path2D = class {
  steps = [];
  constructor() { made++; }
  moveTo(...to) { this.steps.push(["move", ...to]); }
  lineTo(...to) { this.steps.push(["line", ...to]); }
  arc(...round) { this.steps.push(["arc", ...round]); }
  closePath() { this.steps.push(["close"]); }
};
const { Nib, outline, redraw, stretches } = await import("../public/draw.js");

test("however long somebody draws without lifting the hand, only the end of the line is worked out again", () => {
  const nib = new Nib();
  let before;
  for (let i = 0; i < 700; i++) {
    const far = 10 + i / 6;
    nib.add(150 + far * Math.cos(i / 4), 150 + far * Math.sin(i / 4), 8 * i);
    const line = nib.line({ ahead: i % 2 ? [[150, 150]] : [] }); // the browser's guess is often wrong
    made = 0;
    const quick = outline(line, before);
    assert.ok(made <= 9, `${made} pieces at ${line.x.length} points`);
    if (i % 60 === 0) assert.deepEqual(quick, outline({ ...line }), "and it is the same line");
    before = line;
  }
  assert.ok(before.x.length > 5000);
});

test("a long line is filled in short stretches, each from where the last one ended", () => {
  const all = [...stretches({ x: Array(5000) })];
  assert.ok(all.every(([from, to]) => to > from && to - from <= 150));
  assert.deepEqual(all.map(([from]) => from), [0, ...all.slice(0, -1).map(([, to]) => to)]);
  assert.equal(all.at(-1)[1], 4999);
});

test("a piece of the old line is only kept where nothing about it has changed", () => {
  const nib = new Nib();
  for (let i = 0; i < 200; i++) nib.add(20 + i, 150 + 60 * Math.sin(i / 9), 8 * i);
  const before = nib.line({ done: true }), old = outline(before);
  for (const part of ["x", "y", "r"]) {
    const other = { ...before, [part]: before[part].map((n, i) => (i > 40 && i < 60 ? n + 1 : n)) };
    const quick = outline(other, before);
    assert.deepEqual(quick, outline({ ...other }), part);
    assert.notDeepEqual(quick, old, part);
  }
});

test("from a few of its points a line comes back as it was drawn: walls are straight, corners sharp and circles round", () => {
  const farthest = (line, far) => Math.max(...line.x.map((x, i) => far(x, line.y[i])));
  const house = redraw([[60, 60, 240, 240, 230], [240, 60, 60, 240, 240]]);
  const fromTheWalls = (x, y) => Math.min(...[x, y].flatMap((n) => [Math.abs(n - 60), Math.abs(n - 240)]));
  assert.ok(farthest(house, fromTheWalls) < 1.5, `a wall is bent by ${farthest(house, fromTheWalls)}`);
  for (const [x, y] of [[60, 60], [240, 60], [240, 240]]) assert.ok(Math.min(...house.x.map((one, i) => Math.hypot(one - x, house.y[i] - y))) < 4, `the corner at ${x}, ${y} is gone`);
  const stem = farthest(redraw([[60, 240, 250], [150, 150, 158]]), (x, y) => (x < 238 ? Math.abs(y - 150) : 0));
  assert.ok(stem < 3, `a long straight piece is bent by ${stem}, because of the short one at its end`);
  const ten = Array.from({ length: 11 }, (_, i) => (i * Math.PI) / 5), circle = redraw([ten.map((a) => 150 + 100 * Math.cos(a)), ten.map((a) => 150 + 100 * Math.sin(a))]);
  const fromTheRound = (x, y) => Math.abs(Math.hypot(x - 150, y - 150) - 100);
  assert.ok(farthest(circle, fromTheRound) < 3.5, `the circle is off by ${farthest(circle, fromTheRound)}`);
});
