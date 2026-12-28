// verify.mjs itself, on the small network: a week it sees whole, and one whose beginning the network has forgotten.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as chain from "../public/chain.js";
import { makeSeal, newStamp } from "../public/stamp.js";
import { network, pass } from "./stellar.mjs";

test("verify.mjs says what lit the drawing, and doesn't guess once the network has forgotten the first payments", async (t) => {
  network();
  const app = await chain.openApp(), wallet = chain.openWallet(app);
  await wallet.ready;
  const seal = await makeSeal([[[60, 140, 90], [90, 40, 180]]]);
  const [stamped, next] = [await newStamp(seal), await newStamp(seal)].map((stamp) => chain.stampedAddress(wallet, stamp));
  const folder = await mkdtemp(join(tmpdir(), "inkling-"));
  t.after(() => rm(folder, { recursive: true }));
  process.argv[2] = join(folder, "phone.json");
  await writeFile(process.argv[2], JSON.stringify({ wallet: wallet.address, seal: Buffer.from(seal).toString("hex"), ...chain.phoneKey(wallet) }));

  let times = 0;
  /** The line it writes for each payment. */
  async function verify() {
    const lines = [];
    const log = t.mock.method(console, "log", (line) => lines.push(line));
    await import(`../scripts/verify.mjs?${times++}`);
    log.mock.restore();
    return lines.filter((line) => line.startsWith("$"));
  }
  for (const [to, amount] of [[stamped, 5], [stamped, 5], [wallet.address, 12], [next, 0.1]]) await chain.send(app, to, amount);
  assert.deepEqual(await verify(), [
    "$  5.00  lights up    right stamp, first use",
    "$  5.00  stays dark   right stamp, already used",
    "$ 12.00  stays dark   no stamp, or not one of Elif's",
    "$  0.10  stays dark   under $0.50, stamp not used up",
  ]);
  pass(7);
  for (const [to, amount] of [[stamped, 5], [next, 0.1]]) await chain.send(app, to, amount); // the copy again, and nobody remembers the first
  assert.deepEqual(await verify(), [
    "$  5.00  can't tell   right stamp, but the network may have forgotten its first use",
    "$  0.10  stays dark   under $0.50",
  ]);
});
