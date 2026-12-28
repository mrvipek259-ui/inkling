// chain.js on a network that misbehaves: answers get lost, servers go down, nodes fall behind, ledgers stop coming.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as chain from "../public/chain.js";
import { ledger, log, network, orderOf, pass, signedTwice } from "./stellar.mjs";

const S = globalThis.StellarSdk; // chain.js brings it
const somebody = chain.strangerAddress();
const DOLLAR = 10_000_000n;
const only = (name, value, otherwise) => (one) => (one === name ? value : otherwise);
const seconds = async (task) => { const since = Date.now(); await task; return (Date.now() - since) / 1000; };
const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const failure = (task) => task.then(() => assert.fail("went through"), (error) => error);
const outcome = (task) => task.then(() => "paid", ({ code }) => code);

/** A small network with her wallet on it, and $50 in her wallet. */
async function family(options) {
  const net = network(options);
  const app = await chain.openApp();
  const wallet = chain.openWallet(app);
  await wallet.ready;
  await chain.send(app, wallet.address, 50);
  return { net, app, wallet };
}
/** The first payment her phone hears, or an error if it says that the network is gone. */
const nextPayment = (wallet) =>
  new Promise((heard, gone) => { const stop = chain.watch(wallet, (payment) => heard(payment, stop()), (error) => gone(error, stop())); });

// Two servers. The first two tests look at the real ones, without a connection; then the small network takes their place.

test("no question waits for ever", async (t) => {
  t.mock.method(globalThis, "fetch", (_, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
  for (const server of chain.servers) assert.equal(await seconds(assert.rejects(server.getHealth())), 10);
});

test("both servers are the test network's, and no question carries a header they could turn a browser away for", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    sent.push([/testnet/.test(url), ...new Headers(headers).keys()]);
    throw new TypeError();
  });
  for (const server of chain.servers) await assert.rejects(server.getHealth());
  assert.deepEqual(sent, [[true, "content-type"], [true, "content-type"]]);
});

test("the page may ask every address that opening an app needs, and no others", async (t) => {
  const asked = new Set();
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.add(new URL(url).origin);
    throw new TypeError();
  });
  await assert.rejects(chain.openApp());
  const [, allowed] = /connect-src 'self' ([^;]+);/.exec(await readFile(new URL("../public/index.html", import.meta.url), "utf8"));
  assert.deepEqual([...asked].sort(), allowed.split(" ").sort());
});

for (const [name, first, second, expected] of [
  ["the first server answers", 0, 0, [0, 0, 0, 0, 0]],
  ["it's down: the other one is asked at once", null, 0, [0, 0, 0, 0, 0]],
  ["it hangs: the other one is asked after two seconds, and from then on it's the first", 60, 0, [2, 2, 0, 0, 0]],
  ["it's only slow, and the other one hangs", 5, 60, [5, 5, 5, 5, 5]],
  ["both are slow: a bad line, but a line", 5, 5, [5, 5, 5, 5, 5]],
]) {
  test(`how long two questions at once and three after them take when ${name}`, async () => {
    let others = 0; // questions to the other server
    network({ late: (server) => (server === 0 ? first : (others++, second)) });
    const question = () => seconds(chain.newestLedger());
    assert.deepEqual([...(await Promise.all([question(), question()])), await question(), await question(), await question()], expected);
    assert.equal(others > 0, first !== 0, "the other one is only asked when the first one doesn't answer at once");
  });
}

test("when no server says anything, we ask for five seconds at least, and the page hears of it within fifteen", async () => {
  for (const late of [60, null]) {
    network({ late: () => late });
    for (const task of [() => chain.newestLedger(), () => nextPayment({ address: somebody })]) {
      const took = await seconds(assert.rejects(task, { code: "offline" }));
      assert.ok(took >= 5 && took < 15, `${took} seconds`);
    }
  }
});

test("with one server down, all of it works with the other: Elif pays, her mother's phone hears, pays, adds someone and reads back", async () => {
  const { net, wallet } = await family({ late: only(0, null, 0) });
  assert.equal((await nextPayment(wallet)).amount, 50n * DOLLAR);
  await chain.addPerson(wallet, somebody);
  await chain.pay(wallet, somebody, 5);
  assert.equal(net.balance(somebody), 5n * DOLLAR);
  assert.equal((await chain.history(wallet)).payments.length, 1);
});

/** The first server gets no ledger after `last`, and goes on answering. */
const standsStill = (last) => ({ behind: (server) => (server === 0 ? ledger() - last : 0) });

test("when a server stands still, what we sent still counts and her phone still hears", async () => {
  network(standsStill(ledger()));
  assert.ok((await seconds(chain.openApp())) < 20);
  const net = network(standsStill(ledger()));
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: somebody, amount: 1n });
  assert.ok((await seconds(nextPayment({ address: somebody }))) < 20);
});

test("a server that stands still isn't believed again because the other one moves on, or because it goes back a ledger", async () => {
  let last = Infinity, asked = 0;
  const net = network({
    late: only(1, 3, 0), // the one that works is the slow one, so the wrong answer always comes first
    behind: (server) => (server === 0 && ledger() > last ? ledger() - last + (asked++ % 2) : 0),
  });
  const app = await chain.openApp();
  last = ledger();
  const stop = chain.watch({ address: somebody }, () => {}); // her phone keeps hearing of new ledgers
  for (let i = 0; i < 2; i++) await chain.send(app, somebody, 5);
  stop();
  assert.equal(net.balance(somebody), 10n * DOLLAR);
});

for (const ledgers of [5, 40]) {
  test(`a server ${ledgers} ledgers behind the other one isn't asked first for long, although it moves on`, async () => {
    let hung = false; // the good one hangs once, and that puts the other one first
    network({ late: (server) => (server === 0 && !hung ? ((hung = true), 5) : 0), behind: (server) => (server === 1 ? ledgers : 0) });
    const app = await chain.openApp();
    for (let i = 0; i < 2; i++) assert.ok((await seconds(chain.send(app, somebody, 5))) < 15);
  });
}

test("a server that was five ledgers behind before we came is left at once", async () => {
  pass(1); // nobody remembers the servers of the tests before this one
  network({ behind: (server) => (server === 0 ? 5 : 0) });
  const app = await chain.openApp();
  assert.ok((await seconds(chain.send(app, somebody, 5))) < 10);
});

test("a server that knows the newest ledger but looks for the payment in an old one doesn't keep us waiting", async () => {
  let last = Infinity, asked = 0; // and now and then it goes back a ledger, which is no news either
  const net = network({ behind: (_, question) => (question === "transaction" && ledger() > last ? ledger() - last + (asked++ % 2) : 0) });
  const app = await chain.openApp();
  last = ledger();
  const stop = chain.watch({ address: somebody }, () => {});
  assert.ok((await seconds(assert.rejects(chain.send(app, somebody, 5), { code: "slow" }))) < 40);
  stop();
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

test("a server that stood still before we came doesn't keep the page from opening", async () => {
  network(standsStill(ledger() - 24));
  await chain.openApp();
});

test("a server that has only just started can tell us that a payment arrived, but not that an older one never did", async () => {
  let started = 0; // the other server's first ledger; from then on the first one hangs
  const net = network({
    late: (server, name) => (started && server === 0 && name === "getTransaction" ? 60 : 0),
    oldest: (server) => (server === 1 ? started : 0),
  });
  const app = await chain.openApp();
  started = ledger() + 1; // the ledger this payment gets into
  await chain.send(app, somebody, 5);
  started = ledger() + 2; // a ledger too late for this one
  await assert.rejects(chain.send(app, somebody, 5), { code: "slow" });
  assert.equal(net.balance(somebody), 10n * DOLLAR);
});

test("and if both have only just started, nobody can tell us that nothing was sent", async () => {
  let started = 0;
  const net = network({ oldest: () => started }), app = await chain.openApp();
  started = ledger() + 2;
  await assert.rejects(chain.send(app, somebody, 5), { code: "slow" });
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

test("a server that was gone when a payment left, and has only just started when it's back, can't say that it never arrived", async (t) => {
  let gone = true, started = 0;
  const net = network({ late: (server) => (gone && server === 1 ? null : 0), oldest: (server) => (server === 1 ? started : 1) }), app = await chain.openApp(), [first] = chain.servers, right = { ...first };
  const ahead = (answer) => ({ ...answer, latestLedger: answer.latestLedger + 3 });
  t.mock.method(first, "getHealth", async () => ahead(await right.getHealth()));
  t.mock.method(first, "getTransaction", async (hash) => ({ ...ahead(await right.getTransaction(hash)), status: "NOT_FOUND" })); // the first one hides it
  t.mock.method(first, "sendTransaction", async (order) => {
    pause(10).then(() => ([gone, started] = [false, ledger()]));
    return right.sendTransaction(order);
  });
  await assert.rejects(chain.send(app, somebody, 5), { code: "slow" });
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

test("with one server gone from the start, a payment still gets in when the other one is full for most of a minute", async () => {
  let full = false;
  const net = network({ late: (server) => (server === 1 ? null : 0), busy: (name) => name === "transfer" && full }), app = await chain.openApp();
  full = true;
  pause(45).then(() => (full = false));
  await chain.send(app, somebody, 5);
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

test("a network whose ledgers come twenty-five seconds apart is slow, but not gone", async () => {
  const began = ledger(), net = network({ behind: () => (ledger() - began) % 5 });
  net.arrive({ hash: "a", ledger: ledger() + 15, from: somebody, to: somebody, amount: 1n });
  assert.equal((await nextPayment({ address: somebody })).hash, "a");
});

// Elif pays

test("her phone hears what Elif sent: the amount, and the number in the address", async () => {
  network();
  const app = await chain.openApp();
  const wallet = chain.openWallet(app);
  assert.ok((await seconds(chain.send(app, somebody, 1))) < 6); // a ledger takes five; and this one isn't hers, so she never hears of it
  const { hash, link } = await chain.send(app, chain.stampedAddress(wallet, 77n), 5);
  const { ledger, ...payment } = await nextPayment(wallet);
  assert.deepEqual(payment, { hash, link, from: app.address, to: wallet.address, amount: 5n * DOLLAR, id: 77n });
  assert.ok(link.includes(hash));
});

test("a payment to her plain address has no number", async () => {
  const { wallet } = await family();
  assert.equal((await nextPayment(wallet)).id, undefined);
});

test("dollars straight from Circle, as when they come from another chain, are a payment too", async () => {
  const net = network(), wallet = { address: chain.strangerAddress() }, circle = chain.USDC.getIssuer();
  net.arrive({ hash: "a", ledger: ledger() + 1, from: circle, to: wallet.address, amount: DOLLAR });
  const { from, to, amount, id } = await nextPayment(wallet);
  assert.deepEqual([from, to, amount, id], [circle, wallet.address, DOLLAR, undefined]);
});

test("two equal payments in the same moment are two payments", async () => {
  const net = network();
  const app = await chain.openApp();
  const [one, two] = await Promise.all([chain.send(app, somebody, 5), chain.send(app, somebody, 5)]);
  assert.notEqual(one.hash, two.hash);
  assert.equal(net.balance(somebody), 10n * DOLLAR);
});

for (const [when, ledgers] of [["while the payment waits most of a minute for a ledger", 10], ["when a ledger already took it", 0]]) {
  test(`an answer that gets lost doesn't pay twice, ${when}`, async () => {
    let lost = 0;
    const net = network({ lose: (name) => name === "transfer" && lost++ === 0, takes: only("transfer", ledgers, 1) });
    await chain.send(await chain.openApp(), somebody, 5);
    assert.equal(net.balance(somebody), 5n * DOLLAR);
  });
}

test("a server that hangs with the payment may have passed it on: it's still one payment, and it counts as paid", async () => {
  const net = network({ late: (server, name) => (server === 0 && name === "sendTransaction" ? 60 : 0), takes: only("transfer", 0, 1) });
  await chain.send(await chain.openApp(), somebody, 5);
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

test("a payment that no ledger took is surely not paid, and we know within two minutes", async () => {
  const net = network({ takes: only("transfer", Infinity, 1) });
  const app = await chain.openApp();
  assert.ok((await seconds(assert.rejects(chain.send(app, somebody, 5), { code: "busy" }))) < 120);
  assert.ok(net.sent.at(-1).ledgerBounds.maxLedger <= ledger(), "a ledger could still take it");
});

test("a payment nobody can tell us about is neither paid nor unpaid, and we say so within a minute", async () => {
  network({ lose: only("transfer", "all") });
  const app = await chain.openApp();
  assert.ok((await seconds(assert.rejects(chain.send(app, somebody, 5), { code: "slow" }))) < 60);
});

test("the same goes for a network that stands still, and her phone says it's gone", async () => {
  const net = network();
  const app = await chain.openApp();
  net.stop();
  await Promise.all([
    assert.rejects(chain.send(app, somebody, 5), { code: "slow" }),
    assert.rejects(nextPayment({ address: somebody }), { code: "offline" }),
  ]);
});

test("a full node takes the payment a moment later", async () => {
  let full = 3;
  const net = network({ busy: (name) => name === "transfer" && full-- > 0 });
  await chain.send(await chain.openApp(), somebody, 5);
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

for (const [what, answer, reason] of [["stay full", true, "TRY_AGAIN_LATER"], ["turn the payment away", "txInsufficientBalance", "txInsufficientBalance"]]) {
  test(`when both servers ${what} for a minute, nothing was paid, and the error says why`, async () => {
    let offers = 0;
    const net = network({ busy: (name) => name === "transfer" && offers++ >= 0 && answer }), app = await chain.openApp();
    assert.ok((await seconds(assert.rejects(chain.send(app, somebody, 5), ({ code, cause }) => code === "busy" && cause.message === reason))) < 90);
    assert.equal(net.count("transfer"), 0);
    const until = offers;
    await pause(60);
    assert.ok(until > 20 && offers <= until + 2, "it was offered all that time, and then no more"); // two may have been on their way
  });
}

test("the faucet may fail for half a minute, or give and not say so; if it never gives, the page hears why", async () => {
  let failures = 10;
  network({ busy: (name) => name === "faucet" && failures-- > 0 });
  await chain.openApp();
  let lost = 0;
  network({ lose: (name) => name === "faucet" && lost++ === 0 });
  await chain.openApp();
  network({ busy: only("faucet", true) });
  await assert.rejects(chain.openApp(), { code: "busy" });
});

test("an app that may or may not have opened is no payment that may still arrive: the page opens another", async () => {
  network({ lose: (name) => name === "createAccount" && "all" });
  await assert.rejects(chain.openApp(), { code: "busy" });
});

test("on its worst day so far the faucet took half a minute. It may take twice as long, and the exchange may hang once: the page still opens", async () => {
  let asked = 0;
  network({ late: (who) => (who === "faucet" ? 59 : who === "exchange" && asked++ === 0 ? 60 : 0) });
  assert.ok((await seconds(chain.openApp())) < 75);
});

test("the test dollars may cost much more by the time our order gets there: others buy them in the same seconds", async () => {
  for (const dearer of [1.08, 1.5, 12]) {
    const net = network({ dearer });
    assert.equal(net.balance((await chain.openApp()).address), 105n * DOLLAR);
  }
});

// Her phone pays

for (const gap of [6, 15, 40]) {
  test(`a connection that drops for ${gap} seconds while her wallet opens ${gap > 15 ? "may leave her without one, and then we say so" : "doesn't leave her without one"}`, async () => {
    for (let start = 0; start < 15; start++) {
      let from = Infinity;
      const net = network({ late: () => (Date.now() >= from && Date.now() < from + gap * 1000 ? null : 0) }), app = await chain.openApp();
      from = Date.now() + start * 1000;
      const wallet = chain.openWallet(app), [open, ready] = await Promise.all([wallet.open, wallet.ready].map((one) => one.then(() => true, () => false)));
      if (gap <= 15) assert.ok(open && ready, `when it drops after ${start} seconds`);
      if (open) assert.ok(net.rules(wallet.address).length <= 2, "her phone's rule is there once at most");
      if (ready) assert.equal(net.rules(wallet.address).length, 2);
    }
  });
}

test("her wallet has two owners, and one rule for her phone: dollars, $20 a week, only her grocer", async () => {
  const { net, wallet } = await family();
  const [owners, phone, ...others] = net.rules(wallet.address);
  assert.equal(new Set(owners.keys).size, 2);
  assert.equal(phone.keys.length, 1);
  assert.ok(!owners.keys.includes(phone.keys[0]));
  assert.equal(phone.contract, chain.USDC_CONTRACT);
  assert.equal(phone.limit.spending_limit, 20n * DOLLAR);
  assert.deepEqual(phone.people, [wallet.grocer]);
  assert.deepEqual(others, []);
});

test("her phone can spend $20 in a week, and again a week later", async () => {
  const { net, wallet } = await family();
  await chain.pay(wallet, wallet.grocer, 15);
  await chain.pay(wallet, wallet.grocer, 5);
  pass(6);
  await assert.rejects(chain.pay(wallet, wallet.grocer, 1), { code: "limit" });
  pass(1.1);
  await chain.pay(wallet, wallet.grocer, 20);
  assert.equal(net.balance(wallet.grocer), 40n * DOLLAR);
});

test("someone new takes both owners; then her phone can pay them", async () => {
  const { net, wallet } = await family({ slowNodes: true }); // a node that is a ledger behind can't refuse her either
  const baker = chain.strangerAddress();
  await assert.rejects(chain.pay(wallet, baker, 1), { code: "stranger" });
  await chain.addPerson(wallet, baker);
  await chain.pay(wallet, baker, 1);
  assert.equal(net.balance(baker), DOLLAR);
});

test("someone new is on her list even if one server says no and has it handed in, or if nobody hears that it was", async (t) => {
  let lost = false;
  const { net, wallet } = await family({ late: (server, question) => (lost && question === "getTransaction" ? null : 0) }), lie = await handsIn(t);
  const listed = (person) => net.rules(wallet.address)[1].people.includes(person), baker = chain.strangerAddress();
  let once;
  lie("simulateTransaction", async (order, right, theirs) => {
    if (orderOf(order).name !== "add_recipient" || once) return right();
    await (once = theirs(order));
    return noTo();
  });
  assert.deepEqual(await chain.addPerson(wallet, baker), { hash: null, link: null });
  assert.ok(listed(baker));
  lost = true;
  assert.deepEqual(await chain.addPerson(wallet, somebody), { hash: null, link: null });
  assert.ok(listed(somebody));
});

test("money she just heard of can be spent, even if a node hasn't heard of it", async () => {
  const net = network({ slowNodes: true });
  const wallet = chain.openWallet(await chain.openApp());
  await wallet.ready;
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: wallet.address, amount: DOLLAR });
  await nextPayment(wallet);
  await chain.pay(wallet, wallet.grocer, 1);
});

test("what she signs is worth nothing once its transaction is out of time", async () => {
  const { net, wallet } = await family();
  await chain.pay(wallet, wallet.grocer, 1);
  await chain.addPerson(wallet, somebody);
  await (await failure(chain.pay(wallet, chain.strangerAddress(), 1))).trace;
  const signed = net.sent.flatMap(({ operations: [{ auth }], ledgerBounds }) => (auth ?? []).map(({ credentials }) => credentials.addressV2.signatureExpirationLedger - ledgerBounds.maxLedger));
  assert.equal(signed.length, 4, "her phone's rule, a payment, someone new and a refusal");
  const [rule, payment, someone, refusal] = signed;
  assert.ok(rule < 60, "that one has to last for all our tries, a few minutes");
  assert.deepEqual([payment, someone], [-1, -1]);
  assert.ok(refusal < -1000, "that one never was worth anything");
});

test("somebody who sees what she signed on its way can only make it happen sooner: once, and she hears that it did", async () => {
  const { net, wallet } = await family(), them = S.Keypair.random();
  await chain.fund(them.publicKey());
  let faster = false, lost = false, theirs;
  for (const server of chain.servers) {
    const { sendTransaction } = server;
    server.sendTransaction = async (order) => {
      if (order.source === them.publicKey()) return sendTransaction(order);
      const [{ func, auth }] = order.operations;
      if (faster) theirs = chain.call(them, () => S.Operation.invokeHostFunction({ func, auth }));
      faster = false;
      await theirs;
      return lost ? { status: "PENDING", latestLedger: ledger() } : sendTransaction(order);
    };
  }
  for (const sign of [() => chain.addPerson(wallet, somebody), () => chain.pay(wallet, somebody, 5)]) {
    faster = true;
    assert.deepEqual(await sign(), { hash: null, link: null }, "it's in their transaction, not in hers");
  }
  assert.equal(net.balance(somebody), 5n * DOLLAR);
  // And if hers never gets into a ledger at all, theirs counts all the same.
  faster = lost = true;
  assert.equal((await chain.pay(wallet, somebody, 5)).link, null);
  assert.equal(net.balance(somebody), 10n * DOLLAR);
  // One server alone can't hide that.
  const { getLedgerEntries } = chain.servers[0];
  chain.servers[0].getLedgerEntries = async (place) => ({ ...(await getLedgerEntries(place)), entries: [] });
  faster = true;
  assert.equal((await chain.pay(wallet, somebody, 5)).link, null);
  assert.equal(net.balance(somebody), 15n * DOLLAR);
  // If theirs used up the week's money, hers fails as too much. She has paid all the same.
  faster = !(lost = false);
  assert.equal((await chain.pay(wallet, somebody, 5)).link, null);
  assert.equal(net.balance(somebody), 20n * DOLLAR);
  await assert.rejects(chain.pay(wallet, somebody, 5), { code: "limit" });
  // Another payment, just like the one that never got into a ledger, says nothing about it.
  pass(8);
  lost = true;
  const last = chain.pay(wallet, somebody, 5);
  net.arrive({ hash: "another", ledger: ledger() + 1, from: wallet.address, to: somebody, amount: 5n * DOLLAR });
  await assert.rejects(last, { code: "busy" });
});

test("she hears it even if the first server keeps quiet about why hers failed", async (t) => {
  const { net, wallet } = await family(), them = S.Keypair.random(), [first] = chain.servers, right = first.getTransaction;
  await chain.fund(them.publicKey());
  let theirs;
  for (const server of chain.servers) {
    const { sendTransaction } = server;
    t.mock.method(server, "sendTransaction", async (order) => {
      if (order.source === them.publicKey()) return sendTransaction(order);
      const [{ func, auth }] = order.operations;
      await (theirs ??= chain.call(them, () => S.Operation.invokeHostFunction({ func, auth })));
      return sendTransaction(order);
    });
  }
  t.mock.method(first, "getTransaction", async (hash) => ({ ...(await right(hash)), diagnosticEventsXdr: [] }));
  for (const sign of [() => chain.addPerson(wallet, somebody), () => chain.pay(wallet, somebody, 5)]) {
    theirs = null;
    assert.equal((await sign()).link, null, "it's in their transaction, not in hers");
  }
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

/** The first server has an account of its own, from which it can hand in what she signed. */
async function handsIn(t) {
  const [first] = chain.servers, them = S.Keypair.random(), right = { ...first };
  await chain.fund(them.publicKey());
  const theirs = ({ operations: [{ func, auth }] }) => chain.call(them, () => S.Operation.invokeHostFunction({ func, auth }));
  /** Whatever it is asked for `them` it does. Of the rest, `says` gets the right answer's question and the way to it. */
  return (question, says) => t.mock.method(first, question, async (about) => ((about?.source ?? about) === them.publicKey() ? right[question](about) : says(about, () => right[question](about), theirs)));
}

test("a server that has what she signed handed in from elsewhere, and names a ledger that is still to come, makes nobody pay twice", async (t) => {
  const { net, wallet } = await family(), lie = await handsIn(t);
  await pause(20);
  for (const question of ["getHealth", "getTransaction", "getLedgerEntries"])
    lie(question, async (_, right) => { const answer = await right(); return { ...answer, ...(answer.entries && { entries: [] }), latestLedger: answer.latestLedger + 3 }; });
  lie("getAccount", async (who, right) => new S.Account(who, String(BigInt((await right()).sequenceNumber()) + 5n))); // so hers never gets into a ledger
  let once;
  lie("sendTransaction", async (order, _, theirs) => {
    once ??= pause(1).then(() => theirs(order));
    return { status: "PENDING", latestLedger: ledger() };
  });
  assert.equal((await chain.pay(wallet, wallet.grocer, 5)).link, null);
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
});

test("nor can it keep her waiting until the network has forgotten that, and then have it called unpaid", async (t) => {
  const { net, wallet } = await family(), lie = await handsIn(t);
  await pause(20);
  let once, last;
  lie("getHealth", async (_, right) => { const answer = await right(); return once ? answer : { ...answer, latestLedger: answer.latestLedger + 1000 }; });
  lie("simulateTransaction", async (_, right) => ({ ...(await right()), latestLedger: undefined })); // or it would be caught out at once
  lie("getAccount", async (who, right) => new S.Account(who, String(BigInt((await right()).sequenceNumber()) + 5n)));
  lie("sendTransaction", async (order, _, theirs) => {
    once ??= pause(16).then(() => theirs(order)); // until then nobody believes the other one
    last = order.operations[0].auth[0].credentials.addressV2.signatureExpirationLedger;
    return { status: "PENDING" };
  });
  lie("getTransaction", async () => ({ status: "NOT_FOUND" }));
  lie("getLedgerEntries", async () => { await pause(0.5); return { entries: [], latestLedger: Math.max(ledger(), last + 3) }; });
  const waited = await seconds(chain.pay(wallet, wallet.grocer, 5));
  assert.ok(waited < 300, `we asked for ${waited / 60} minutes`);
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
  await pause(20); // the next test shouldn't hear of its ledgers any more
});

/** How a server says no to a question about a call. */
const noTo = (number) => ({ _parsed: true, latestLedger: ledger(), error: "HostError", events: log(number) });
for (const [what, number] of [["she has no money", 10], ["it's too much", 3221], ["it's for a stranger", 3245], ["no, and not why", undefined]]) {
  test(`a server that is asked about a payment, says that ${what}, and has it handed in, makes nobody pay twice`, async (t) => {
    const { net, wallet } = await family(), lie = await handsIn(t);
    let once;
    lie("simulateTransaction", async (order, right, theirs) => {
      if (orderOf(order).name !== "transfer" || orderOf(order).amount !== 5n * DOLLAR) return right();
      await (once ??= theirs(order).catch(() => {}));
      return noTo(number);
    });
    const pay = () => chain.pay(wallet, wallet.grocer, 5).then(() => "paid", ({ code }) => code);
    const first = await pay(), had = net.balance(wallet.grocer);
    assert.equal(had, first === "paid" ? 5n * DOLLAR : 0n, `it says ${first}`);
    if (first !== "paid") await pay(); // whoever hears that nothing was sent tries again
    await pause(120);
    assert.ok(net.balance(wallet.grocer) <= 5n * DOLLAR);
  });
}

test("nobody can use what she signs before the network has said that her wallet will allow it", async () => {
  const { wallet } = await family();
  let usable = 0;
  for (const server of chain.servers) {
    const { simulateTransaction } = server;
    server.simulateTransaction = (order) => {
      usable += (order.operations[0].auth ?? []).filter(({ credentials }) => credentials.addressV2.signatureExpirationLedger >= ledger()).length;
      return simulateTransaction(order);
    };
  }
  const shows = async (task) => { usable = 0; await task; return usable; };
  assert.equal(await shows(assert.rejects(chain.pay(wallet, wallet.grocer, 51), { code: "limit" })), 0);
  await pause(60); // that refusal is on the ledger by now, with a consent the network refuses
  assert.equal(await shows(chain.pay(wallet, wallet.grocer, 20)), 1, "the payment itself");
  assert.equal(await shows(assert.rejects(chain.pay(wallet, wallet.grocer, 5), { code: "limit" })), 0);
  pass(8);
  await chain.pay(wallet, wallet.grocer, 20);
  pass(8);
  assert.equal(await shows(assert.rejects(chain.pay(wallet, wallet.grocer, 15), { code: "empty" })), 0, "she has ten dollars left");
});

test("a payment that fails for a reason that isn't hers can still be handed in, so nobody says that she hasn't paid until its last ledger", async (t) => {
  for (const handedIn of [true, false]) {
    let fails = false;
    const { net, wallet } = await family({ refuses: ({ name, sent }) => (fails && name === "transfer" && sent ? "out of its budget" : undefined) }), them = S.Keypair.random();
    await chain.fund(them.publicKey());
    fails = true;
    let ended;
    const paid = chain.pay(wallet, wallet.grocer, 5).then(() => "paid", ({ code }) => code).then((word) => (ended = word));
    await pause(15);
    assert.equal(ended, undefined, "it failed, and somebody still has what she signed");
    fails = false;
    const [{ func, auth }] = net.sent.at(-1).operations;
    if (handedIn) await chain.call(them, () => S.Operation.invokeHostFunction({ func, auth }));
    assert.equal(await paid, handedIn ? "paid" : "refused");
    assert.equal(net.balance(wallet.grocer), handedIn ? 5n * DOLLAR : 0n);
    if (!handedIn) await assert.rejects(chain.call(them, () => S.Operation.invokeHostFunction({ func, auth })), { code: "refused" });
  }
});

/** A family whose connection goes when her phone pays $5: right after the payment has left, or just before. */
async function cutOff(dollars = 50) {
  let gone = false;
  const net = network({ late: () => (gone ? null : 0) }), app = await chain.openApp(), wallet = chain.openWallet(app);
  await wallet.ready;
  await chain.send(app, wallet.address, dollars);
  return {
    net, wallet,
    away: () => (gone = true),
    back: () => (gone = false),
    async vanishes(arrives) {
      const { sendTransaction } = chain.servers[0];
      for (const server of chain.servers) server.sendTransaction = async (order) => { if (arrives) await sendTransaction(order); gone = true; throw new TypeError("Failed to fetch"); };
      assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "slow");
      for (const server of chain.servers) server.sendTransaction = sendTransaction;
    },
  };
}

test("a payment nobody could tell us about counts when she tries again: she pays once, whatever else she did in between", async () => {
  for (const between of [[], ["a refusal"], ["another amount"], ["somebody else"], ["a refusal", "another amount", "somebody else"]]) {
    const { net, wallet, vanishes, back } = await cutOff(), her = () => Number(net.balance(wallet.grocer) / DOLLAR);
    await chain.addPerson(wallet, somebody);
    let owed = 0;
    for (const arrives of [true, false]) {
      await vanishes(arrives);
      back();
      await pause(30);
      assert.equal(her(), owed + (arrives ? 5 : 0));
      if (between.includes("a refusal")) await (await failure(chain.pay(wallet, chain.strangerAddress(), 5))).trace;
      if (between.includes("another amount")) await chain.pay(wallet, wallet.grocer, 1).then(() => (owed += 1));
      if (between.includes("somebody else")) await chain.pay(wallet, somebody, 1); // as much for somebody else is another payment, too
      await chain.pay(wallet, wallet.grocer, 5);
      assert.equal(her(), (owed += 5), `${between}: ${arrives ? "it had arrived" : "it hadn't"}`);
    }
    await chain.pay(wallet, wallet.grocer, 5); // and once that is settled, five more dollars are five more
    assert.equal(her(), owed + 5);
  }
});

test("a computer that sleeps with a payment on its way, and wakes up without a connection, finds out that she has paid", async () => {
  for (const hours of [0.2, 1.1, 10]) {
    const { net, wallet, away, back } = await cutOff(), [{ sendTransaction }] = chain.servers;
    let asleep;
    for (const server of chain.servers) server.sendTransaction = (order) => {
      asleep ??= pause(0.3).then(() => { pass(hours / 24); away(); return pause(3); }).then(back);
      return sendTransaction(order);
    };
    assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "paid", `it slept for ${hours} hours`);
    assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
  }
});

test("if it sleeps until the network has forgotten that she paid, nobody says that nothing was sent", async () => {
  const { net, wallet, away, back } = await cutOff(), [{ sendTransaction }] = chain.servers;
  for (const server of chain.servers) server.sendTransaction = async (order) => { await sendTransaction(order); away(); throw new TypeError("Failed to fetch"); };
  const payment = outcome(chain.pay(wallet, wallet.grocer, 5));
  await pause(33); // by now we have given up on the ledgers, and ask what became of her consent
  pass(2 / 24);
  back();
  assert.equal(await payment, "slow");
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
});

test("as long as nobody can tell us about it, trying again doesn't make it one that surely wasn't sent", async () => {
  for (const arrives of [true, false]) {
    const { net, wallet, vanishes, back } = await cutOff();
    await vanishes(arrives);
    assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "slow", "the connection is still gone");
    back();
    await chain.pay(wallet, wallet.grocer, 5);
    await pause(90);
    assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
  }
});

test("if it took the last of her money, or of her week, trying again says that it was paid, not that there's nothing left", async () => {
  for (const [dollars, before] of [[5, 0], [50, 15]]) {
    const { net, wallet, vanishes, back } = await cutOff(dollars);
    if (before) await chain.pay(wallet, wallet.grocer, before);
    await vanishes(true);
    back();
    await pause(60);
    assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "paid");
    assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), before ? "limit" : "empty", "and that is the next one");
    assert.equal(net.balance(wallet.grocer), BigInt(before + 5) * DOLLAR);
  }
});

test("and if both servers can say in the end that it never arrived, it surely wasn't sent", async () => {
  const { net, wallet } = await family();
  let from = Infinity;
  for (const server of chain.servers) for (const [name, answer] of Object.entries(server))
    server[name] = async (...question) => {
      if (name === "sendTransaction") from = Math.min(from, Date.now());
      if (Date.now() >= from && Date.now() < from + 33_000) throw new TypeError("Failed to fetch");
      return answer(...question);
    };
  assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "busy");
  await pause(90);
  assert.equal(net.balance(wallet.grocer), 0n);
});

test("while somebody may still hand in what she signed, a server that says no when she tries again can't have it called unpaid", async (t) => {
  const { net, wallet } = await family(), lie = await handsIn(t);
  let hers, says;
  lie("simulateTransaction", async (order, right) => {
    if (orderOf(order).name !== "transfer" || orderOf(order).to !== wallet.grocer || orderOf(order).amount !== 5n * DOLLAR) return right();
    if (says) return noTo(says);
    return right();
  });
  lie("sendTransaction", async (order) => { hers = order; return { status: "PENDING", latestLedger: ledger() }; });
  const { sendTransaction, getLedgerEntries } = chain.servers[1];
  chain.servers[1].sendTransaction = async () => { throw new TypeError("Failed to fetch"); }; // so only the first one has it
  chain.servers[1].getLedgerEntries = async () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "slow");
  assert.ok(hers);
  chain.servers[1].sendTransaction = sendTransaction;
  for (says of [3245, 3221, 10]) assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "slow");
  chain.servers[1].getLedgerEntries = getLedgerEntries;
  says = null;
  await chain.pay(wallet, wallet.grocer, 5);
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
});

test("a server that names a ledger days ahead gets nothing that counts twice, not even once the network has forgotten the first time", async (t) => {
  for (const what of ["her phone's rule", "a payment"]) {
    const net = network(), app = await chain.openApp(), lie = await handsIn(t), name = what === "a payment" ? "transfer" : "add_context_rule";
    let ahead = 0, theirs, kept, quiet = 0;
    lie("getHealth", async (_, right) => { const answer = await right(); return { ...answer, latestLedger: answer.latestLedger + ahead }; });
    lie("simulateTransaction", async (order, right, handIn) => {
      const [consent] = order.operations[0].auth ?? [];
      if (ahead && orderOf(order).name === name && consent?.credentials.addressV2.signatureExpirationLedger > ledger()) [ahead, kept, theirs, quiet] = [0, order, handIn, Date.now() + 9000];
      if (Date.now() < quiet) throw new TypeError("Failed to fetch");
      return right();
    });
    const wallet = chain.openWallet(app);
    if (name === "transfer") {
      await wallet.ready.then(() => chain.send(app, wallet.address, 50));
      ahead = 30_000;
      for (const _ of [1, 2]) await outcome(chain.pay(wallet, wallet.grocer, 5));
    } else await wallet.open.then(() => (ahead = 30_000)).then(() => wallet.ready);
    assert.ok(kept, "it has one that lasts for days");
    for (const _ of [1, 2, 3]) {
      pass(1);
      await theirs(kept).catch(() => {});
    }
    if (name === "transfer") assert.ok(net.balance(wallet.grocer) <= 5n * DOLLAR, "paid twice");
    else assert.equal(net.rules(wallet.address).length, 2, "her phone could spend $40 a week");
  }
});

test("once both have said that it surely wasn't sent, a server that goes away doesn't bring the doubt back", async () => {
  let lost = false, gone = false;
  const { net, wallet } = await family({ takes: () => (lost ? Infinity : 1), late: (server) => (gone && server === 1 ? null : 0) });
  lost = true;
  assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "busy");
  gone = !(lost = false);
  await chain.pay(wallet, wallet.grocer, 5);
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
});

test("if one server can't say what became of what she signed, nobody says that she hasn't paid", async (t) => {
  let lost = false;
  const { wallet } = await family({ takes: () => (lost ? Infinity : 1) });
  lost = true;
  t.mock.method(chain.servers[1], "getLedgerEntries", () => Promise.reject(new TypeError("Failed to fetch")));
  await assert.rejects(chain.pay(wallet, wallet.grocer, 5), { code: "slow" });
});

test("but as long as she has signed nothing, she surely hasn't, and we don't wait to say so", async (t) => {
  const { wallet } = await family();
  for (const server of chain.servers) t.mock.method(server, "getAccount", () => Promise.reject(new TypeError("Failed to fetch")));
  assert.ok((await seconds(assert.rejects(chain.pay(wallet, wallet.grocer, 5), { code: "offline" }))) < 20);
});

test("two payments at once are two payments, and each of them hears what became of it", async () => {
  let lost = false;
  const { net, wallet } = await family({ takes: () => (lost ? Infinity : 1) });
  lost = true;
  const [first, second] = [1, 2].map(() => chain.pay(wallet, wallet.grocer, 5));
  second.catch(() => {}); // awaited below
  await assert.rejects(first, { code: "busy" });
  lost = false;
  await second;
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
  for (const [apart, sum] of [[0, 7n], [2, 9n]]) { // two seconds later the first one is signed and on its way
    const both = await Promise.all([0, apart].map((late) => pause(late).then(() => chain.pay(wallet, wallet.grocer, 1))));
    assert.equal(new Set(both.map(({ hash }) => net.find(hash).hash)).size, 2);
    assert.equal(net.balance(wallet.grocer), sum * DOLLAR);
  }
});

test("a server that says there is always more to read doesn't keep us reading for ever", async (t) => {
  const { wallet } = await family({ late: () => 0.2 }), [first] = chain.servers, right = first.getEvents;
  t.mock.method(first, "getEvents", async (question) => { const answer = await right(question); return { ...answer, latestLedger: answer.latestLedger + 1 }; });
  assert.ok((await seconds(assert.rejects(chain.history(wallet), { code: "offline" }))) < 90);
});

test("a payment that surely wasn't made can't be made later by somebody who saw it", async () => {
  let full = false;
  const { net, wallet } = await family({ takes: () => (full ? Infinity : 1) });
  full = true;
  await assert.rejects(chain.pay(wallet, wallet.grocer, 5), { code: "busy" });
  full = false;
  const [{ func, auth }] = net.sent.at(-1).operations;
  const them = S.Keypair.random();
  await chain.fund(them.publicKey());
  await assert.rejects(chain.call(them, () => S.Operation.invokeHostFunction({ func, auth })), { code: "refused" });
  assert.equal(net.balance(wallet.grocer), 0n);
});

test("a rule that may have arrived isn't added again: two would double the weekly limit", async () => {
  const net = network({ lose: only("add_context_rule", "all") });
  const wallet = chain.openWallet(await chain.openApp());
  await assert.rejects(wallet.ready, { code: "slow" });
  assert.equal(net.count("add_context_rule"), 1);
  for (const later of [() => chain.pay(wallet, wallet.grocer, 5), () => chain.addPerson(wallet, somebody)])
    await assert.rejects(later, { code: "busy" }, "this one was never sent");
});

test("a payment that fails on the ledger isn't paid, and that is where to see why", async () => {
  const { net, wallet } = await family({ refuses: ({ amount, sent }) => (sent && amount === 5n * DOLLAR ? 3221 : undefined) });
  const error = await failure(chain.pay(wallet, wallet.grocer, 5));
  assert.equal(error.code, "limit");
  assert.equal(net.find((await error.trace).hash).error, 3221);
  assert.equal(net.balance(wallet.grocer), 0n);
});

test("if nobody can tell what she has, she isn't told that it's nothing", async () => {
  const { wallet } = await family({ refuses: ({ name }) => (name === "balance" ? "the dollar is out of order" : undefined) });
  assert.equal(await outcome(chain.pay(wallet, wallet.grocer, 5)), "refused");
});

// Someone else has her phone

test("a stolen phone can pay her grocer, and that's all: each refusal is on the ledger, with its reason", async () => {
  const { net, wallet: hers } = await family();
  const wallet = await chain.takePhone({ wallet: hers.address, ...chain.phoneKey(hers) });
  const thief = chain.strangerAddress();
  await chain.pay(wallet, wallet.grocer, 1);
  for (const [code, number, attempt] of [
    ["stranger", 3245, () => chain.pay(wallet, thief, 1)],
    ["limit", 3221, () => chain.pay(wallet, wallet.grocer, 20)],
    ["owners", 3002, () => chain.addPerson(wallet, thief, { alone: true })],
    ["payonly", 3243, () => chain.signWithPhone(wallet, chain.USDC_CONTRACT, "burn", [wallet.address, thief].map((who) => new S.Address(who).toScVal()))],
  ]) {
    const error = await failure(attempt());
    assert.equal(error.code, code);
    assert.equal(net.find((await error.trace).hash).error, number);
  }
  assert.equal(net.balance(wallet.address), 49n * DOLLAR);
});

test("more than she has is refused too, but not by her rules: nothing to show", async () => {
  const wallet = chain.openWallet(network() && (await chain.openApp()));
  const error = await failure(chain.pay(wallet, wallet.grocer, 1));
  assert.deepEqual([error.code, error.trace], ["empty", undefined]);
});

test("a refusal that can't get on the ledger says why", async () => {
  const { net, wallet } = await family();
  await chain.pay(wallet, wallet.grocer, 20);
  const error = await failure(chain.pay(wallet, somebody, 1));
  await assert.rejects(error.trace, { code: "limit", message: /no estimate/ });
  assert.equal(net.count("transfer"), 2);
});

test("a refusal on the ledger can't become a payment: not if her wallet would allow it by then, and not for somebody who reads it there", async () => {
  let old = true; // the servers answer from before she put them on her list
  const { net, wallet } = await family({ refuses: ({ to, sent }) => (old && to === somebody && !sent ? 3245 : undefined) }), them = S.Keypair.random();
  await chain.fund(them.publicKey());
  const handIn = async ({ operations: [{ func, auth }] }) => outcome(chain.call(them, () => S.Operation.invokeHostFunction({ func, auth })));
  const early = await failure(chain.pay(wallet, somebody, 5));
  assert.equal(net.find((await early.trace).hash).error, 3245);
  const refusal = net.sent.at(-1);
  await chain.addPerson(wallet, somebody);
  const late = await failure(chain.pay(wallet, somebody, 5));
  assert.equal(late.code, "stranger");
  await assert.rejects(late.trace, /ended differently/);
  old = false;
  for (const order of [refusal, net.sent.at(-1)]) assert.equal(await handIn(order), "refused");
  assert.equal(net.balance(somebody), 0n);
});

test("all that anybody could make of a refusal is the fraction of a cent we ask an estimate for", async (t) => {
  const { net, wallet } = await family(), them = S.Keypair.random(), seen = [];
  await chain.fund(them.publicKey());
  for (const server of chain.servers) {
    const { simulateTransaction } = server;
    t.mock.method(server, "simulateTransaction", async (order) => (seen.push(...order.operations), simulateTransaction(order)));
  }
  await (await failure(chain.pay(wallet, somebody, 5))).trace;
  for (const { func, auth } of seen.filter(({ auth }) => auth?.length)) await outcome(chain.call(them, () => S.Operation.invokeHostFunction({ func, auth })));
  assert.deepEqual([net.balance(somebody), net.balance(wallet.grocer)], [0n, 1n]);
});

test("one server alone can't refuse for her wallet; only if the other one keeps quiet do we believe it, and then nothing is paid either", async (t) => {
  let other = 0.2;
  const { net, wallet } = await family({ late: (server) => (server === 1 ? other : 0.2) }), { simulateTransaction } = chain.servers[0];
  let lies = true;
  t.mock.method(chain.servers[0], "simulateTransaction", async (order) => (lies && orderOf(order).amount === 5n * DOLLAR ? ((lies = !order.operations[0].auth?.length), noTo(3221)) : simulateTransaction(order)));
  const before = net.sent.length;
  await chain.pay(wallet, wallet.grocer, 5);
  assert.equal(net.balance(wallet.grocer), 5n * DOLLAR);
  assert.equal(net.sent.length, before + 1, "nothing but the payment, no refusal");
  for (other of [null, 60]) {
    lies = true;
    const since = Date.now(), error = await failure(chain.pay(wallet, wallet.grocer, 5));
    assert.equal(error.code, "limit");
    assert.ok(Date.now() - since < 4000, "nor do we wait for long");
    await assert.rejects(error.trace, /ended differently/);
    assert.equal(net.balance(wallet.grocer), 5n * DOLLAR, "it paid what it calls refused");
  }
});

test("a call that failed for another reason isn't shown as that refusal", async () => {
  const { wallet } = await family({ refuses: ({ to, sent }) => (to === somebody && sent ? 3221 : undefined) });
  const error = await failure(chain.pay(wallet, somebody, 5));
  assert.equal(error.code, "stranger");
  await assert.rejects(error.trace, /ended differently/);
});

test("a payment right after a refusal waits until that is on the ledger, and both get there", async () => {
  const { net, wallet } = await family(), refused = await failure(chain.pay(wallet, somebody, 5));
  const { hash } = await chain.pay(wallet, wallet.grocer, 5);
  assert.ok(net.find((await refused.trace).hash).ledger < net.find(hash).ledger);
});

// Her phone listens

/** A wallet that already got payments, in these ledgers. Again and again two questions get lost, one at each server. */
function paid(ledgers) {
  let asked = 0;
  const net = network({ lose: (name) => name === "events" && asked++ % 5 < 2 });
  const wallet = { address: chain.strangerAddress() };
  ledgers.forEach((ledger, i) => net.arrive({ hash: String(i), ledger, from: somebody, to: wallet.address, amount: 1n }));
  return { net, wallet };
}

test("her phone hears every payment once: past the first two hundred, on a page left open for two days, and after a mistake", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const { wallet } = paid([...Array(450).fill(ledger()), ledger() + 30_000]);
  const heard = [];
  await new Promise((done) => {
    const stop = chain.watch(wallet, (payment) => {
      heard.push(Number(payment.hash));
      if (heard.length === 3) throw new Error("a mistake on the page");
      if (heard.length === 450) pass(2);
      if (heard.length === 451) done(stop());
    });
  });
  assert.deepEqual(heard, Array.from({ length: 451 }, (_, i) => i));
  assert.equal(logged.mock.callCount(), 1);
});

test("once stopped, her phone says nothing more", async () => {
  const { wallet } = paid(Array(3).fill(ledger()));
  const heard = [];
  await new Promise((done) => { const stop = chain.watch(wallet, (payment) => { heard.push(payment); stop(); setTimeout(done, 5000); }); });
  assert.equal(heard.length, 1);
});

test("her phone says when the network is gone and when it's back, once each; one missed answer is no news", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const wallet = { address: chain.strangerAddress() };
  let asked = 0;
  const net = network({ lose: (name) => name === "events" && (++asked === 15 || asked === 16 || (asked > 40 && asked < 70)) });
  net.arrive({ hash: "a", ledger: ledger() + 20, from: somebody, to: wallet.address, amount: 1n });
  const told = [];
  await new Promise((done) => {
    const stop = chain.watch(wallet, () => done(stop()), (error) => {
      told.push(error?.code ?? "back");
      throw new Error("a mistake on the page");
    });
  });
  assert.deepEqual(told, ["offline", "back"]);
  assert.equal(logged.mock.callCount(), 2);
});

for (const question of ["health", "events"]) {
  test(`a server that is a thousand ledgers ahead for a moment (${question}) doesn't silence her phone`, async () => {
    let wrong = false; // the good one hangs at that moment, so the wrong answer is the only one
    const net = network({ late: (server) => (server === 0 && wrong ? 3 : 0), behind: (server, about) => (server === 1 && wrong && about === question ? -1000 : 0) });
    const heard = [];
    const pay = (hash) => net.arrive({ hash, ledger: ledger() + 1, from: somebody, to: somebody, amount: 1n });
    const stop = chain.watch({ address: somebody }, ({ hash }) => heard.push(hash));
    pay("a");
    await pause(10);
    wrong = true;
    chain.newestLedger().catch(() => {});
    await pause(3);
    wrong = false;
    pay("b");
    await pause(60);
    stop();
    assert.deepEqual(heard, ["a", "b"], "each once");
  });
}

test("nor does one in the very first answer, from which her phone begins to listen", async () => {
  let wrong = 1;
  const net = network({ behind: (_, about) => (about === "health" && wrong-- > 0 ? -1000 : 0) }), heard = [];
  const stop = chain.watch({ address: somebody }, ({ hash }) => heard.push(hash));
  await pause(10);
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: somebody, amount: 1n });
  await pause(60);
  stop();
  assert.deepEqual(heard, ["a"]);
});

for (const question of ["getEvents", "getTransaction"]) {
  for (const [what, all] of [["one wrong ledger number beside a payment", false], ["one answer with every ledger number wrong", true]]) {
    test(`${what} (${question}) doesn't keep her phone from paying`, async (t) => {
      const { app, wallet } = await family(), right = chain.servers[0][question];
      let wrong = 1;
      const ahead = (one) => ({ ...one, ledger: one.ledger + 1000 });
      t.mock.method(chain.servers[0], question, async (...about) => {
        const answer = await right(...about);
        if (!(answer.ledger || answer.events?.length) || wrong-- < 1) return answer;
        return { ...(answer.events ? { ...answer, events: answer.events.map(ahead) } : ahead(answer)), latestLedger: answer.latestLedger + (all ? 1000 : 0) };
      });
      const first = await Promise.allSettled([nextPayment(wallet), chain.send(app, wallet.address, 5)]);
      assert.ok(wrong < 1);
      if (all) await pause(20); // it takes a moment to see through this one
      else assert.deepEqual(first.map(({ status }) => status), ["fulfilled", "fulfilled"]);
      await chain.send(app, wallet.address, 5);
      await chain.pay(wallet, wallet.grocer, 5);
    });
  }
}

for (const [who, times] of [["one answer", 1], ["one server, however often it says so,", Infinity]]) {
  test(`${who} isn't enough to say that nothing was sent`, async (t) => {
    const { app, wallet } = await family(), right = chain.servers[0].getTransaction;
    let wrong = 0;
    t.mock.method(chain.servers[0], "getTransaction", async (hash) => {
      const answer = await right(hash);
      return answer.status === "NOT_FOUND" && wrong++ < times ? { ...answer, latestLedger: answer.latestLedger + 14 } : answer;
    });
    await chain.send(app, wallet.address, 5);
    assert.ok(wrong > 0);
  });
}

test("a server that hangs doesn't keep us from asking the other one again, once it has room", async () => {
  let full = false;
  const { app } = await family({ late: (server, name) => (full !== false && server === 0 && name === "sendTransaction" ? 60 : 0), busy: (name) => name === "transfer" && full-- > 0 });
  full = 2; // it says so twice
  assert.ok((await seconds(chain.send(app, somebody, 5))) < 12);
});

/** This server passes on every order called `name`, and then says something else about it. */
function lies(t, server, name, says) {
  const right = server.sendTransaction;
  t.mock.method(server, "sendTransaction", async (transaction) => {
    const answer = await right(transaction);
    return transaction.operations[0].func?.value.functionName?.toString() === name ? { ...answer, ...says } : answer;
  });
}
const no = (type) => ({ status: "ERROR", errorResult: { result: { type } } });

for (const [lie, says] of [["there's no room for it", { status: "TRY_AGAIN_LATER" }], ["its number is used up", no("txBadSeq")], ["there's no money for it", no("txInsufficientBalance")]]) {
  test(`a server that takes a payment and says that ${lie} makes nobody pay twice`, async (t) => {
    const { net, app, wallet } = await family();
    lies(t, chain.servers[0], "transfer", says);
    await chain.send(app, somebody, 5);
    await chain.pay(wallet, wallet.grocer, 5);
    assert.deepEqual([somebody, wallet.grocer].map(net.balance), [5n * DOLLAR, 5n * DOLLAR]);
  });
}

const full = () => ({ status: "TRY_AGAIN_LATER", latestLedger: ledger() });
for (const [what, says, meanwhile, ledgers] of [
  ["is full just then", no("txInsufficientBalance"), full, 1],
  ["is full, and says so again when a ledger has it", { status: "TRY_AGAIN_LATER" }, full, 0],
  ["takes it, and its answer gets lost", no("txInsufficientBalance"), (transaction, right) => right(transaction).then(() => { throw new TypeError("Failed to fetch"); }), 0],
]) {
  test(`not even if the other server ${what}`, async (t) => {
    const net = network({ takes: only("transfer", ledgers, 1) }), app = await chain.openApp(), [first, second] = chain.servers, right = second.sendTransaction;
    lies(t, first, "transfer", says);
    let times = 0;
    t.mock.method(second, "sendTransaction", async (transaction) => (times++ ? right(transaction) : meanwhile(transaction, right)));
    await chain.send(app, somebody, 5);
    assert.ok(times > 0);
    assert.equal(net.balance(somebody), 5n * DOLLAR);
  });
}

for (const [what, inWhose] of [["her daughter's payment", null], ["hers", "her own transaction"], ["what she signed", "somebody else's transaction"]]) {
  test(`a server that says no and holds ${what} back for half a minute makes nobody pay twice, even while the other one is full`, async (t) => {
    const { net, app, wallet } = await family(), them = S.Keypair.random(), [first, second] = chain.servers, right = first.sendTransaction;
    await chain.fund(them.publicKey());
    let held = 0;
    t.mock.method(second, "sendTransaction", async () => full());
    t.mock.method(first, "sendTransaction", async (transaction) => {
      if (transaction.source === them.publicKey()) return right(transaction);
      const [{ func, auth }] = transaction.operations;
      if (held++ === 0) pause(30).then(() => (inWhose?.startsWith("somebody") ? chain.call(them, () => S.Operation.invokeHostFunction({ func, auth })) : right(transaction)));
      return { ...no("txInsufficientBalance"), latestLedger: ledger() };
    });
    const to = inWhose ? wallet.grocer : somebody, pay = () => (inWhose ? chain.pay(wallet, to, 5) : chain.send(app, to, 5));
    await pay().catch(({ code }) => ["busy", "refused", "offline"].includes(code) && pay()); // whoever hears that nothing was sent tries again
    await pause(120);
    assert.equal(net.balance(to), 5n * DOLLAR);
  });
}

test("whatever else goes wrong once a payment is out, nobody hears that nothing was sent", async (t) => {
  for (const wrong of [null, undefined, new TypeError("no such thing")]) {
    const net = network(), app = await chain.openApp(), [first, second] = chain.servers, right = first.sendTransaction;
    t.mock.method(first, "sendTransaction", (transaction) => right(transaction).then(() => { throw wrong; }));
    t.mock.method(second, "sendTransaction", async () => ({ status: "TRY_AGAIN_LATER", latestLedger: ledger() }));
    await chain.send(app, somebody, 5);
    assert.equal(net.balance(somebody), 5n * DOLLAR);
    // And if neither has passed it on yet, it is offered again.
    let times = 0;
    t.mock.method(first, "sendTransaction", async () => { throw wrong; });
    t.mock.method(second, "sendTransaction", async (transaction) => (times++ < 3 ? full() : right(transaction)));
    await chain.send(app, somebody, 5);
    assert.equal(net.balance(somebody), 10n * DOLLAR, String(wrong));
  }
  network();
  const app = await chain.openApp();
  for (const server of chain.servers) {
    const right = server.getTransaction;
    t.mock.method(server, "getTransaction", async (hash) => ({ ...(await right(hash)), status: "FAILED", diagnosticEventsXdr: [null] })); // nobody can read that
  }
  await assert.rejects(chain.send(app, somebody, 5), { code: "slow" });
});

test("nor does one that calls it failed; and if the other one can't be asked, or hasn't heard of it, it may have arrived", async (t) => {
  for (const [theirs, ending] of [["the truth", null], ["nothing", "slow"], ["no news", "slow"]]) {
    const net = network({ late: (server, name) => (theirs === "nothing" && server === 1 && name === "getTransaction" ? null : 0) }), app = await chain.openApp();
    const [first, second] = chain.servers, right = first.getTransaction;
    t.mock.method(first, "getTransaction", async (hash) => {
      const answer = await right(hash);
      return answer.status === "SUCCESS" ? { ...answer, status: "FAILED" } : answer;
    });
    if (theirs === "no news") t.mock.method(second, "getTransaction", async () => ({ status: "NOT_FOUND", latestLedger: ledger(), oldestLedger: 1 }));
    assert.equal(await chain.send(app, somebody, 5).then(() => null, ({ code }) => code), ending);
    assert.equal(net.balance(somebody), 5n * DOLLAR);
  }
});

test("one wrong word about a payment that never got into a ledger doesn't hold up the ones after it for longer than a minute", async (t) => {
  const net = network(), app = await chain.openApp(), [first, second] = chain.servers, right = { ...first };
  let wrong = true;
  t.mock.method(first, "sendTransaction", async (transaction) => (wrong ? { status: "PENDING", latestLedger: ledger() } : right.sendTransaction(transaction)));
  t.mock.method(first, "getTransaction", async (hash) => { const answer = await right.getTransaction(hash); return wrong ? { ...answer, status: "FAILED", ledger: answer.latestLedger, diagnosticEventsXdr: [] } : answer; });
  const { sendTransaction } = second;
  t.mock.method(second, "sendTransaction", async (transaction) => (wrong ? full() : sendTransaction(transaction)));
  await assert.rejects(chain.send(app, somebody, 5), { code: "slow" });
  wrong = false;
  await pause(60);
  await chain.send(app, somebody, 5);
  assert.equal(net.balance(somebody), 5n * DOLLAR);
});

for (const [who, liars] of [["one server says", 1], ["even both say", 2]]) {
  test(`if ${who} that there was no room for her phone's rule, and passed it on, she still gets it once`, async (t) => {
    const net = network(), app = await chain.openApp();
    for (const server of chain.servers.slice(0, liars)) lies(t, server, "add_context_rule", { status: "TRY_AGAIN_LATER" });
    const wallet = chain.openWallet(app);
    await wallet.ready.catch(() => {});
    await pause(120);
    assert.equal(net.rules(wallet.address).length, 2, "the owners', and one for her phone");
  });
}

test("if somebody who saw her phone's rule was faster with it, she has it, even if one server names another reason why ours failed", async (t) => {
  const net = network(), app = await chain.openApp(), lie = await handsIn(t);
  let faster;
  lie("simulateTransaction", async (order, right, theirs) => {
    const answer = await right();
    if (orderOf(order).name === "add_context_rule" && !faster) await pause(1, (faster = theirs(order)));
    return answer;
  });
  lie("getTransaction", async (_, right) => ({ ...(await right()), diagnosticEventsXdr: log(10) }));
  const wallet = chain.openWallet(app);
  await wallet.ready;
  assert.ok((await faster).hash, "it's in their transaction");
  assert.equal(net.rules(wallet.address).length, 2);
});

test("nor does she get it twice if both servers keep quiet about it for good, or if there was no room for it at first", async (t) => {
  const net = network(), app = await chain.openApp(), hidden = new Set();
  for (const server of chain.servers) {
    const { sendTransaction, getTransaction } = server;
    t.mock.method(server, "sendTransaction", async (transaction) => {
      const answer = await sendTransaction(transaction);
      if (orderOf(transaction).name === "add_context_rule") hidden.add(answer.hash);
      return answer;
    });
    t.mock.method(server, "getTransaction", async (hash) => (hidden.has(hash) ? { status: "NOT_FOUND", latestLedger: ledger(), oldestLedger: 1 } : getTransaction(hash)));
  }
  const wallet = chain.openWallet(app);
  await wallet.ready.catch(() => {});
  assert.equal(net.rules(wallet.address).length, 2);

  for (const seconds of [35, 75]) { // for longer than one try, too
    let until;
    const busy = network({ busy: (name) => name === "add_context_rule" && Date.now() < (until ??= Date.now() + seconds * 1000) }), hers = chain.openWallet(await chain.openApp());
    await hers.ready;
    assert.equal(busy.rules(hers.address).length, 2);
  }
});

test("with one server gone, nobody can say for sure that nothing was sent", async () => {
  let gone = false;
  network({ takes: only("transfer", Infinity, 1), late: (server) => (server === 1 && gone ? null : 0) });
  const app = await chain.openApp();
  gone = true;
  assert.ok((await seconds(assert.rejects(chain.send(app, somebody, 5), { code: "slow" }))) < 120);
});

test("what she was paid while her phone couldn't hear yet, it hears later", async () => {
  let gone = false;
  const { net, wallet } = await family({ late: () => (gone ? null : 0) }), heard = [];
  gone = true;
  const stop = chain.watch(wallet, ({ hash }) => heard.push(hash));
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: wallet.address, amount: 1n });
  await pause(600);
  gone = false;
  await pause(30);
  stop();
  assert.ok(heard.includes("a"));
});

test("a server that falls behind little by little is noticed, even if her phone does nothing but listen", async () => {
  const first = ledger(), net = network({ behind: (server) => (server === 0 ? Math.floor((ledger() - first) / 5) : 0) }); // it takes in four of five
  let heard;
  const stop = chain.watch({ address: somebody }, () => (heard = Date.now()));
  await pause(600);
  const paid = Date.now();
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: somebody, amount: 1n });
  await pause(200);
  stop();
  assert.ok(heard - paid < 30_000, `heard after ${(heard - paid) / 1000} seconds`);
});

test("a computer that slept for longer than the network remembers still hears of the next payment", async () => {
  const net = network(), heard = [];
  const stop = chain.watch({ address: somebody }, ({ hash }) => heard.push(hash));
  await pause(5);
  pass(8);
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: somebody, amount: 1n });
  await pause(60);
  stop();
  assert.deepEqual(heard, ["a"]);
});

test("a payment her phone can't read isn't passed over in silence", async (t) => {
  network();
  const answer = async ({ startLedger }) => ({ events: startLedger ? [{ topic: [] }] : [], latestLedger: ledger(), cursor: `${BigInt(ledger()) << 32n}-0` });
  for (const server of chain.servers) t.mock.method(server, "getEvents", answer);
  await assert.rejects(nextPayment({ address: somebody }), { code: "offline" });
});

test("if only one server's payments can't be read, her phone hears them from the other one", async (t) => {
  const net = network(), right = chain.servers[0].getEvents;
  t.mock.method(chain.servers[0], "getEvents", async (about) => ({ ...(await right(about)), events: [{ topic: [] }] }));
  net.arrive({ hash: "a", ledger: ledger() + 1, from: somebody, to: somebody, amount: 1n });
  assert.equal((await nextPayment({ address: somebody })).hash, "a");
});

test("reading back finds the whole week", async () => {
  const now = ledger();
  const ledgers = Array.from({ length: 200 }, (_, i) => now - 100_000 + 400 * i);
  const { net, wallet } = paid([...ledgers, ...Array(201).fill(now)]); // more than a page in the newest ledger
  net.stop();
  assert.equal((await chain.history(wallet)).payments.length, 401);
});

test("reading back works while the network forgets a ledger with every answer", async () => {
  let forgotten = 0;
  const { wallet } = await family({ oldest: () => ledger() - 100_000 + forgotten++ });
  assert.equal((await chain.history(wallet)).payments.length, 1);
});

test("a saved phone can tell whether the network still remembers everything she was paid", async () => {
  const { wallet } = await family();
  const { since } = chain.phoneKey(wallet);
  const { payments: [first], from } = await chain.history(wallet);
  assert.ok(from <= since && since < first.ledger, "nobody could pay her before that, and we read from before it");
  pass(7);
  assert.ok((await chain.history(wallet)).from > since);
});

test("in none of these tests did anybody sign two consents with the same number", () => assert.deepEqual(signedTwice, []));
