// Plays the page's whole story on the Stellar test network with the page's own code, and checks every answer.
//   node scripts/scene.mjs [phone.json]      also saves what the page would save, for verify.mjs and rob.mjs
import "./plain-errors.mjs";
import { writeFile } from "node:fs/promises";
import * as chain from "../public/chain.js";
import { readInvite, writeInvite } from "../public/invite.js";
import { createPhone, makeSeal, newStamp } from "../public/stamp.js";

const drawing = [[[60, 90, 140, 180, 170, 120, 70, 60], [90, 50, 40, 80, 150, 180, 150, 90]], [[95, 96], [95, 97]], [[145, 146], [95, 97]], [[95, 120, 145], [130, 142, 128]]];
const seal = await makeSeal(drawing);
const phone = createPhone(seal);
const started = Date.now();
const seconds = (since) => ((Date.now() - since) / 1000).toFixed(1).padStart(4) + " s";
let ok = true;
const report = (good, name, answer, time, hash) => {
  ok &&= good;
  console.log(`${good ? "ok  " : "FAIL"} ${name.padEnd(34)} ${answer.padEnd(9)} ${time}   ${hash ?? ""}`);
};

const ownPhone = chain.openApp(); // Elif on a phone of her own, for the last payment
const app = await chain.openApp();
console.log(`     money app ready ${seconds(started)}`);
const wallet = chain.openWallet(app);
wallet.ready.then(() => console.log(`     her wallet and its rule ready ${seconds(started)}   ${wallet.address}`));

const arrived = [];
let wake = () => {};
const someone = () => new Promise((done) => (wake = done));
const stop = chain.watch(wallet, (payment) => { arrived.push(payment); wake(); }, (error) => console.log(error ? `     trouble: ${error.message}` : "     the network is back"));

/** Money in: the same app pays five times, and only the stamp differs. Then Elif pays from her own phone. */
async function moneyIn() {
  const [mine, next] = [await newStamp(seal), await newStamp(seal)];
  const plan = [
    ["1 cent, Elif's stamp", mine, 0.01, "small"],
    ["$5 from Elif", mine, 5, "lit"],
    ["$5, a copied address", mine, 5, "copy"],
    ["$5 from Elif again", next, 5, "lit"],
    ["$5, no stamp", null, 5, "unknown"],
  ];
  const invite = readInvite(writeInvite({ wallet: wallet.address, seal, strokes: drawing }));
  plan.push(["$5 from Elif's own phone", await newStamp(invite.seal), 5, "lit", await ownPhone, { address: invite.wallet }]);
  for (const [name, stamp, amount, expected, payer = app, to = wallet] of plan) {
    const pressed = Date.now();
    const count = arrived.length;
    const sending = chain.send(payer, stamp === null ? to.address : chain.stampedAddress(to, stamp), amount);
    while (arrived.length === count) await someone();
    const seen = seconds(pressed);
    const payment = arrived[count];
    const verdict = await phone.receive(payment);
    const receipt = await sending;
    const matches = receipt.hash === payment.hash && payment.id === (stamp ?? undefined) && payment.from === payer.address;
    report(verdict === expected && matches, name, verdict, seen, payment.hash);
  }
}

/** Money out: her phone pays the grocer, a thief tries it, then both owners add someone. */
async function moneyOut() {
  await wallet.ready;
  while (!arrived.some((payment) => payment.amount === 50_000_000n)) await pause(300);
  const [thief, baker] = [chain.strangerAddress(), chain.strangerAddress()];
  const attempts = [
    ["her phone pays the grocer $5", () => chain.pay(wallet, wallet.grocer, 5), "paid"],
    ["a thief sends themself $5", () => chain.pay(wallet, thief, 5), "stranger"],
    ["a thief pays the grocer $16 more", () => chain.pay(wallet, wallet.grocer, 16), "limit"],
    ["a thief adds themselves", () => chain.addPerson(wallet, thief, { alone: true }), "owners"],
    ["her lock and Elif add the baker", () => chain.addPerson(wallet, baker), "paid"],
    ["her phone pays the baker $1", () => chain.pay(wallet, baker, 1), "paid"],
  ];
  const traces = [];
  for (const [name, attempt, expected] of attempts) {
    const pressed = Date.now();
    const { answer, detail, trace } = await attempt().then(({ hash }) => ({ answer: "paid", detail: hash }), (error) => ({ answer: error.code, detail: error.message, trace: error.trace }));
    report(answer === expected, name, answer, seconds(pressed), detail);
    if (trace) traces.push([name, trace]);
  }
  for (const [name, trace] of traces) {
    // chain.js only gives us the hash if the ledger says it failed for that very reason.
    const { hash, message } = await trace.catch((error) => error);
    report(Boolean(hash), "  refused on the ledger too", hash ? "failed" : "no trace", " ".repeat(6), `${hash ?? message}   (${name})`);
  }
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

await Promise.all([moneyIn(), moneyOut()]);
stop();
if (process.argv[2]) {
  const saved = { network: "testnet", wallet: wallet.address, seal: Buffer.from(seal).toString("hex"), ...chain.phoneKey(wallet) };
  await writeFile(process.argv[2], JSON.stringify(saved, null, 2), { mode: 0o600 });
}
console.log(ok ? `all as expected, ${seconds(started).trim()}` : "NOT as expected");
process.exit(ok ? 0 : 1);
