/**
 * What the page needs from a network. chain.js (Stellar test network) and chain-sim.js
 * (nothing leaves the page) export the same names:
 *
 *   simulated                        boolean
 *   WEEKLY_LIMIT                     dollars her phone can spend in a week
 *   openApp()                        → Promise<App>      a throwaway account with test dollars; plays the shared money app
 *   openWallet(app)                  → Wallet            her wallet: the address at once, `open` when dollars can be sent
 *                                                        there (about five seconds), `ready` when her phone can pay (ten);
 *                                                        if one of them fails, only a new wallet helps
 *   strangerAddress()                → string            an address nobody uses, for whoever only receives
 *   stampedAddress(wallet, stamp)    → string            the W… address for one payment
 *   send(app, to, dollars)           → Promise<Receipt>  the app pays a C… or W… address; resolves when the network has it
 *   watch(wallet, onPayment, onTrouble?) → stop()        her phone: every payment once, in ledger order, whoever sent it
 *   pay(wallet, to, dollars)         → Promise<Receipt>  her phone pays; her wallet's rule on the network decides
 *   addPerson(wallet, person, { alone }) → Promise<Receipt>  someone new for her list; takes both owners, so `alone` is refused
 *   phoneKey(wallet)                 → object            what the saved phone.json needs besides the seal and the address
 *
 * @typedef {{ address: string }} App
 * @typedef {{ address: string, grocer: string, open: Promise<void>, ready: Promise<void> }} Wallet
 * @typedef {{ hash: string | null, link: string | null }} Receipt  (both null: somebody else handed in what she signed)
 * @typedef {Receipt & { from: string, to: string, id?: bigint, amount: bigint, ledger: number }} Payment
 */

/**
 * What went wrong, in one word:
 *   "offline", "busy"   nothing happened, so it is safe to try again
 *   "slow"              it was sent, and then no answer: it may still arrive. If her phone tries the same payment
 *                       again within an hour, we first find out about that one, so she doesn't pay twice
 *   "refused"           the network said no
 *   "empty"             not enough money
 * and, from her wallet's own rules:
 *   "stranger"          not on her list
 *   "limit"             too much for one week
 *   "owners"            someone new takes her lock and Elif's key together
 *   "payonly"           her phone's key can pay, nothing else
 * Those four may have `trace`: Promise<Receipt> of the refused call, on the ledger as failed. It fails if there is none.
 */
export class ChainError extends Error {
  constructor(code, message = code, options) {
    super(message, options);
    this.name = "ChainError";
    this.code = code;
  }
}

/** USDC has 7 decimals. */
export const units = (dollars) => BigInt(Math.round(dollars * 1e7));
export const dollars = (amount) => Number(amount) / 1e7;

/** Keeps both ends: from stamp to stamp only the end of a W… address changes. */
export const short = (address, head = 4, tail = 6) => `${address.slice(0, head)}…${address.slice(-tail)}`;
