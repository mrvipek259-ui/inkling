import test from "node:test";
import assert from "node:assert/strict";
import * as real from "../public/chain.js";
import * as chain from "../public/chain-sim.js";
import { createPhone, makeSeal, newStamp } from "../public/stamp.js";

// The rehearsal waits as long as the real network does; the tests don't have to.
const wait = globalThis.setTimeout;
globalThis.setTimeout = (task, _ms, ...rest) => wait(task, 0, ...rest);

test("the whole scene without a network: Elif, a stranger's copy, Elif again", async () => {
  const seal = await makeSeal([[[10, 20, 30], [5, 6, 7]]]);
  const phone = createPhone(seal);
  const app = { address: "G-test" };
  const wallet = chain.openWallet(app);
  const seen = [];
  const stop = chain.watch(wallet, (payment) => seen.push(payment));

  const stamp = await newStamp(seal), first = chain.stampedAddress(wallet, stamp);
  assert.equal(chain.stampedAddress(wallet, stamp), first, "one stamp, one address");
  const second = chain.stampedAddress(wallet, await newStamp(seal));
  assert.notEqual(first, second);
  for (const [address, kind] of [[wallet.address, "C"], [wallet.grocer, "C"], [chain.strangerAddress(), "C"], [(await chain.openApp()).address, "G"]]) {
    assert.match(address, new RegExp(`^${kind}[A-Z2-7]{55}$`), "it looks like the real thing");
  }
  assert.match(first, /^W[A-Z2-7]{68}$/);
  assert.equal(first.slice(1, 53), wallet.address.slice(1, 53), "and like one of hers");
  await Promise.all([chain.send(app, first, 5)]);
  await Promise.all([chain.send(app, first, 5), chain.send(app, second, 5)]);
  stop();

  const verdicts = [];
  for (const payment of seen) verdicts.push(await phone.receive(payment));
  assert.equal(new Set(seen.map((p) => p.from + p.to + p.amount)).size, 1);
  assert.deepEqual(verdicts.toSorted(), ["copy", "lit", "lit"]);
  assert.equal(verdicts[0], "lit");

  await chain.send(app, second, 5);
  assert.equal(seen.length, 3, "a phone that was put away hears nothing");
});

test("her phone pays the grocer with what is there, up to the limit, and nobody else", async () => {
  const wallet = chain.openWallet();
  const code = (to, dollars) => chain.pay(wallet, to, dollars).then(() => "paid", (error) => error.code);
  assert.deepEqual([await code("C-thief", 1), await code(wallet.grocer, 21), await code(wallet.grocer, 1)], ["stranger", "limit", "empty"]);
  await chain.send({ address: "G-test" }, wallet.address, 5);
  assert.deepEqual([await code(wallet.grocer, 5), await code(wallet.grocer, 1)], ["paid", "empty"]);
  await chain.send({ address: "G-test" }, wallet.address, 30);
  const [stranger, limit] = await Promise.allSettled([chain.pay(wallet, "C-thief", 1), chain.pay(wallet, wallet.grocer, 16)]);
  assert.equal(stranger.reason.code, "stranger");
  assert.equal(limit.reason.code, "limit");
  assert.ok((await stranger.reason.trace).hash);
  await chain.pay(wallet, wallet.grocer, 15); // a refused payment doesn't count towards the limit
});

test("someone new takes both owners", async () => {
  const wallet = chain.openWallet();
  await assert.rejects(chain.addPerson(wallet, "C-thief", { alone: true }), { code: "owners" });
  await assert.rejects(chain.pay(wallet, "C-baker", 1), { code: "stranger" });
  await chain.addPerson(wallet, "C-baker");
  await chain.send({ address: "G-test" }, wallet.address, 1);
  await chain.pay(wallet, "C-baker", 1);
});

/** Another page, opened with ?fail=… */
async function failing(how) {
  globalThis.location = { search: `?fail=${how}` };
  const chain = await import(`../public/chain-sim.js?fail=${how}`);
  delete globalThis.location;
  return chain;
}

test("only the first payment goes wrong, and each in its own way", async (t) => {
  const waited = [], hurry = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (task, ms, ...rest) => (waited.push(ms), hurry(task, 0, ...rest)));
  for (const [how, code, seconds] of [["offline", "offline", 1], ["busy", "busy", 1], ["slow", "paid", 14]]) {
    const chain = await failing(how);
    const paid = () => chain.send({ address: "G-test" }, "C-somebody", 5).then(() => "paid", (error) => error.code);
    waited.length = 0;
    assert.equal(await paid(), code);
    assert.ok(Math.max(...waited) >= 1000 * seconds * 0.6 && Math.max(...waited) <= 1000 * seconds, `${how} took ${waited}`);
    assert.equal(await paid(), "paid");
  }
});

test("a phone that is cut off for a while hears of the payment once it's back", async () => {
  const chain = await failing("silent");
  const wallet = chain.openWallet();
  const told = [];
  const { amount } = await new Promise((heard) => {
    chain.watch(wallet, heard, (error) => told.push(error?.code ?? "back"));
    chain.send({ address: "G-test" }, wallet.address, 5);
  });
  assert.equal(amount, 50_000_000n);
  await chain.send({ address: "G-test" }, wallet.address, 5);
  assert.deepEqual(told, ["offline", "back"], "only the first payment goes wrong");
});

test("the page can swap one network for the other", async () => {
  for (const [name, value] of Object.entries(chain)) assert.equal(typeof real[name], typeof value, name);
  assert.equal(real.WEEKLY_LIMIT, chain.WEEKLY_LIMIT);
  assert.equal(real.simulated, false);
});
