// Decides again which payments light her drawing, from what the public ledger says and nothing we say.
//
//   node scripts/verify.mjs phone.json      phone.json comes from the page: "Save phone.json"
//
// The file gives her wallet's address and the seal only the two phones know. The payments come from the network, all of
// them, whoever sent them. Then it runs the same few lines the page runs: public/stamp.js. The network remembers about a
// week. In an older wallet a stamp may have been used before that, and then this says so instead of guessing.
import { history } from "../public/chain.js";
import { createPhone, fits } from "../public/stamp.js";
import { savedPhone } from "./saved-phone.mjs";

const { wallet, seal: hex, since } = await savedPhone("wallet", "seal");
const seal = Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));

const phone = createPhone(seal);
const { payments, from } = await history({ address: wallet });
const whole = since >= from; // no payment came before the ones we see
const words = {
  lit: whole ? "lights up    right stamp, first use" : "can't tell   right stamp, but the network may have forgotten its first use",
  copy: "stays dark   right stamp, already used",
  small: `stays dark   under $0.50${whole ? ", stamp not used up" : ""}`,
  unknown: "stays dark   no stamp, or not one of Elif's",
};
console.log(`her wallet  ${wallet}\n`);
for (const payment of payments) {
  const verdict = await phone.receive(payment);
  const dollars = (Number(payment.amount) / 1e7).toFixed(2);
  const elifs = payment.id !== undefined && (await fits(seal, payment.id));
  console.log(`$${dollars.padStart(6)}  ${words[verdict]}`);
  console.log(`         from ${payment.from}`);
  console.log(`         number in the address: ${payment.id ?? "none"}${elifs ? " (made from her drawing and their secret)" : ""}`);
  console.log(`         ${payment.link}\n`);
}
const senders = new Set(payments.map((payment) => payment.from)).size;
console.log(`${payments.length} payments, ${senders} sender${senders === 1 ? "" : "s"}. The sender's address did not decide anything here; the stamp did.`);
