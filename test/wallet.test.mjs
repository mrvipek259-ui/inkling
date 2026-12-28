import test from "node:test";
import assert from "node:assert/strict";
import { walletAddress, digest, paymentCall, openOperation } from "../public/wallet.js";

const { StellarSdk } = globalThis; // wallet.js brings it
const { Keypair, Networks, xdr } = StellarSdk;
const hex = (text) => Uint8Array.from(text.match(/../g), (pair) => parseInt(pair, 16));

// Two transactions the test network accepted on December 25, 2026 (afdbff79…, 68c7c202…).
const OPENER = "GBCYDXCZ5MKX7XIVEJXKFKXLEAGFP5D7GTIRTUP27RZXG4NPJ4GNUYVY";
const SALT = hex("8f7ac42e5c2005c18d767cb681d423d099123778c455f51583964834ce67e504");
const WALLET = "CDDAWZM6TLKUGZUU3POVRUDZYU527LA5TR7QL3EHQ4HZ4FKGBCQE44LS";
const CONSENT =
  "AAAAAgAAAAHGC2WemtVDZpTb3VjQecU7r6wdnH8F7IeHD54VRgigTgT9FYf5JBw7AGI4RgAAABEAAAABAAAAAgAAAA8AAAAQY29udGV4dF9ydWxlX2lkcwAAABAAAAABAAAAAQAAAAMAAAABAAAADwAAAAdzaWduZXJzAAAAABEAAAABAAAAAQAAABAAAAABAAAAAwAAAA8AAAAIRXh0ZXJuYWwAAAASAAAAAQFZsEG5EBfH3CABJRbkjV+C5BpOH9BsJvPJKxC0TfqDAAAADQAAACCcGeo9WXsuGe6weZga6vQZsRBcDdvitDIFYbwt5/Y6awAAAA0AAABAu+oY0SkzPAht+nlN+hxyegVhq/MyndRW2S3b9fbK5znx0kGSUwDxFamxa2lHcr9iyfLQoD1RBLD9FEvgqgAwBwAAAAAAAAABUEXNXsBymnaP1a0CUFhS308Cjc6DDlrFIgm6SEg7LwEAAAAIdHJhbnNmZXIAAAADAAAAEgAAAAHGC2WemtVDZpTb3VjQecU7r6wdnH8F7IeHD54VRgigTgAAABIAAAABdr9KDVcuJwvEkGqmIre5nqNvp+9WanRoW2+c0p4dlIwAAAAKAAAAAAAAAAAAAAAAAvrwgAAAAAA=";

/** The parts of a signed consent the wallet looks at. */
function open(entry) {
  const credentials = entry.credentials.addressV2;
  const { context_rule_ids: rules, signers } = StellarSdk.scValToNative(credentials.signature);
  const [[key, signature]] = [...(signers instanceof Map ? signers : Object.entries(signers))];
  return { credentials, rules, key, signature };
}
const payload = (entry) => StellarSdk.hash(StellarSdk.buildAuthorizationEntryPreimage(entry, entry.credentials.addressV2.signatureExpirationLedger, Networks.TESTNET).toXDR());

test("the address we work out is the one the network gave the wallet", () => {
  assert.equal(walletAddress(OPENER, SALT), WALLET);
});

test("another salt or another opener gives another address", () => {
  const salt = Uint8Array.from(SALT);
  salt[31] ^= 1;
  assert.notEqual(walletAddress(OPENER, salt), WALLET);
  assert.notEqual(walletAddress(Keypair.random().publicKey(), SALT), WALLET);
});

test("our digest is the one behind a signature the network accepted", () => {
  const entry = xdr.SorobanAuthorizationEntry.fromXDR(CONSENT, "base64");
  const { rules, signature } = open(entry);
  assert.deepEqual(rules, [1]);
  const key = new Keypair({ type: "ed25519", publicKey: hex("9c19ea3d597b2e19eeb079981aeaf419b1105c0ddbe2b4320561bc2de7f63a6b") });
  assert.ok(key.verify(digest(WALLET, payload(entry), 1), signature));
  assert.ok(!key.verify(digest(WALLET, payload(entry), 0), signature), "the same signature must not count under another rule");
  assert.ok(!key.verify(digest(walletAddress(OPENER, hex("00".repeat(32))), payload(entry), 1), signature), "nor for another wallet");
});

test("a payment is signed by the everyday key alone, for that amount and that person", async () => {
  const everyday = Keypair.random();
  const token = StellarSdk.StrKey.encodeContract(hex("11".repeat(32)));
  const grocer = StellarSdk.StrKey.encodeContract(hex("22".repeat(32)));
  const operation = await paymentCall({ wallet: WALLET, everyday, token, to: grocer, amount: 50_000_000n, lastLedger: 1000, nonce: 7n });
  const [entry] = operation.body.invokeHostFunctionOp.auth;
  const { credentials, rules, signature } = open(entry);
  assert.equal(credentials.nonce, 7n);
  assert.deepEqual(rules, [1]);
  assert.ok(everyday.verify(digest(WALLET, payload(entry), 1), signature));
  const call = entry.rootInvocation.function.contractFn;
  assert.deepEqual(call.args.map(StellarSdk.scValToNative), [WALLET, grocer, 50_000_000n]);
});

test("the wallet opens with both owners and no other rule", () => {
  const owners = [Keypair.random(), Keypair.random()];
  const { createContractV2 } = openOperation(OPENER, SALT, owners).body.invokeHostFunctionOp.hostFunction;
  const [signers, policies] = createContractV2.constructorArgs.map(StellarSdk.scValToNative);
  assert.equal(signers.length, 2);
  assert.equal(Object.keys(policies).length, 0);
});
