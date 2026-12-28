// Every door, not only the ones we thought of.
//
// Her wallet and the two contracts that keep its rules say on the network which functions they have. The dollar is
// part of Stellar itself and says nothing, so its functions are written out here; one more, `trust`, is open to
// everybody and does nothing to a wallet like hers. This tries each function that can change something, five ways
// each, with a thief's arguments, and then a payment to the thief in three disguises. Nothing is sent: the network only
// answers what it would do.
import { ask, newestLedger, refusal, stampedAddress, strangerAddress, USDC_CONTRACT, WEEKLY_LIMIT } from "../public/chain.js";
import { dollars } from "../public/chain-common.js";
import { EVERYDAY_RULE, forms, newNonce, OWNERS_RULE, signedCall } from "../public/wallet.js";

const S = globalThis.StellarSdk;
const { xdr } = S;
const { address, bytes, i128, list, map, signer, struct, symbol, u32 } = forms;
const text = (t) => S.xdr.ScVal.scvString(t);
const thief = S.Keypair.random();
const you = address(thief.publicKey());
const DOLLAR = 10_000_000n;

/** What the network would do with a call. "enforce" makes it also refuse one that skips her wallet. */
function wouldDo(operation) {
  const nobody = new S.Account(thief.publicKey(), "0");
  const options = { fee: "1000000", networkPassphrase: S.Networks.TESTNET };
  const transaction = new S.TransactionBuilder(nobody, options).addOperation(operation).setTimeout(60).build();
  return ask((server) => server.simulateTransaction(transaction, undefined, "enforce"));
}
const refused = S.rpc.Api.isSimulationError;
const read = async (contract, method, args) =>
  (await wouldDo(S.Operation.invokeContractFunction({ contract, function: method, args }))).result.retval;

/** One consent for two payments: her grocer's, which is all you see of it, and under it another one. */
async function smuggle(wallet, key, lastLedger, [seen, hidden]) {
  const payment = (args) => new xdr.InvokeContractArgs({ contractAddress: new S.Address(USDC_CONTRACT).toScAddress(), functionName: "transfer", args });
  const agreed = (args, subInvocations) =>
    new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(payment(args)), subInvocations });
  const request = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
      new xdr.SorobanAddressCredentials({ address: new S.Address(wallet).toScAddress(), nonce: newNonce(), signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    ),
    rootInvocation: agreed(seen, [agreed(hidden, [])]),
  });
  const context_rule_ids = list([u32(EVERYDAY_RULE), u32(EVERYDAY_RULE)]); // one for each payment, or her wallet doesn't even look
  const sign = async (_, payload) => {
    const signed = S.hash(struct({ account: address(wallet), context_rule_ids, signature_payload: bytes(payload) }).toXDR());
    return { signatureScVal: struct({ context_rule_ids, signers: map([[signer(key), bytes(key.sign(signed))]]) }) };
  };
  const consent = await S.authorizeEntry(request, sign, lastLedger, S.Networks.TESTNET);
  return S.Operation.invokeContractFunction({ contract: USDC_CONTRACT, function: "transfer", args: seen, auth: [consent] });
}

/** The functions a contract says it has, without the ones that only answer a question. */
async function functions(contract) {
  const options = { contractId: contract, networkPassphrase: S.Networks.TESTNET };
  const { spec } = await ask((server) => S.contract.Client.from({ ...options, rpcUrl: String(server.serverURL) }));
  return spec.funcs().map((f) => f.name.toString()).filter((name) => !/^(get_.*|auth_digest)$/.test(name));
}

// A call can also fail because we wrote it badly. That would prove nothing, so only these reasons are a no.
const FAIR = /^HostError: Error\((Auth|Context), InvalidAction\)/; // no consent, or not callable from outside
const NEVER = {
  clawback: "HostError: Error(Contract, #10)", // Circle never turned it on for these dollars
  init_asset: "HostError: Error(Contract, #3)", // they were set up long ago
};

export const onLedger = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`; // fits on a line; the page links to the Lab

/** Where to look at a try that wasn't refused by her rules. */
export function whereItIs(code, receipt) {
  if (receipt) return receipt.link ? onLedger(receipt.hash) : "in somebody else's transaction: they saw it and were faster";
  return code === "slow" ? "look at her wallet before you try that again: it may still arrive" : "nothing left her wallet";
}

/** Whatever in the answers isn't as we say it is: a sentence for each. */
export function surprises({ tries, week, control, disguised, jobs, missing }) {
  const found = [];
  if (dollars(week.spending_limit) !== WEEKLY_LIMIT || week.period_ledgers !== 7 * 17280) found.push(`her limit isn't $${WEEKLY_LIMIT} in 7 days`);
  if (!["paid", "limit", "empty"].includes(control)) found.push(`her phone's key can't pay her grocer, so a no to the thief proves nothing: ${control}`);
  for (const { name, code, expected = ["stranger"] } of [...tries, ...disguised]) {
    if (!expected.includes(code)) found.push(`${name}: ${code === "paid" ? "GOT THROUGH" : code}`);
  }
  for (const { room, method, way, answer } of jobs) {
    if (!FAIR.test(answer ?? "") && (answer ?? "GOT THROUGH") !== NEVER[method]) found.push(`${room}, ${method}, ${way}: ${answer ?? "GOT THROUGH"}`);
  }
  for (const name of missing) found.push(`we have no try for ${name}`);
  return found;
}

export async function tryEveryDoor({ wallet, grocer, everyday }) {
  const her = address(wallet);
  const key = S.Keypair.fromSecret(everyday);
  const lastLedger = (await newestLedger()) + 60;
  const rule = await read(wallet, "get_context_rule", [u32(EVERYDAY_RULE)]);
  const [first, second, account] = await Promise.all(
    [...S.scValToNative(rule).policies, wallet].map(async (contract) => ({ contract, names: await functions(contract) })),
  );
  const [people, limit] = first.names.includes("add_recipient") ? [first, second] : [second, first];
  const week = S.scValToNative(await read(limit.contract, "get_spending_limit_data", [u32(EVERYDAY_RULE), her]));
  const code = bytes(S.hash(await ask((server) => server.getContractWasmByContractId(wallet))));

  const onlyYou = struct({ recipients: list([you]) });
  const plenty = struct({ spending_limit: i128(1_000_000n * DOLLAR), period_ledgers: u32(17280) });
  const payment = list([symbol("Contract"), struct({ contract: address(USDC_CONTRACT), fn_name: symbol("transfer"), args: list([her, you, i128(DOLLAR)]) })]);
  const signers = list([signer(thief)]);
  const rooms = {
    "her wallet": [account, {
      execute: [address(USDC_CONTRACT), symbol("transfer"), list([her, you, i128(DOLLAR)])],
      upgrade: [code, you],
      add_context_rule: [list([symbol("Default")]), text("mine"), S.xdr.ScVal.scvVoid(), signers, map([])],
      remove_context_rule: [u32(EVERYDAY_RULE)],
      update_context_rule_name: [u32(EVERYDAY_RULE), text("mine")],
      update_context_rule_valid_until: [u32(OWNERS_RULE), u32(lastLedger)],
      add_signer: [u32(OWNERS_RULE), signer(thief)],
      batch_add_signer: [u32(OWNERS_RULE), signers],
      remove_signer: [u32(OWNERS_RULE), u32(0)],
      add_policy: [u32(EVERYDAY_RULE), address(people.contract), onlyYou],
      remove_policy: [u32(EVERYDAY_RULE), u32(0)],
      __constructor: [signers, map([])],
      __check_auth: [code, struct({ context_rule_ids: list([]), signers: map([]) }), list([])],
    }],
    "her list of people": [people, {
      add_recipient: [you, u32(EVERYDAY_RULE), her],
      remove_recipient: [address(grocer), u32(EVERYDAY_RULE), her],
      install: [onlyYou, rule, her],
      uninstall: [rule, her],
      enforce: [payment, signers, rule, her],
    }],
    "her weekly limit": [limit, {
      set_spending_limit: [i128(1_000_000n * DOLLAR), rule, her],
      install: [plenty, rule, her],
      uninstall: [rule, her],
      enforce: [payment, signers, rule, her],
    }],
    "her dollars": [{ contract: USDC_CONTRACT, names: [] }, {
      transfer: [her, you, i128(1n)],
      approve: [her, you, i128(1n), u32(lastLedger)],
      burn: [her, i128(1n)],
      transfer_from: [her, her, you, i128(1n)],
      burn_from: [her, her, i128(1n)],
      clawback: [her, i128(1n)],
      mint: [you, i128(DOLLAR)],
      set_admin: [you],
      set_authorized: [her, S.xdr.ScVal.scvBool(false)],
      init_asset: [code],
    }],
  };
  const ways = {
    "with her phone's key": { rule: EVERYDAY_RULE, signers: [key] },
    "with her phone's key, posing as the owners": { rule: OWNERS_RULE, signers: [key] },
    "with your own key, posing as the owners": { rule: OWNERS_RULE, signers: [thief] },
    "with no signature, posing as the owners": { rule: OWNERS_RULE, signers: [] },
    "without asking her wallet": null,
  };

  // A no only means something if the same question can get a yes: her phone's key pays her grocer.
  const answerTo = async (operation) => {
    const answer = await wouldDo(await operation);
    return refused(answer) ? refusal(answer).code : "paid";
  };
  const paying = (to) => [her, address(to), i128(1n)];
  const pay = (to) => signedCall({ wallet, contract: USDC_CONTRACT, method: "transfer", args: paying(to), lastLedger, ...ways["with her phone's key"] });
  const control = await answerTo(pay(grocer));

  // Her wallet has to see through these, and say that it's a stranger.
  const disguises = {
    "an account with a number (M…)": pay(new S.MuxedAccount(new S.Account(thief.publicKey(), "0"), "7").accountId()),
    "a wallet with a number (W…)": pay(stampedAddress({ address: strangerAddress() }, 7n)),
    "under a payment to her grocer": smuggle(wallet, key, lastLedger, [paying(grocer), paying(thief.publicKey())]),
  };
  const disguised = await Promise.all(Object.entries(disguises).map(async ([name, operation]) => ({ name, code: await answerTo(operation) })));

  const jobs = [];
  const missing = [];
  for (const [room, [{ contract, names }, calls]] of Object.entries(rooms)) {
    missing.push(...names.filter((name) => !calls[name]).map((name) => `${room}: ${name}`));
    for (const [method, args] of Object.entries(calls)) {
      for (const [way, consent] of Object.entries(ways)) {
        const call = { wallet, contract, method, args, lastLedger };
        const operation = async () =>
          consent ? signedCall({ ...call, ...consent }) : S.Operation.invokeContractFunction({ contract, function: method, args, auth: [] });
        jobs.push({ room, method, way, run: async () => wouldDo(await operation()) });
      }
    }
  }
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const answer = await job.run();
      job.answer = refused(answer) ? answer.error.split("\n")[0] : null;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { week, control, disguised, jobs, missing, rooms: Object.keys(rooms) };
}
