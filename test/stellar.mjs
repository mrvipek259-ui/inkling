// A small Stellar in memory, for trying chain.js on a network that misbehaves. Nothing leaves this computer.
//
// It decides the way the test network does, as far as we lean on it: signatures, sequence numbers, ledger bounds, what
// an account needs to get dollars, the rules of her wallet, which events a question covers. The error numbers are the
// ones her real wallet gave us. Every contract call costs the same here. What the real network says: node scripts/scene.mjs
import * as chain from "../public/chain.js";
import { units } from "../public/chain-common.js";
import { digest, walletAddress } from "../public/wallet.js";

const S = globalThis.StellarSdk; // chain.js brings it
const { xdr } = S;

// Nobody waits for real: once everybody waits, the clock jumps to whoever is next.
const soon = globalThis.setTimeout;
const waiting = new Set();
let clock = 1_800_000_000_000;
let patience = Infinity; // how many more jumps, before we say that somebody waits for ever
Date.now = () => clock;
globalThis.setTimeout = (task, ms = 0) => {
  const one = { task, until: clock + ms };
  waiting.add(one);
  soon(next, 0);
  return one;
};
globalThis.clearTimeout = (one) => waiting.delete(one);
function next() {
  const [one] = [...waiting].sort((a, b) => a.until - b.until);
  if (!waiting.delete(one)) return;
  if (--patience < 0) throw new Error("somebody waits for ever");
  clock = Math.max(clock, one.until);
  one.task();
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
AbortSignal.timeout = (ms) => {
  const limit = new AbortController();
  setTimeout(() => limit.abort(new Error("timeout")), ms);
  return limit.signal;
};
/** An answer that takes `seconds`, for someone who stops listening at `signal`. */
const slowly = (answer, seconds, signal) =>
  new Promise((done, stop) => {
    signal.addEventListener("abort", () => stop(signal.reason));
    answer.catch(() => {}); // it's heard below, only later
    pause(1000 * seconds).then(() => done(answer));
  });
export const pass = (days) => (clock += days * 24 * 60 * 60 * 1000);
export const ledger = () => Math.floor(clock / 5000);

// Where the test network keeps the signature check, and the two policies behind her phone's rule.
const SIGNATURE_CHECK = "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4";
const SPENDING_LIMIT = "CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5";
const RECIPIENT_LIST = "CALOASHIS6YLPDSCMUZHLEAD6O6HTKQL7Q5U337USGJCI3NKCJMMVFVQ";
const REMEMBERED = 120_960; // ledgers, about a week
const USED = "a consent counts once";
const HOUR = 720, HALF_A_YEAR = 3_110_400; // ledgers: how long the network remembers a used consent at least, and the longest it takes one for

const RESOURCES = "90000"; // what a contract call pays for reading and writing, in stroops
const GIFT = 10_000; // lumens from the faucet
// What the test dollars cost on the exchange, in lumens: straight, more than anybody has; by way of another asset, less.
const OFFERS = [
  { source_amount: "20000.0000000", path: [] },
  { source_amount: "210.0000000", path: [{ asset_type: "credit_alphanum4", asset_code: "EURC", asset_issuer: chain.USDC.getIssuer() }] },
];

const text = (scAddress) => S.Address.fromScAddress(scAddress).toString();
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const balance = (books, who) => books.dollars.get(who) ?? 0n;

function move(books, from, to, amount) {
  if (from) books.dollars.set(from, balance(books, from) - amount);
  books.dollars.set(to, balance(books, to) + amount);
}

/** A W… address is a C… address and a number. */
function open(address) {
  if (!address.startsWith("W")) return { to: address };
  const bytes = S.StrKey.decodeMuxedContract(address);
  return { to: S.StrKey.encodeContract(bytes.slice(0, 32)), id: new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(32) };
}

/** The network takes no map whose keys are out of order, however deep it lies. */
function tidy({ type, value }) {
  if (type === "scvVec") return value.every(tidy);
  if (type !== "scvMap") return true;
  const names = value.map(({ key }) => (key.type === "scvSymbol" ? String(key.value) : key.toXDR("hex")));
  return names.every((name, i) => i === 0 || names[i - 1] < name) && value.every(({ key, val }) => tidy(key) && tidy(val));
}

const signed = new Map(); // the number of every consent we were shown → its last ledger
export const signedTwice = []; // whoever has two consents with one number can use the second when the network has forgotten the first
function look({ operations }) {
  for (const { credentials } of operations.flatMap(({ auth }) => auth ?? [])) {
    const { nonce, signatureExpirationLedger: until } = credentials.addressV2;
    if ((signed.get(nonce) ?? until) !== until) signedTwice.push(nonce);
    signed.set(nonce, until);
  }
}

/** Whoever may sign, by public key. Another contract than this one would let anybody in, or nobody. */
const keysOf = (signers) =>
  S.scValToNative(signers).map(([kind, check, publicKey]) => {
    if (kind !== "External" || check !== SIGNATURE_CHECK) throw "nobody there checks signatures";
    return hex(publicKey);
  });

const remembers = ({ nonces }, nonce, at) => nonces.get(nonce) >= at;

/** Does her wallet agree to this call? Returns what agreeing changes, or throws the contract error's number. */
function consent(books, who, call, auth, at) {
  const wallet = books.wallets.get(who);
  const entry = auth?.find(({ credentials }) => text(credentials.addressV2.address) === who);
  if (!wallet || !entry) throw "nobody agreed to this";
  const { nonce, signatureExpirationLedger: until, signature } = entry.credentials.addressV2;
  if (entry.rootInvocation.function.contractFn.toXDR("base64") !== call.toXDR("base64")) throw "agreed to another call";

  if (!tidy(signature)) throw "a map is out of order";
  const [[{ value: id }], signers] = signature.value.map((field) => field.val.value);
  const payload = S.hash(S.buildAuthorizationEntryPreimage(entry, until, S.Networks.TESTNET).toXDR());
  const signed = signers.map(({ key, val }) => {
    const [, check, publicKey] = S.scValToNative(key);
    if (check !== SIGNATURE_CHECK) throw "nobody there checks signatures";
    if (!new S.Keypair({ type: "ed25519", publicKey }).verify(digest(who, payload, id), S.scValToNative(val))) throw "bad signature";
    return hex(publicKey);
  });
  const rule = wallet.rules[id];
  if (!rule) throw 3000;
  if (rule.contract && rule.contract !== text(call.contractAddress)) throw 3002;
  if (!rule.limit && !rule.keys.every((key) => signed.includes(key))) throw 3002; // the owners: both, or nothing
  if (!signed.every((key) => rule.keys.includes(key))) throw 3016;
  let spending = 0n;
  if (rule.limit) {
    const [, to, amount] = call.args.map(S.scValToNative);
    if (call.functionName.toString() !== "transfer") throw 3243;
    if (amount === 0n) throw 3244;
    if (!rule.people.includes(to)) throw 3245;
    spending = amount;
    const lately = wallet.spent.filter((one) => one.rule === id && one.at > at - rule.limit.period_ledgers); // each rule has a limit of its own
    if (lately.reduce((sum, one) => sum + one.amount, spending) > rule.limit.spending_limit) throw 3221;
  }
  // Her rule comes first, then the time, then the number: that's the test network's order, too.
  if (until < at || until >= at + HALF_A_YEAR) throw "this consent is out of time";
  if (remembers(wallet, nonce, at)) throw USED;
  return (books) => {
    const { nonces, spent } = books.wallets.get(who);
    nonces.set(nonce, Math.max(until, at + HOUR - 1));
    spent.push({ rule: id, at, amount: spending });
  };
}

/** What an operation changes, as a function that writes it into the books. Throws if the network would refuse it. */
function judge(books, source, { type, func, auth, destination, startingBalance, path, sendMax, destAmount }, at, dearer) {
  if (type === "createAccount") {
    if (Number(startingBalance) < 1) throw "an account needs a lumen to exist";
    return (books) => books.accounts.add(destination);
  }
  if (type === "changeTrust") return (books) => books.trusting.add(source);
  if (type === "pathPaymentStrictReceive") {
    const price = Number(OFFERS.find((offer) => offer.path.length === path.length).source_amount) * dearer;
    if (price > Math.min(sendMax, GIFT)) throw "too expensive";
    if (!books.trusting.has(destination)) throw "an account holds only the dollars it trusts";
    return (books) => move(books, null, destination, units(destAmount));
  }
  if (![...(func.value.args ?? []), ...(func.value.constructorArgs ?? [])].every(tidy)) throw "a map is out of order";
  if (func.type === "hostFunctionTypeCreateContractV2") {
    const { contractIdPreimage, constructorArgs } = func.value;
    const address = walletAddress(source, contractIdPreimage.fromAddress.salt);
    if (books.wallets.has(address)) throw "there is a contract at that address already";
    return (books) => books.wallets.set(address, { rules: [{ keys: keysOf(constructorArgs[0]) }], nonces: new Map(), spent: [] });
  }

  const contract = text(func.value.contractAddress);
  const method = func.value.functionName.toString();
  const args = func.value.args.map(S.scValToNative);
  const agree = (who) => (who === source ? () => {} : consent(books, who, func.value, auth, at));

  if (contract === chain.USDC_CONTRACT) {
    if (method === "balance") return () => {}; // anybody may ask that
    const agreed = agree(args[0]);
    if (method !== "transfer") throw `this small network has no ${method}`;
    const [from, to, amount] = args;
    if (balance(books, from) < amount) throw 10;
    return (books) => { agreed(books); move(books, from, open(to).to, amount); };
  }
  if (contract === RECIPIENT_LIST && method === "add_recipient") {
    const [person, id, wallet] = args;
    const agreed = agree(wallet);
    if (!books.wallets.get(wallet).rules[id]?.people) throw "that rule has no list of people";
    return (books) => { agreed(books); books.wallets.get(wallet).rules[id].people.push(person); };
  }
  if (books.wallets.has(contract) && method === "add_context_rule") {
    const agreed = agree(contract);
    const [[, only], , until, , policies] = args;
    if (until !== null && until < at) throw "that rule is already over";
    const limit = policies[SPENDING_LIMIT], { recipients } = policies[RECIPIENT_LIST];
    if (!limit.spending_limit || !recipients.length) throw "those policies make no sense";
    const rule = () => ({ contract: only, keys: keysOf(func.value.args[3]), limit, people: [...recipients] });
    return (books) => { agreed(books); books.wallets.get(contract).rules.push(rule()); };
  }
  throw `this small network has no ${method}`;
}

/** The line in the network's own log that says why it refused. */
function because(error) {
  const topics = [xdr.ScVal.scvSymbol("error"), xdr.ScVal.scvError(error)];
  const body = xdr.ContractEventBody.v0(new xdr.ContractEventV0({ topics, data: xdr.ScVal.scvVoid() }));
  const event = new xdr.ContractEvent({ ext: xdr.ExtensionPoint.v0(), contractId: null, type: xdr.ContractEventType.diagnostic, body });
  return new xdr.DiagnosticEvent({ inSuccessfulContractCall: false, event });
}
export const log = (error) => (Number.isInteger(error) ? [because(xdr.ScError.sceContract(error))] : error === USED ? [because(xdr.ScError.sceAuth(xdr.ScErrorCode.scecExistingValue))] : []);

/** What the network writes above a payment. Dollars from the one who issues them are new ones, so it calls that a mint. */
function topicOf({ from, to }) {
  const [name, ...who] = from === chain.USDC.getIssuer() ? ["mint", to] : ["transfer", from, to];
  return [S.nativeToScVal(name, { type: "symbol" }), ...who.map((one) => new S.Address(one).toScVal()), S.nativeToScVal(`USDC:${chain.USDC.getIssuer()}`)];
}
const amountOf = ({ amount, id }) =>
  id === undefined
    ? S.nativeToScVal(amount, { type: "i128" })
    : S.nativeToScVal({ amount, to_muxed_id: id }, { type: { amount: ["symbol", "i128"], to_muxed_id: ["symbol", "u64"] } });

/** What a transaction asks for: the contract function, or the kind of operation. */
export function orderOf({ operations: [{ type, func }] }) {
  const args = func?.value.args?.map(S.scValToNative) ?? [];
  return { name: func?.value.functionName?.toString() ?? type, from: args[0], to: args[1], amount: args[2] };
}

/**
 * Puts the small network under chain.js, behind two servers nobody has asked anything yet.
 *
 *   busy(name)      true: no room for it now ("faucet" is a name too); a word: turned away for good, and why
 *   lose(name)      true: the answer gets lost on the way back; "all": and so does every answer after it
 *   takes(name)     how many ledgers go by until one takes it
 *   refuses(order)  overrules the network: the error it ends in, or 0 for none; `order.sent` once it's on the ledger
 *   slowNodes       the first answer to any question comes from a node that doesn't have the last ledger of ours yet
 *   late(who, name) how many seconds server 0 or 1, the "faucet" or the "exchange" takes to answer; null: it's down
 *   behind(who, question)  how many ledgers server 0 or 1 is behind when it answers this one
 *   oldest(who)     the first ledger it remembers
 *   dearer          how much the test dollars' price goes up between the question and the order: 1.05 is five percent
 */
export function network({
  busy = () => false, lose = () => false, takes = () => 1, refuses = () => {}, slowNodes = false, late = () => 0,
  behind = () => 0, oldest = () => ledger() - REMEMBERED, dearer = 1,
} = {}) {
  waiting.clear(); // nobody still waits for an answer from the network before this one
  patience = 10_000;
  const funded = new Set();
  const entries = []; // what the ledgers hold: { ledger, hash, name, error, change, payment, account, sequence }
  const slow = new Set();
  const sent = [];
  let stopped;
  let deaf = false; // the connection is gone altogether
  const now = () => stopped ?? ledger();
  const upTo = (at) => entries.filter((one) => one.ledger <= at);
  const lost = (name) => {
    const fate = lose(name);
    if (fate === "all") deaf = true;
    if (fate) throw new TypeError("Failed to fetch");
  };

  /** The newest ledger that the node answering this question knows. */
  function known(question, who) {
    if (deaf) throw new TypeError("Failed to fetch");
    const last = Math.max(0, ...upTo(now()).map((one) => one.ledger));
    if (!slowNodes || !last || slow.has(question + last)) return now() - behind(who, question);
    slow.add(question + last);
    return last - 1;
  }
  function booksAt(at) {
    const books = { accounts: new Set(funded), trusting: new Set(), dollars: new Map(), wallets: new Map() };
    for (const one of upTo(at)) one.change?.(books);
    return books;
  }
  const sequenceAt = (account, at) => upTo(at).findLast((one) => one.account === account)?.sequence ?? 0n;

  /** How a transaction ends: what it changes, or the error. */
  function decide(transaction, at, sent = false) {
    const overruled = refuses({ ...orderOf(transaction), at, sent });
    if (overruled !== undefined) return overruled ? { error: overruled } : {};
    try {
      const books = booksAt(at);
      const changes = transaction.operations.map((operation) => {
        const change = judge(books, transaction.source, operation, at, dearer);
        change(books); // the next operation builds on this one
        return change;
      });
      return { change: (books) => changes.forEach((change) => change(books)) };
    } catch (error) {
      return { error };
    }
  }

  const answersOf = (who) => ({
    getHealth: async () => {
      const latestLedger = known("health", who);
      if (ledger() - latestLedger > 6) throw { code: -32603, message: "latency since last known ledger closed is too high" };
      return { latestLedger, oldestLedger: oldest(who) };
    },
    getAccount: async (address) => {
      const at = known("account", who);
      if (!booksAt(at).accounts.has(address)) throw new Error("Account not found");
      return new S.Account(address, String(sequenceAt(address, at)));
    },
    simulateTransaction: async (transaction) => {
      look(transaction);
      const at = known("simulate", who);
      const { error } = decide(transaction, at);
      if (error) return { _parsed: true, latestLedger: at, error: `HostError: ${error}`, events: log(error) };
      const { name, from } = orderOf(transaction), retval = name === "balance" ? S.nativeToScVal(balance(booksAt(at), from), { type: "i128" }) : xdr.ScVal.scvVoid();
      return { _parsed: true, latestLedger: at, minResourceFee: RESOURCES, transactionData: new S.SorobanDataBuilder().setResourceFee(RESOURCES), result: { auth: [], retval }, events: [] };
    },
    getLedgerEntries: async ({ value: { contract, key, durability } }) => {
      const latestLedger = known("entries", who), wallet = booksAt(latestLedger).wallets.get(text(contract));
      const there = durability === xdr.ContractDataDurability.temporary && wallet && remembers(wallet, key.value.nonce, latestLedger); // the only entries anybody asks for
      return { entries: there ? [{ key }] : [], latestLedger };
    },
    sendTransaction: async (transaction) => {
      look(transaction);
      const at = known("send", who);
      const hash = hex(transaction.hash());
      const { name, from, to, amount } = orderOf(transaction);
      const [account, sequence] = [transaction.source, BigInt(transaction.sequence)];
      const answer = () => {
        const say = (status) => ({ status, hash, latestLedger: at });
        const no = (type) => ({ ...say("ERROR"), errorResult: { result: { type } } });
        const full = busy(name);
        if (full) return full === true ? say("TRY_AGAIN_LATER") : no(full);
        if (!S.Keypair.fromPublicKey(account).verify(transaction.hash(), transaction.signatures[0]?.signature ?? new Uint8Array(64))) return no("txBadAuth");
        const resources = transaction.toEnvelope().value.tx.ext.value?.resourceFee; // an order without a contract has none
        if (transaction.operations[0].func && !resources) return no("txSorobanInvalid");
        if (BigInt(transaction.fee) < 100n * BigInt(transaction.operations.length) + (resources ?? 0n)) return no("txInsufficientFee");
        const had = entries.find((one) => one.hash === hash);
        if (had) return had.ledger > at ? say("DUPLICATE") : at - had.ledger < 7 ? say("TRY_AGAIN_LATER") : no("txBadSeq"); // as the test network did on December 27, 2026
        if (sequence !== sequenceAt(account, at) + 1n) return no("txBadSeq");
        const into = now() + takes(name);
        if (into < transaction.ledgerBounds.maxLedger && sequence === sequenceAt(account, into) + 1n) { // a slow node may take it all the same
          const end = decide(transaction, into, true);
          const payment = name === "transfer" && !end.error && { from, ...open(to), amount };
          entries.push({ ledger: into, hash, name, account, sequence, payment, ...end });
        }
        return say("PENDING");
      };
      if (!sent.includes(transaction)) sent.push(transaction); // both servers get it
      const result = answer();
      lost(name);
      return result;
    },
    getTransaction: async (hash) => {
      const [latestLedger, oldestLedger] = [known("transaction", who), oldest(who)];
      const one = upTo(latestLedger).find((one) => one.hash === hash && one.ledger >= oldestLedger);
      if (!one) return { status: "NOT_FOUND", latestLedger, oldestLedger };
      return { status: one.error ? "FAILED" : "SUCCESS", ledger: one.ledger, latestLedger, oldestLedger, diagnosticEventsXdr: log(one.error) };
    },
    getEvents: async ({ startLedger, cursor, filters: [{ contractIds, topics: wanted }], limit }) => {
      const latestLedger = known("events", who);
      lost("events");
      const id = (at, index) => `${String(BigInt(at) << 32n).padStart(19, "0")}-${String(index).padStart(10, "0")}`;
      const start = startLedger ?? Number(BigInt(cursor.split("-")[0]) >> 32n);
      if (start < oldest(who) || start > latestLedger) throw { code: -32600, message: "startLedger must be within the ledger range" };
      const end = Math.min(latestLedger, start + 9999); // one question covers 10,000 ledgers at most
      const events = entries
        .map((one, index) => ({ ...one, id: id(one.ledger, index) }))
        .filter((one) => one.payment && one.ledger >= start && one.ledger <= end && one.id > (cursor ?? ""))
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map(({ id, hash, ledger, payment }) => ({ id, txHash: hash, ledger, value: amountOf(payment), topic: topicOf(payment) }))
        .filter(({ topic }) => wanted.some((these) => topic.length === these.length && topic.every((one, i) => these[i] === "*" || these[i] === one.toXDR("base64"))))
        .slice(0, contractIds.includes(chain.USDC_CONTRACT) ? limit : 0);
      return { events, latestLedger, cursor: events.length === limit ? events.at(-1).id : id(end, 4294967295) };
    },
  });
  for (const who of [0, 1]) {
    const server = (chain.servers[who] = answersOf(who));
    for (const [name, answer] of Object.entries(server)) {
      server[name] = (...question) => {
        const seconds = late(who, name);
        if (seconds === null) return Promise.reject(new TypeError("Failed to fetch"));
        return slowly(answer(...question), seconds, AbortSignal.timeout(10_000)); // it hears the question at once
      };
    }
  }
  const web = async (address) => {
    known("horizon");
    if (address && (funded.has(address) || busy("faucet"))) return { ok: false, status: 400 };
    if (address) lost(funded.add(address) && "faucet");
    return { ok: true, json: async () => ({ _embedded: { records: OFFERS } }) };
  };
  globalThis.fetch = (url, { signal }) => {
    const address = new URL(url).searchParams.get("addr"); // only the faucet gets one
    return slowly(web(address), late(address ? "faucet" : "exchange"), signal);
  };

  return {
    sent,
    count: (name) => entries.filter((one) => one.name === name).length,
    find: (hash) => entries.find((one) => one.hash === hash),
    balance: (who) => balance(booksAt(now()), who),
    /** Who may do what with her wallet: the owners first, then her phone. */
    rules: (wallet) => booksAt(now()).wallets.get(wallet).rules,
    stop: () => (stopped = ledger()),
    /** Somebody else pays her, from outside this page. */
    arrive: ({ hash, ledger, ...payment }) =>
      entries.push({ hash, ledger, payment, change: (books) => move(books, null, payment.to, payment.amount) }),
  };
}
