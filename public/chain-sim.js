// The same functions as chain.js, but nothing leaves the page: for design work, tests and no connection.
// ?fail=offline, busy, slow or silent makes the first payment go wrong, to see how the page copes.
import { ChainError, units } from "./chain-common.js";
import { randomBytes } from "./stamp.js";

export const simulated = true;
export const WEEKLY_LIMIT = 20;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const letters = (n) => Array.from(randomBytes(n), (b) => LETTERS[b % 32]).join("");
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const about = (ms) => ms * (0.9 + Math.random() * 0.2);
const receipt = () => ({ hash: Array.from(randomBytes(32), (b) => b.toString(16).padStart(2, "0")).join(""), link: null });

const phones = new Map(); // wallet address → her phone's callbacks
const stamps = new Map(); // W… address → { wallet, id }
const books = new Map(); // wallet address → the people she can pay, the dollars spent this week and the dollars left
let failure = new URLSearchParams(globalThis.location?.search ?? "").get("fail");
let ledger = 1_000_000;

export async function openApp() {
  await pause(about(6000));
  return { address: "G" + letters(55) };
}

export const strangerAddress = () => "C" + letters(55);

export function openWallet() {
  const wallet = { address: strangerAddress(), grocer: strangerAddress(), open: pause(about(5000)), ready: pause(about(10_000)) };
  books.set(wallet.address, { people: new Set([wallet.grocer]), spent: 0, left: 0 });
  return wallet;
}

export function stampedAddress(wallet, stamp) {
  const known = [...stamps].find(([, s]) => s.wallet === wallet.address && s.id === stamp);
  if (known) return known[0];
  const address = "W" + wallet.address.slice(1, 53) + letters(16);
  stamps.set(address, { wallet: wallet.address, id: stamp });
  return address;
}

export async function send(app, to, dollars) {
  const now = failure;
  failure = null;
  if (now === "offline" || now === "busy") {
    await pause(600);
    throw new ChainError(now);
  }
  await pause(now === "slow" ? 14_000 : about(3000)); // so that the light comes on as soon as on the test network
  const target = stamps.get(to) ?? { wallet: to, id: undefined };
  const sent = receipt();
  const payment = { ...sent, from: app.address, to: target.wallet, id: target.id, amount: units(dollars), ledger: ++ledger };
  const phone = phones.get(target.wallet), book = books.get(target.wallet);
  if (book) book.left += dollars;
  if (now === "silent") {
    phone?.onTrouble(new ChainError("offline"));
    await pause(1000);
    pause(8000).then(() => phone?.onTrouble(null)).then(() => phone?.onPayment(payment));
  } else phone?.onPayment(payment);
  return sent;
}

const refuse = (code) => Object.assign(new ChainError(code), { trace: pause(about(4500)).then(receipt) });

export async function pay(wallet, to, dollars) {
  await wallet.ready;
  await pause(about(900));
  const book = books.get(wallet.address);
  if (!book.people.has(to)) throw refuse("stranger");
  if (book.spent + dollars > WEEKLY_LIMIT) throw refuse("limit");
  if (dollars > book.left) throw new ChainError("empty"); // her rules come first, as on the network
  book.spent += dollars;
  book.left -= dollars;
  await pause(about(3600));
  return receipt();
}

export async function addPerson(wallet, person, { alone = false } = {}) {
  await wallet.ready;
  await pause(about(900));
  if (alone) throw refuse("owners");
  books.get(wallet.address).people.add(person);
  await pause(about(3600));
  return receipt();
}

export const phoneKey = (wallet) => ({ grocer: wallet.grocer });

export function watch(wallet, onPayment, onTrouble = () => {}) {
  phones.set(wallet.address, { onPayment, onTrouble });
  return () => phones.delete(wallet.address);
}
