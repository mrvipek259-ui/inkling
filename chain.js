// The Stellar test network, straight from the browser. There is no server and no key in this repo:
// every visitor gets throwaway accounts, one that plays the shared money app and one for her phone.
import "./vendor/stellar-sdk.min.js"; // Stellar's own library; it puts itself in globalThis.StellarSdk
import { ChainError, units } from "./chain-common.js";
import { randomBytes } from "./stamp.js";
import { addPersonCall, consentPlace, EVERYDAY_RULE, everydayRule, newNonce, openOperation, paymentCall, signedCall, walletAddress } from "./wallet.js";

const S = globalThis.StellarSdk;

export const simulated = false;

const NETWORK = S.Networks.TESTNET;
const HORIZON = "https://horizon-testnet.stellar.org";
const FRIENDBOT = "https://friendbot.stellar.org";
/**
 * Two of the public servers on Stellar's list: its own, and Gateway's for when that one hangs or stands still. Every
 * question has a time limit, so a connection that hangs can't silence her phone.
 */
export const servers = ["https://soroban-testnet.stellar.org", "https://soroban-rpc.testnet.stellar.gateway.fm"].map((url) => {
  const server = new S.rpc.Server(url, { timeout: 10_000 });
  // The library names itself in two headers, and Gateway answers no browser that sends them.
  const { headers } = server.httpClient.defaults;
  for (const name of Object.keys(headers)) if (name.startsWith("X-Client-")) delete headers[name];
  return server;
});
const get = (url, limit = 10_000) => fetch(url, { signal: AbortSignal.timeout(limit) });

/** Circle's test dollar. */
export const USDC = new S.Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
export const USDC_CONTRACT = USDC.contractId(NETWORK);
const TEST_DOLLARS = "105"; // twenty-one payments of five
export const WEEKLY_LIMIT = 20; // dollars her phone can spend in a week

// Stellar's own Lab. On December 25, 2026 the other explorers still showed a W… receiver as blank.
export const link = (hash) =>
  "https://lab.stellar.org/transaction/dashboard?$=network$id=testnet&label=Testnet" +
  "&horizonUrl=https:////horizon-testnet.stellar.org&rpcUrl=https:////soroban-testnet.stellar.org" +
  `&passphrase=Test%20SDF%20Network%20/;%20September%202015;&txDashboard$transactionHash=${hash};;`;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const keys = new WeakMap(); // App or Wallet → its keys, so that none ends up in a log or a page by accident

const progress = new Map(); // server → its newest ledger, and when we first heard of that one
const fresh = (since) => Date.now() - since < 15_000;
/**
 * An answer, unless its server is as good as down: fifteen seconds without a new ledger, or three ledgers behind what
 * the other one has just said. Not every answer names a ledger.
 */
async function ifAwake(server, question) {
  const answer = await question, { latestLedger } = answer;
  if (!latestLedger) return answer;
  const [newest, since] = progress.get(server) ?? [0];
  if (latestLedger > newest) progress.set(server, [latestLedger, Date.now()]);
  else if (!fresh(since)) throw new Error("this node stands still");
  if ([...progress.values()].some(([other, since]) => latestLedger < other - 3 && fresh(since))) throw new Error("this node is far behind");
  return answer;
}

/** Which server is behind shows only next to the other one, so now and then we ask both. */
const compare = () => servers.forEach((server) => ifAwake(server, server.getHealth()).catch(() => {}));
/** The newest ledger that both have told us of. One alone could name a ledger that is still to come. */
const known = () => Math.min(...servers.map((server) => progress.get(server)?.[0] ?? 0));

/**
 * Asks one server. If it fails, or says nothing for two seconds, the other one is asked too, and the first answer
 * counts. Once the other one answers, we ask it first from then on. `only`: that one has to say it itself.
 */
async function askOnce(question, only) {
  if (only) return ifAwake(only, question(only));
  const [first, second] = servers;
  const answer = ifAwake(first, question(first));
  let timer;
  const silence = new Promise((over) => (timer = setTimeout(over, 2000)));
  const answered = await Promise.race([answer.then(() => true, () => false), silence]);
  clearTimeout(timer);
  if (answered) return answer;
  const other = ifAwake(second, question(second));
  other.then(() => servers.splice(0, 2, second, first), () => {});
  return Promise.any([answer, other]).catch(({ errors: [error] }) => {
    throw error;
  });
}

/** Asks for a few seconds: a node can miss a question, or be a ledger behind the node we asked before. */
export const ask = (question, seconds = 8, only) => retry(() => askOnce(question, only), seconds);

async function retry(question, seconds, every = 800) {
  for (const since = Date.now(); ; await pause(every)) {
    try {
      return await question();
    } catch (error) {
      if (Date.now() - since < seconds * 1000) continue;
      throw error instanceof ChainError ? error : new ChainError("offline", error?.message, { cause: error });
    }
  }
}

/** The newest and the oldest ledger. A server that has long stood still says so here; `getLatestLedger` doesn't, and brings 100 KB. */
const health = () => ask((server) => server.getHealth(), 5);
export const newestLedger = async () => (await health()).latestLedger;

const spent = new WeakMap(); // key → its last sequence number in a ledger, and when we heard of it
/** The account behind a key, from a node that has seen everything the key did. If after a minute none has, we had heard wrong. */
const accountOf = (key) =>
  ask(async (server) => {
    const account = await server.getAccount(key.publicKey()), [number, at] = spent.get(key) ?? [0n, 0];
    if (BigInt(account.sequenceNumber()) < number && Date.now() - at < 60_000) throw new Error("this node is behind");
    return account;
  });

let seen = 0, seenAt = 0; // the newest ledger with something of ours in it, and when we heard of it
/** Until every server has that ledger, an answer from before it is out of date. That takes seconds: a number none of them gets to was wrong. */
const expected = () => (fresh(seenAt) ? seen : 0);
/** No server can know of a ledger that is newer than its newest. */
const saw = ({ ledger }, { latestLedger }) => Math.min(ledger, latestLedger) > expected() && ([seen, seenAt] = [Math.min(ledger, latestLedger), Date.now()]);
/** What a contract call would do, from a node that has that ledger. An older one could refuse someone she just added. */
const simulate = (transaction, only) =>
  ask(
    async (server) => {
      const answer = await server.simulateTransaction(transaction);
      if (answer.latestLedger < expected()) throw new Error("this node is behind");
      return { ...answer, server };
    },
    8,
    only,
  );

/** Why the network said no: the first contract error in its own log. */
const REASONS = { 10: "empty", 3002: "owners", 3221: "limit", 3243: "payonly", 3245: "stranger" };
export function refusal(answer) {
  const errors = S.rpc.inspectDiagnosticEvents(answer).flatMap((event) => event.topics);
  const number = errors.find((topic) => topic?.type === "contract" && Number.isInteger(topic.code))?.code;
  return new ChainError(REASONS[number] ?? "refused", number ? `contract error ${number}` : (answer.error ?? "failed on the ledger"));
}

/** Adds the resources a contract call will need, or says why the network refuses it. */
async function prepare(transaction) {
  const answer = await simulate(transaction);
  if (S.rpc.Api.isSimulationError(answer)) throw refusal(answer);
  return S.rpc.assembleTransaction(transaction, answer).build();
}

/** A transaction that can only get into a ledger before `deadline`. Ledgers count the same on every clock. */
const start = (account, deadline, fee = "1000000") =>
  new S.TransactionBuilder(account, { fee, networkPassphrase: NETWORK }).setTimeout(0).setLedgerbounds(0, deadline);

/** A call we only ask about: there is no account behind it, so it can't get into a ledger. */
const question = (operation) => start(new S.Account(USDC.getIssuer(), "0"), 1).addOperation(operation).build();

/**
 * Signs, sends and waits for the ledger. A signed transaction counts once, however often it is sent. So when an
 * answer gets lost we neither guess nor pay again: we ask for that same transaction until the network has it or can
 * no longer take it.
 */
async function submit(key, build) {
  compare();
  const [account, newest] = await Promise.all([accountOf(key), newestLedger()]);
  const since = known() + 1, deadline = newest + 12; // the ledgers it can get into: about a minute
  const transaction = await build(account, deadline);
  transaction.sign(key);
  const hash = Array.from(transaction.hash(), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const order = { transaction };
  handOver(order);
  try {
    const answer = await outcome(hash, since, deadline);
    spent.set(key, [BigInt(transaction.sequence), Date.now()]);
    saw(answer, answer);
    return { hash, link: link(hash), answer };
  } catch (error) {
    throw Object.assign(error, { cause: order.no });
  } finally {
    order.over = true;
  }
}

/**
 * Offers it to both servers, each again and again, until one of them takes it. When they say no, that settles nothing: a
 * server can say so and pass it on all the same. Only the ledgers know what became of it.
 */
function handOver(order) {
  const offer = async (server) => {
    while (!order.taken && !order.over) {
      try {
        const { status, errorResult } = await ifAwake(server, server.sendTransaction(order.transaction));
        if (["PENDING", "DUPLICATE"].includes(status)) order.taken = true;
        else order.no = new Error(errorResult?.result?.type ?? status);
      } catch (error) {
        order.no ??= error;
      }
      await pause(1500);
    }
  };
  servers.forEach(offer);
}

/**
 * The network's answer about a transaction that can only get into the ledgers from `since` to `deadline`. That none of
 * them took it, both servers have to say: one alone may have its ledger wrong, and whoever believes it pays twice.
 * Half a minute without a newer ledger, or without the other server, leaves it open. So do three minutes in all: one
 * server could name ledgers that are still to come, and keep us waiting for them.
 */
async function outcome(hash, since, deadline) {
  const question = async (server) => {
    const answer = await server.getTransaction(hash);
    if (answer.status === "NOT_FOUND" && answer.latestLedger > deadline && answer.oldestLedger > since) throw new Error("this node doesn't go back that far");
    return { ...answer, server };
  };
  let first; // the server that says so already
  for (let last = 0, began = Date.now(), moved = began, turn = began; Date.now() - moved < 30_000 && Date.now() - began < 180_000; turn = Date.now()) {
    await pause(600);
    const other = first && servers.find((server) => server !== first);
    const answer = await askOnce(question, other).catch(() => null);
    if (Date.now() - turn > 20_000) began = moved = Date.now(); // the computer has slept, and may need a moment to get back on the network
    if (!answer) continue;
    if (answer.status !== "NOT_FOUND") return answer;
    if (answer.latestLedger > last) [last, moved] = [answer.latestLedger, Date.now()];
    if (answer.latestLedger <= deadline + 1) continue;
    if (first) throw new ChainError("busy", "it never got into a ledger");
    [first, last] = [answer.server, 0];
  }
  throw new ChainError("slow", "sent, and then no answer");
}

/**
 * What she signs isn't tied to who hands it in. If somebody saw it on its way and was faster, our transaction fails, and
 * all the same it has happened, once: the network uses up a consent only when the call goes through.
 */
const handedInBefore = (answer) =>
  S.rpc.inspectDiagnosticEvents(answer).some(({ topics: [, error] }) => error?.errorType === "sceAuth" && error.value === "scecExistingValue");
const ELSEWHERE = { hash: null, link: null }; // the receipt for that: we don't know in which transaction it happened

async function run(key, build) {
  const { hash, link, answer } = await submit(key, build);
  const receipt = (one) => (one.status === "SUCCESS" ? { hash, link } : handedInBefore(one) ? ELSEWHERE : null);
  const found = async (server) => {
    const one = await server.getTransaction(hash);
    if (one.status === "NOT_FOUND") throw new Error("this node is behind");
    return one;
  };
  try {
    // Before anybody pays again, the other server has to say that it failed, too.
    const happened = receipt(answer) ?? receipt(await ask(found, 8, servers.find((server) => server !== answer.server)));
    if (happened) return happened;
  } catch (cause) {
    throw new ChainError("slow", "only one server says that it failed", { cause });
  }
  throw Object.assign(refusal(answer), { trace: Promise.resolve({ hash, link }) });
}

const queues = new WeakMap(); // one transaction at a time per account, or their sequence numbers collide
function inTurn(account, task) {
  const turn = (queues.get(account) ?? Promise.resolve()).then(task, task);
  queues.set(account, turn.catch(() => {}));
  return turn;
}

/** The cheapest way to buy test dollars with test lumens on the network's own exchange. */
async function findPath(amount) {
  const query = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: USDC.getCode(),
    destination_asset_issuer: USDC.getIssuer(),
    destination_amount: amount,
  });
  const response = await get(`${HORIZON}/paths/strict-receive?${query}`);
  if (!response.ok) throw new ChainError("busy", `paths ${response.status}`);
  const paths = (await response.json())._embedded.records;
  if (!paths.length) throw new ChainError("busy", "no test dollars for sale");
  return paths.reduce((best, path) => (Number(path.source_amount) < Number(best.source_amount) ? path : best));
}

/** Asks the test network's faucet to open an account. It takes five seconds, half a minute on the slowest day we saw, or it fails. We wait twice as long. */
export const fund = (address) =>
  retry(async () => {
    const response = await get(`${FRIENDBOT}/?addr=${address}`, 60_000);
    if (response.ok) return;
    // It also says no when an earlier try did fund the account.
    await askOnce((server) => server.getAccount(address)).catch(() => {
      throw new ChainError("busy", `friendbot ${response.status}`);
    });
  }, 60, 3000);

export async function openApp() {
  compare();
  const money = S.Keypair.random();
  const payer = S.Keypair.random(); // the account behind her phone: it opens her wallet and pays the network's fees, and her dollars are out of its reach
  const app = { address: money.publicKey() };
  keys.set(app, { money, payer });
  const pathReady = retry(() => findPath(TEST_DOLLARS), 12);
  pathReady.catch(() => {}); // awaited below; this only silences an early rejection
  await fund(app.address);
  const path = await pathReady;
  await run(money, (account, deadline) =>
    start(account, deadline, "100000")
      .addOperation(S.Operation.createAccount({ destination: payer.publicKey(), startingBalance: "20" }))
      .addOperation(S.Operation.changeTrust({ asset: USDC }))
      .addOperation(
        S.Operation.pathPaymentStrictReceive({
          sendAsset: S.Asset.native(),
          sendMax: "9000", // of the faucet's 10,000 lumens, which cost nothing: the price may move before our order gets there
          destination: app.address,
          destAsset: USDC,
          destAmount: TEST_DOLLARS,
          path: path.path.map((p) => (p.asset_type === "native" ? S.Asset.native() : new S.Asset(p.asset_code, p.asset_issuer))),
        }),
      )
      .build(),
  ).catch((error) => {
    throw error.code === "slow" ? new ChainError("busy", "the app may have opened, or not") : error; // no payment: just open another
  });
  return app;
}

/**
 * One contract call from `key`'s account. `operation` gets the last ledger that can take it. What she signs is good until
 * then and no longer: otherwise somebody who saw it could hand it in after we said that nothing happened.
 */
export const call = (key, operation) =>
  inTurn(key, () => run(key, async (account, deadline) => prepare(start(account, deadline).addOperation(await operation(deadline - 1)).build())));

/** An address nobody uses, for a role that only receives. */
export const strangerAddress = () => S.StrKey.encodeContract(randomBytes(32));

/** Tries again for a minute and a half when nothing came of it. */
async function insist(task) {
  for (const since = Date.now(); ; ) {
    try {
      return await task();
    } catch (error) {
      if (!["busy", "offline"].includes(error.code) || Date.now() - since > 90_000) throw error;
    }
  }
}

/**
 * Her wallet's address is known at once, but what is sent there before `open` resolves is lost if the wallet never opens.
 * `ready` resolves when it has her phone's rule, too.
 */
export function openWallet(app) {
  const { payer } = keys.get(app);
  const salt = randomBytes(32);
  const wallet = {
    address: walletAddress(payer.publicKey(), salt),
    grocer: strangerAddress(), // the only one on her list, and she made a drawing for him too
    since: seen, // nobody could pay this address before that ledger
  };
  const everyday = S.Keypair.random();
  const owners = [S.Keypair.random(), S.Keypair.random()]; // her lock and Elif's key
  keys.set(wallet, { payer, everyday, owners, unsettled: new Map() });
  // Twice does no harm: the same salt means the same address, and there is only one wallet at an address.
  wallet.open = insist(() => call(payer, () => openOperation(payer.publicKey(), salt, owners)));
  // Twice would let her phone spend a second $20 a week. So the owners sign it once, for all our tries together: the network takes that once.
  let rule;
  const terms = { wallet: wallet.address, owners, everyday, token: USDC_CONTRACT, weekly: units(WEEKLY_LIMIT), people: [wallet.grocer] };
  wallet.ready = wallet.open.then(() => insist(() => call(payer, (lastLedger) => (rule ??= everydayRule({ ...terms, lastLedger: lastLedger + 30 })))));
  for (const step of [wallet.open, wallet.ready]) step.catch(() => {}); // whoever needs the wallet awaits it; this only silences an early rejection
  return wallet;
}

/** If her wallet never opened, whatever was asked of it later was never sent. */
const opened = (wallet) =>
  wallet.ready.catch((cause) => {
    throw new ChainError("busy", "her wallet didn't open", { cause });
  });

export const stampedAddress = (wallet, stamp) => S.encodeMuxedContractAddress(wallet.address, stamp.toString());

/** The shared money app pays, whoever is holding it. */
export function send(app, to, dollars) {
  const { money } = keys.get(app);
  const args = [new S.Address(app.address).toScVal(), new S.Address(to).toScVal(), S.nativeToScVal(units(dollars), { type: "i128" })];
  return call(money, () => S.Operation.invokeContractFunction({ contract: USDC_CONTRACT, function: "transfer", args }));
}

/**
 * Her phone pays. Her wallet decides, not this page: the network runs its rule and answers "stranger" for someone
 * who isn't on her list, "limit" past the week's limit. If nobody could tell us what became of a payment, she may have
 * made it. So when she tries the same one again, that is what we ask first.
 */
export const pay = (wallet, to, dollars) =>
  inTurn(wallet, async () => {
    const amount = units(dollars), { unsettled } = keys.get(wallet), payment = `${to} ${amount}`, last = unsettled.get(payment);
    if (last && (await used(wallet, last))) {
      unsettled.delete(payment);
      return ELSEWHERE;
    }
    const consent = { nonce: newNonce() };
    unsettled.set(payment, consent);
    const receipt = await attempt(wallet, (order) => paymentCall({ ...order, token: USDC_CONTRACT, to, amount }), { amount, consent });
    unsettled.delete(payment);
    return receipt;
  });

/** Someone new for her list. Her lock and Elif's key sign together; `alone`, her phone tries with its everyday key. */
export async function addPerson(wallet, person, { alone = false } = {}) {
  if (alone) return attempt(wallet, ({ everyday, ...order }) => addPersonCall({ ...order, person, signers: [everyday] }));
  await opened(wallet);
  const { owners } = keys.get(wallet);
  return handIn(wallet, (order) => addPersonCall({ ...order, person, signers: owners, byOwners: true }));
}

/** Any other call someone might sign with her phone's key: `approve`, `burn`, a change to the wallet itself. */
export const signWithPhone = (wallet, contract, method, args) =>
  attempt(wallet, ({ everyday, ...order }) => signedCall({ ...order, contract, method, args, rule: EVERYDAY_RULE, signers: [everyday] }));

/** What her wallet holds. Anybody may ask that. */
async function holds(wallet) {
  const answer = await simulate(question(S.Operation.invokeContractFunction({ contract: USDC_CONTRACT, function: "balance", args: [new S.Address(wallet.address).toScVal()] })));
  if (S.rpc.Api.isSimulationError(answer)) throw refusal(answer);
  return S.scValToNative(answer.result.retval);
}

/**
 * A consent that is long out of time, for a question or for a refusal: her wallet looks at its rule before the network
 * looks at the time, so the answer is the same, and nobody can use what we showed them.
 */
const expired = (wallet) => ({ wallet: wallet.address, everyday: keys.get(wallet).everyday, nonce: newNonce(), lastLedger: 1 });

const HER_RULES = ["stranger", "limit", "owners", "payonly"];
/** Why her wallet would refuse a call, or null. One server can't say so alone, unless the other one keeps quiet for two seconds. */
async function objection(wallet, make) {
  const call = question(await make(expired(wallet)));
  const answer = await simulate(call), no = refusal(answer);
  if (!HER_RULES.includes(no.code)) return null;
  const other = simulate(call, servers.find((server) => server !== answer.server));
  const second = await Promise.race([other, pause(2000).then(() => answer)]).catch(() => answer);
  return HER_RULES.includes(refusal(second).code) ? no : null;
}

/**
 * One call signed with her phone's everyday key. We ask first, and she only signs what her wallet would allow. A refusal
 * leaves no trace that way, so we send the refused call anyway: the error's `trace` resolves with it, on the ledger as
 * failed for that same reason.
 */
async function attempt(wallet, make, { amount = 0n, consent } = {}) {
  await opened(wallet);
  const [no, money] = await Promise.all([objection(wallet, make), amount && holds(wallet)]);
  if (no) {
    no.trace = inTurn(keys.get(wallet).payer, () => record(wallet, make, no.code));
    throw no;
  }
  if (money < amount) throw new ChainError("empty", "her wallet doesn't hold that much");
  return handIn(wallet, make, consent);
}

/**
 * Hands in one call of hers. She signs for that call alone, with a number of its own, and never a second time with the
 * same number: the network remembers which ones it has used up, but not for longer than the consent lasts, or an hour.
 */
async function handIn(wallet, make, consent = { nonce: newNonce() }) {
  const { payer, everyday } = keys.get(wallet);
  let signed; // when
  try {
    return await call(payer, (lastLedger) => {
      signed = Date.now();
      return make({ wallet: wallet.address, everyday, nonce: consent.nonce, lastLedger: (consent.last = lastLedger) });
    });
  } catch (error) {
    if (await used(wallet, consent)) return ELSEWHERE;
    if (Date.now() - signed > 50 * 60_000) throw new ChainError("slow", "the network may have forgotten by now that it used it up", { cause: error });
    throw error.code === "slow" ? new ChainError("busy", "it never got into a ledger", { cause: error }) : error;
  }
}

/**
 * Has the network used up this consent? What she signs works for whoever has it until its last ledger, and a server has it
 * from our first question on: it could tell us no and hand it in itself. So whatever went wrong, it hasn't happened only
 * if both servers say so, and that it no longer will.
 */
async function used(wallet, consent) {
  if (!consent.last) return false; // she hasn't signed it, or it's over
  const place = consentPlace(wallet.address, consent.nonce);
  const says = async (server) => {
    for (const since = Date.now(); Date.now() - since < 90_000; await pause(2000)) {
      const { entries, latestLedger } = await ask(() => server.getLedgerEntries(place), 8, server);
      if (entries.length || latestLedger > consent.last) return entries.length > 0;
    }
    throw new Error("its last ledger is still to come");
  };
  const answers = await Promise.allSettled(servers.map(says));
  if (answers.some(({ value }) => value)) return true;
  const silence = answers.find(({ status }) => status === "rejected");
  if (silence) throw new ChainError("slow", "somebody may still hand in what she signed", { cause: silence.reason });
  consent.last = 0; // so nobody has to ask again
  return false;
}

/**
 * Puts a refusal on the ledger, with an expired consent, so nobody can make a payment of it. The network gives no estimate
 * for a call it refuses, so we borrow one: for the same rule, her wallet reads the same entries to allow a fraction of a
 * cent for her grocer.
 */
async function record(wallet, make, code) {
  const { payer, everyday } = keys.get(wallet);
  const { hash, link, answer } = await submit(payer, async (account, deadline) => {
    const cent = { wallet: wallet.address, everyday, lastLedger: deadline - 1, token: USDC_CONTRACT, to: wallet.grocer, amount: 1n };
    const estimate = await simulate(question(await paymentCall(cent)));
    if (S.rpc.Api.isSimulationError(estimate)) throw new ChainError(refusal(estimate).code, "not on the ledger: no estimate to borrow");
    return S.rpc.assembleTransaction(start(account, deadline).addOperation(await make(expired(wallet))).build(), estimate).build();
  });
  if (answer.status !== "FAILED" || refusal(answer).code !== code) throw new ChainError("refused", `${hash} ended differently`);
  return { hash, link };
}

/** What `Save phone.json` puts in the file next to the seal and the wallet's address. Whoever has it holds her phone. */
export const phoneKey = (wallet) => ({ grocer: wallet.grocer, since: wallet.since, everyday: keys.get(wallet).everyday.secret() });

/** Someone else's hands on her phone: the same everyday key, with fees paid from an account of their own. */
export async function takePhone({ wallet, grocer, everyday }) {
  const payer = S.Keypair.random();
  await fund(payer.publicKey());
  const taken = { address: wallet, grocer, ready: Promise.resolve() };
  keys.set(taken, { payer, everyday: S.Keypair.fromSecret(everyday), unsettled: new Map() });
  return taken;
}

/**
 * A payment, as the dollar writes it on the ledger. When the payer used a W… address, its number is in `to_muxed_id`.
 * Dollars straight from Circle, as when they come from another chain, are a "mint", and that names no sender.
 */
function readPayment(event) {
  const [name, ...who] = event.topic.map(S.scValToNative);
  const [from, to] = name === "mint" ? [USDC.getIssuer(), who[0]] : who;
  const value = S.scValToNative(event.value);
  const labelled = typeof value === "object";
  return {
    place: event.id,
    hash: event.txHash,
    link: link(event.txHash),
    ledger: event.ledger,
    from,
    to,
    amount: BigInt(labelled ? value.amount : value),
    id: labelled && value.to_muxed_id !== undefined ? BigInt(value.to_muxed_id) : undefined,
  };
}

/**
 * Reads the payments to her wallet page by page, from one ledger onwards. `done`: that's all there is for now.
 * A page it can't read is no answer: it's asked for again, and of the other server, too.
 */
function reader(wallet, startLedger) {
  const her = new S.Address(wallet.address).toScVal();
  const topic = (one) => (one === null ? "*" : (typeof one === "string" ? S.nativeToScVal(one, { type: "symbol" }) : one).toXDR("base64"));
  const topics = [["transfer", null, her, null], ["mint", her, null]].map((ones) => ones.map(topic));
  const filters = [{ type: "contract", contractIds: [USDC_CONTRACT], topics }];
  let from = { startLedger };
  return async () => {
    const { payments, cursor, latestLedger } = await askOnce(async (server) => {
      const { events, ...page } = await server.getEvents({ ...from, filters, limit: 200 });
      return { ...page, payments: events.map(readPayment) };
    });
    from = { cursor }; // the next page begins right after this one
    const readUpTo = Number(BigInt(cursor.split("-")[0]) >> 32n);
    const cutShort = cursor === payments.at(-1)?.place; // a full page; the same ledger may hold more
    return { payments, latestLedger, done: !cutShort && readUpTo >= latestLedger };
  };
}

async function readAll(next) {
  const payments = [], since = Date.now();
  for (let page; !page?.done; ) {
    if (Date.now() - since > 60_000) throw new ChainError("offline", "always more to read"); // a week of payments takes seconds
    page = await retry(next, 8);
    payments.push(...page.payments);
  }
  return payments;
}

/** Her phone, listening. `onTrouble` gets an error when the network has been gone for a while, and null once it's back. */
export function watch(wallet, onPayment, onTrouble = () => {}) {
  let running = true;
  let next, start = wallet.since ?? Infinity; // how we read, and the ledger we begin in
  let compared = Date.now();
  const told = new Set(); // the payments she knows of, by their place on the ledger
  let heard = Date.now(); // the network's last answer
  let gone = false;
  const tell = (listener, news) => {
    try {
      if (running) listener(news);
    } catch (error) {
      console.error(error); // a mistake over there doesn't silence her phone
    }
  };

  (async () => {
    while (running) {
      let page;
      try {
        if (!next) {
          const { latestLedger, oldestLedger } = await health();
          start = Math.min(start, latestLedger - 60); // the address is brand new, so looking back a few minutes finds nothing that isn't hers
          next = reader(wallet, Math.max(start, oldestLedger + 60));
        }
        page = await next();
        heard = Date.now();
        if (gone) tell(onTrouble, null);
        gone = false;
      } catch (error) {
        if (Date.now() - heard > 5000) {
          next = null; // one wrong answer can have sent us past the newest ledger, so we begin again
          if (!gone) tell(onTrouble, new ChainError("offline", error?.message, { cause: error }));
          gone = true;
        }
      }
      for (const { place, ...payment } of page?.payments ?? []) {
        if (told.has(place)) continue;
        told.add(place);
        saw(payment, page);
        tell(onPayment, payment);
      }
      if (Date.now() - compared > 60_000) compare(compared = Date.now());
      if (page?.done ?? true) await pause(700);
    }
  })();
  return () => {
    running = false;
  };
}

/** Every payment into her wallet that the network still remembers, about a week of them, in ledger order. It reads `from` that ledger on. */
export async function history(wallet) {
  const { oldestLedger } = await health();
  const from = oldestLedger + 60; // the oldest ones are being forgotten while we read
  return { payments: await readAll(reader(wallet, from)), from };
}
