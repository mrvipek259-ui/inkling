import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { createPhone, fits, makeSeal, newStamp, randomBytes } from "../public/stamp.js";

const drawing = [[[10, 20.5, 30], [5, 6, 7.25]], [[40, 41], [50, 51]]];
const FIVE = 50_000_000n;

test("the seal and the stamp match an independent implementation", async () => {
  const salt = randomBytes(16), r = randomBytes(4);
  const seal = await makeSeal(drawing, salt);
  const expectedSeal = createHash("sha256").update("[[[10,20.5,30],[5,6,7.25]],[[40,41],[50,51]]]").update(salt).digest();
  assert.deepEqual(Buffer.from(seal), expectedSeal);
  const expectedTag = createHmac("sha256", expectedSeal).update("inkling:").update(r).digest().subarray(0, 4);
  assert.equal(await newStamp(seal, r), Buffer.concat([r, expectedTag]).readBigUInt64BE());
});

test("the same drawing with another secret makes a different seal", async () => {
  const stamp = await newStamp(await makeSeal(drawing));
  assert.equal(await fits(await makeSeal(drawing), stamp), false);
});

test("Elif lights the drawing, a copy of her stamp stays dark, her next stamp lights it again", async () => {
  const seal = await makeSeal(drawing), phone = createPhone(seal);
  const first = await newStamp(seal), second = await newStamp(seal);
  assert.equal(await phone.receive({ id: first, amount: FIVE }), "lit");
  assert.equal(await phone.receive({ id: first, amount: FIVE }), "copy");
  assert.equal(await phone.receive({ id: second, amount: FIVE }), "lit");
});

test("less than $0.50 doesn't light the drawing, and doesn't use up Elif's stamp either", async () => {
  const seal = await makeSeal(drawing), phone = createPhone(seal), stamp = await newStamp(seal);
  assert.equal(await phone.receive({ id: stamp, amount: 4_999_999n }), "small");
  assert.equal(await phone.receive({ id: stamp, amount: 5_000_000n }), "lit");
  assert.equal(await phone.receive({ id: stamp, amount: 4_999_999n }), "copy");
});

test("a payment without a stamp, or with a made-up one, stays dark", async () => {
  const seal = await makeSeal(drawing), phone = createPhone(seal);
  assert.equal(await phone.receive({ amount: FIVE }), "unknown");
  for (let i = 0; i < 3000; i++) {
    const guess = new DataView(randomBytes(8).buffer).getBigUint64(0);
    assert.equal(await fits(seal, guess), false);
  }
});

test("change any bit of a stamp and it no longer fits", async () => {
  const seal = await makeSeal(drawing), stamp = await newStamp(seal);
  for (let bit = 0n; bit < 64n; bit++) assert.equal(await fits(seal, stamp ^ (1n << bit)), false);
});

test("a phone that starts again still knows a used stamp, if it kept them", async () => {
  const seal = await makeSeal(drawing), used = new Set(), payment = { id: await newStamp(seal), amount: 50_000_000n };
  assert.equal(await createPhone(seal, used).receive(payment), "lit");
  assert.equal(await createPhone(seal, used).receive(payment), "copy");
});

test("a number too big for an address is no stamp, and one number is one stamp however it's written: a used one can't come back in disguise", async () => {
  const seal = await makeSeal(drawing), phone = createPhone(seal), stamp = await newStamp(seal);
  assert.equal(await phone.receive({ id: stamp, amount: FIVE }), "lit");
  for (const more of [1n << 64n, 3n << 64n, -1n << 64n]) assert.equal(await phone.receive({ id: stamp + more, amount: FIVE }), "unknown");
  for (const id of [String(stamp), `0x${stamp.toString(16)}`]) assert.equal(await phone.receive({ id, amount: FIVE }), "copy");
});

test("of two payments in the same moment, the first one on the ledger lights the drawing", async () => {
  const seal = await makeSeal(drawing);
  for (let i = 0; i < 200; i++) { // without the queue, the second one wins now and then
    const phone = createPhone(seal), stamp = await newStamp(seal);
    assert.deepEqual(await Promise.all([1, 2].map(() => phone.receive({ id: stamp, amount: FIVE }))), ["lit", "copy"]);
  }
});

test("the number survives as text, where a plain JavaScript number would not", async () => {
  const seal = await makeSeal(drawing), stamp = await newStamp(seal, new Uint8Array([255, 255, 255, 255]));
  assert.equal(await createPhone(seal).receive({ id: stamp.toString(), amount: "50000000" }), "lit");
  assert.notEqual(BigInt(Number(stamp)), stamp);
});

test("a payment that makes no sense doesn't keep her phone from the next one", async () => {
  const seal = await makeSeal([[[1, 2], [3, 4]]]), phone = createPhone(seal);
  await assert.rejects(phone.receive({ id: "no number", amount: 50_000_000n }));
  assert.equal(await phone.receive({ id: await newStamp(seal), amount: 50_000_000n }), "lit");
});

test("an empty sheet is not a drawing", async () => {
  await assert.rejects(makeSeal([]), /empty drawing/);
});
