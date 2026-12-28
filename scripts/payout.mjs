// Would the light work for people who are paid with Stellar's own payout tool?
//
//   node scripts/payout.mjs
//
// The Stellar Disbursement Platform (release 7.2.0) can open a contract wallet for each recipient. This opens one the
// same way, from the same code, and pays it three times: as the tool pays today, with Elif's stamp, and with a copy.
// The payer here is our test account: the tool itself does not accept W… addresses yet.
//   https://github.com/stellar/stellar-disbursement-platform-backend/tree/7.2.0/contracts/smart-wallet
import "./plain-errors.mjs";
import * as chain from "../public/chain.js";
import { createPhone, makeSeal, newStamp } from "../public/stamp.js";
import { walletAddress } from "../public/wallet.js";

const S = globalThis.StellarSdk;
const RECIPIENT_WALLET_CODE = "9b784817dff1620a3e2b223fe1eb8dac56e18980dea9726f692847ccbbd3a853"; // the tool's default
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** A recipient's wallet: `admin` is whoever pays people out, the passkey is the recipient's own. */
async function openRecipientWallet() {
  const admin = S.Keypair.random();
  await chain.fund(admin.publicKey());
  const passkey = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", passkey.publicKey));
  const salt = S.hash(publicKey);
  const payer = new S.Address(admin.publicKey());
  const open = {
    address: payer,
    wasmHash: Uint8Array.from(RECIPIENT_WALLET_CODE.match(/../g), (pair) => parseInt(pair, 16)),
    salt,
    constructorArgs: [payer.toScVal(), S.nativeToScVal(publicKey, { type: "bytes" })],
  };
  await chain.call(admin, () => S.Operation.createCustomContract(open));
  return { address: walletAddress(admin.publicKey(), salt) };
}

const [app, wallet, seal] = await Promise.all([chain.openApp(), openRecipientWallet(), makeSeal([[[60, 140, 90], [90, 40, 180]]])]);
console.log(`recipient's wallet  ${wallet.address}\n`);

const phone = createPhone(seal);
const arrived = [];
const stop = chain.watch(wallet, (payment) => arrived.push(payment));
const stamped = chain.stampedAddress(wallet, await newStamp(seal));

let ok = true;
for (const [name, to, expected] of [
  ["$5, as the tool pays today", wallet.address, "unknown"],
  ["$5, with Elif's stamp", stamped, "lit"],
  ["$5, the same address again", stamped, "copy"],
]) {
  const { hash } = await chain.send(app, to, 5);
  let payment;
  for (let i = 0; i < 40 && !(payment = arrived.find((p) => p.hash === hash)); i++) await pause(300);
  const verdict = payment ? await phone.receive(payment) : "never arrived";
  ok &&= verdict === expected;
  console.log(`${verdict === expected ? "ok  " : "FAIL"} ${name.padEnd(28)} ${verdict === "lit" ? "lights up " : "stays dark"} ${hash}`);
}
stop();
console.log(ok ? "\nSame wallet, same payer, same amount. Only the number in the address changed." : "\nSomething did not match.");
process.exit(ok ? 0 : 1);
