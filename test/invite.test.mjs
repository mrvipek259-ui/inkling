import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { READY } from "../public/draw.js";
import { readInvite, writeInvite } from "../public/invite.js";
import { encode, qr } from "../public/qr.js";
import { createPhone, makeSeal, newStamp } from "../public/stamp.js";

const wallet = "CBMMIJ6LWM2DW7OPBLMX6L4DXNFLBXTZ3HLIU4A53YO2URGRISVWUMGO";
const circle = [0, 1].map((axis) => Array.from({ length: 400 }, (_, i) => 150 + 120 * (axis ? Math.sin(i / 63.6) : Math.cos(i / 63.6))));
const mouth = [[95, 120, 145], [130, 142, 128]];
/** Finishes a link the way ours end, with a CRC-16, whatever it says. */
const signed = (invite) => `#elif=${invite}.${[...Buffer.from(invite)].reduce((crc, byte) => { for (let bit = 0x80; bit; bit >>= 1) crc = ((crc << 1) ^ (!!(crc & 0x8000) !== !!(byte & bit) ? 0x1021 : 0)) & 0xffff; return crc; }, 0).toString(16).padStart(4, "0")}`;

test("Elif's phone gets the same secret from the invite, so its stamp lights the drawing", async () => {
  const seal = await makeSeal([circle, mouth]);
  const invite = readInvite(writeInvite({ wallet, seal, strokes: [circle, mouth] }));
  assert.equal(invite.wallet, wallet);
  const verdict = await createPhone(seal).receive({ id: await newStamp(invite.seal), amount: 50_000_000n });
  assert.equal(verdict, "lit");
});

test("a drawing arrives the way up it was drawn, and what ran off the sheet ends at its edge", async () => {
  const nose = [[100, 120, 160], [140, 160, 120]], hair = [[-40, 340], [60, 80]];
  const invite = readInvite(writeInvite({ wallet, seal: await makeSeal([nose, hair]), strokes: [nose, hair] }));
  assert.deepEqual(invite.strokes, [nose, [[0, 300], [60, 80]]]);
});

test("a long drawing gets lighter but keeps its shape and its strokes", async () => {
  const invite = readInvite(writeInvite({ wallet, seal: await makeSeal([circle]), strokes: [circle, mouth, [[10], [20]]] }));
  assert.equal(invite.strokes.length, 3);
  assert.ok(invite.strokes.flatMap(([xs]) => xs).length <= 90);
  const [xs, ys] = invite.strokes[0];
  xs.forEach((x, i) => assert.ok(Math.abs(Math.hypot(x - 150, ys[i] - 150) - 120) < 3));
  // The points are on the circle, but the straight lines between them cut its corners.
  const middles = xs.slice(1).map((x, i) => Math.hypot((x + xs[i]) / 2 - 150, (ys[i + 1] + ys[i]) / 2 - 150));
  assert.ok(Math.min(...middles) > 118.5, `${Math.min(...middles)}`);
});

test("every ready drawing fits into an invite, with each of its lines", async () => {
  for (const strokes of READY) {
    const invite = readInvite(writeInvite({ wallet, seal: await makeSeal(strokes), strokes }));
    assert.equal(invite.strokes.length, strokes.length);
  }
});

test("hair is a hundred little strokes: some of it goes, all over her head, and the face stays", async () => {
  const hair = Array.from({ length: 200 }, (_, i) => [[i, i + 5, i + 9], [10, 60 - (i % 9), 20]]);
  const eye = (x) => [[x, x + 6, x + 6, x], [130, 130, 136, 136]], face = [circle, mouth, eye(120), eye(180)];
  const link = "https://inkling.example/" + writeInvite({ wallet, seal: await makeSeal([circle]), strokes: [...hair, ...face] });
  const { strokes } = readInvite(new URL(link).hash);
  assert.equal(strokes.length, 30);
  assert.deepEqual(strokes.slice(-3).map(([xs]) => Math.min(...xs)), [95, 120, 180], "her mouth and both her eyes");
  assert.ok(strokes.at(-4)[0].some((x) => x > 260), "in her face");
  const left = strokes.slice(0, -4).map(([xs]) => xs[0]);
  left.slice(1).forEach((x, i) => assert.ok(x - left[i] <= 16, `bald from ${left[i]} to ${x}`));
  assert.ok(left[0] < 9 && left.at(-1) > 190, "from one end to the other");
  assert.ok(qr(link).size <= 17 + 4 * 15, "and a camera can still read the code");
});

test("an invite that lost or changed a letter is not an invite", async () => {
  const whole = writeInvite({ wallet, seal: await makeSeal([circle]), strokes: [circle, mouth] });
  assert.ok(readInvite(whole));
  for (let end = 0; end < whole.length; end++) assert.equal(readInvite(whole.slice(0, end)), null, `cut at ${end}`);
  for (let at = 6; at < whole.length; at++) {
    const other = whole[at] === "A" ? "B" : "A";
    assert.equal(readInvite(whole.slice(0, at) + other + whole.slice(at + 1)), null, `changed at ${at}`);
  }
  assert.equal(readInvite("#how-it-works"), null);
});

test("whatever else is written in a link, it is refused, and Elif's page doesn't break", async () => {
  const seal = await makeSeal([circle]);
  const link = (drawing, to = wallet) => signed(`${to}.${Buffer.from(seal).toString("base64url")}.${drawing}`);
  const bytes = (...list) => Buffer.from(list).toString("base64url");
  assert.ok(readInvite(link(bytes(2, 9, 9, 200, 200))), "these links are made the way real ones are");
  assert.equal(readInvite(link(bytes(3, 9, 9, 200, 200))), null, "a line with fewer points than it says");
  assert.equal(readInvite(link(bytes(0, 0, 0, 0))), null, "lines without points");
  assert.equal(readInvite(link("AgkJyMg" + "AA")), null, "not base64");
  const dots = (count) => link(bytes(...Array.from({ length: count }, () => [1, 9, 9]).flat()));
  assert.equal(readInvite(dots(70)).strokes.length, 70);
  assert.equal(readInvite(dots(71)), null, "longer than any drawing of ours");
  assert.equal(readInvite(link(bytes(1, 9, 9), wallet.replace("CBMM", "CBMN"))), null, "an address with a wrong letter");
  const other = "CFMMIJ6LWM2DW7OPBLMX6L4DXNFLBXTZ3HLIU4A53YO2URGRISVWV3CD"; // its checksum is right
  assert.equal(readInvite(link(bytes(1, 9, 9), other)), null, "an address that starts like a contract's and isn't one");
});

test("the code is one that other readers can read", () => {
  // On December 26, 2026, every code in here was read back with Apple's Core Image and with OpenCV.
  const digest = (...texts) => texts.reduce((hash, text) => hash.update(encode(new TextEncoder().encode(text)).flat().join("")), createHash("sha256")).digest("hex").slice(0, 16);
  const long = (length) => Array.from({ length }, (_, i) => String.fromCharCode(33 + ((7 * i) % 90))).join("");
  assert.deepEqual(["A", "https://inkling.example/", "x".repeat(60)].map((text) => digest(text)), ["c70a942b285013ce", "6579957cd83bbc18", "46ce7fb396051eff"]);
  const lengths = Array.from({ length: 331 }, (_, i) => 130 + i); // our invites, from a single dot to a full sheet of hair
  assert.equal(digest(...lengths.map(long)), "c3e1235ba424ca7d");
});

test("the drawn path covers exactly the dark squares", () => {
  const { size, path } = qr("https://inkling.example/");
  const grid = encode(new TextEncoder().encode("https://inkling.example/"));
  assert.equal(size, grid.length);
  const drawn = grid.map((row) => row.map(() => 0));
  for (const [, x, y, wide, down, back] of path.matchAll(/M(\d+) (\d+)h(\d+)v([\d.]+)h-(\d+)z/g)) {
    assert.deepEqual([down, back], ["1", wide], "each piece is one row high and comes back to where it began");
    for (let i = 0; i < wide; i++) drawn[y][Number(x) + i]++;
  }
  assert.deepEqual(drawn, grid);
});

test("a link that no phone could read is refused, not drawn", () => {
  assert.throws(() => qr("x".repeat(2000)), /too long/);
});
