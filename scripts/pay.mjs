// Pays an address from the page, for whoever has no Stellar wallet at hand.
//
//   node scripts/pay.mjs W…          the page shows the address under "Pay from any Stellar tool"; this sends $5
//   node scripts/pay.mjs W… 0.50     or any amount up to $100
//
// The money comes from an account that opens now, so the page has never heard of it. If the drawing lights up,
// it was the number in the address.
import "./plain-errors.mjs";
import * as chain from "../public/chain.js";

const { StrKey } = globalThis.StellarSdk; // chain.js brings it
const [, , to = "", amount = "5"] = process.argv;
if (!StrKey.isValidMuxedContract(to) && !StrKey.isValidContract(to)) {
  console.error(to ? "That isn't a whole W… or C… address. Copy it again from the page." : "usage: node scripts/pay.mjs W… [dollars]");
  process.exit(2);
}
const dollars = /^\d+(\.\d{1,7})?$/.test(amount) ? Number(amount) : 0;
if (!(dollars > 0 && dollars <= 100)) {
  console.error("An amount is a number above 0 and up to 100, such as 5 or 0.50.");
  process.exit(2);
}

console.log("Opening an account with test dollars: about fifteen seconds.");
const app = await chain.openApp();
const { hash, link } = await chain.send(app, to, dollars);
console.log(`$${dollars} is hers.\nfrom  ${app.address}\nto    ${to}\n${hash}\n${link}`);
