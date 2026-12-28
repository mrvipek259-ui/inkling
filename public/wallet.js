// Her wallet is OpenZeppelin's smart account, whose code is already on the test network. We wrote no
// contract: this file fills in its forms and signs them. It never talks to the network itself.
//
//   owners     her lock and Elif's key; both have to sign to change anything about the wallet
//   everyday   the key her phone pays with; it can only send test dollars, up to a weekly limit,
//              and only to the people on her list
//
// The forms: https://github.com/OpenZeppelin/stellar-contracts/tree/v0.8.0/packages/accounts/src
import "./vendor/stellar-sdk.min.js"; // Stellar's own library; it puts itself in globalThis.StellarSdk

const S = globalThis.StellarSdk;
const { Address, Operation, StrKey, xdr } = S;

const NETWORK = S.Networks.TESTNET;

// What we stand on. All of it was on the test network before us, and nobody can change it there.
const ACCOUNT_CODE = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const SIGNATURE_CHECK = "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4"; // built with the 0.7.2 toolchain
const SPENDING_LIMIT = "CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5";
const RECIPIENT_LIST = "CALOASHIS6YLPDSCMUZHLEAD6O6HTKQL7Q5U337USGJCI3NKCJMMVFVQ"; // 0.9.0-rc.1, built by the CODEPIN team

const WEEK = 7 * 17280; // the limit counts ledgers, about one every five seconds
export const OWNERS_RULE = 0;
export const EVERYDAY_RULE = 1;

const address = (a) => new Address(a).toScVal();
const u32 = (n) => S.nativeToScVal(n, { type: "u32" });
const i128 = (n) => S.nativeToScVal(n, { type: "i128" });
const symbol = (text) => xdr.ScVal.scvSymbol(text);
const bytes = (b) => xdr.ScVal.scvBytes(Uint8Array.from(b));
const list = (items) => xdr.ScVal.scvVec(items);
const map = (pairs) => xdr.ScVal.scvMap(pairs.map(([key, val]) => new xdr.ScMapEntry({ key, val })));
/** The network refuses a map or a struct whose keys are out of order. */
const inOrder = (pairs, name) => pairs.map((pair) => [name(pair[0]), pair]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, pair]) => pair);
const struct = (fields) => map(inOrder(Object.entries(fields), String).map(([name, value]) => [symbol(name), value]));
const byKey = (pairs) => map(inOrder(pairs, (key) => key.toXDR("hex")));
const signer = (key) => list([symbol("External"), address(SIGNATURE_CHECK), bytes(key.rawPublicKey())]);
export const forms = { address, u32, i128, symbol, bytes, list, map, struct, byKey, signer };

/** The address follows from who opens the wallet and a salt, so money can wait there before the wallet exists. */
export function walletAddress(opener, salt) {
  const contractIdPreimage = xdr.ContractIdPreimage.contractIdPreimageFromAddress(
    new xdr.ContractIdPreimageFromAddress({ address: new Address(opener).toScAddress(), salt }),
  );
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({ networkId: S.hash(NETWORK), contractIdPreimage }),
  );
  return StrKey.encodeContract(S.hash(preimage.toXDR()));
}

export const openOperation = (opener, salt, owners) =>
  Operation.createCustomContract({
    address: new Address(opener),
    salt,
    wasmHash: Uint8Array.from(ACCOUNT_CODE.match(/../g), (pair) => parseInt(pair, 16)),
    constructorArgs: [list(owners.map(signer)), map([])],
  });

/** What a key signs: the network's own payload, for this wallet, under this rule. */
export const digest = (wallet, payload, rule) =>
  S.hash(struct({ account: address(wallet), context_rule_ids: list([u32(rule)]), signature_payload: bytes(payload) }).toXDR());

/** One call that needs the wallet's consent, with the signatures already in it. */
export async function signedCall({ wallet, contract, method, args, rule, signers, lastLedger, nonce = newNonce() }) {
  const request = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
      new xdr.SorobanAddressCredentials({
        address: new Address(wallet).toScAddress(),
        nonce,
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: method, args }),
      ),
      subInvocations: [],
    }),
  });
  const sign = async (_, payload) => {
    const signed = digest(wallet, payload, rule);
    const signatures = byKey(signers.map((key) => [signer(key), bytes(key.sign(signed))]));
    return { signatureScVal: struct({ context_rule_ids: list([u32(rule)]), signers: signatures }) };
  };
  const consent = await S.authorizeEntry(request, sign, lastLedger, NETWORK);
  return Operation.invokeContractFunction({ contract, function: method, args, auth: [consent] });
}

export const newNonce = () => crypto.getRandomValues(new BigInt64Array(1))[0];
/** Where the network writes down that it has used up a consent, so that it takes none twice. That stays there for an hour at least. */
export const consentPlace = (wallet, nonce) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(wallet).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce })),
      durability: xdr.ContractDataDurability.temporary,
    }),
  );

/** Both owners give the everyday key its one job: `token`, `weekly` units of it at most, to `people` only. */
export const everydayRule = ({ wallet, owners, everyday, token, weekly, people, lastLedger, nonce }) =>
  signedCall({
    wallet,
    contract: wallet,
    method: "add_context_rule",
    args: [
      list([symbol("CallContract"), address(token)]),
      xdr.ScVal.scvString("everyday"),
      xdr.ScVal.scvVoid(), // never expires
      list([signer(everyday)]),
      byKey([
        [address(SPENDING_LIMIT), struct({ spending_limit: i128(weekly), period_ledgers: u32(WEEK) })],
        [address(RECIPIENT_LIST), struct({ recipients: list(people.map(address)) })],
      ]),
    ],
    rule: OWNERS_RULE,
    signers: owners,
    lastLedger,
    nonce,
  });

/** She pays with the everyday key. */
export const paymentCall = ({ wallet, everyday, token, to, amount, lastLedger, nonce }) =>
  signedCall({
    wallet,
    contract: token,
    method: "transfer",
    args: [address(wallet), address(to), i128(amount)],
    rule: EVERYDAY_RULE,
    signers: [everyday],
    lastLedger,
    nonce,
  });

/** Puts one more person on the list. The network lets the owners do this, both together, and nobody else. */
export const addPersonCall = ({ wallet, person, signers, byOwners, lastLedger, nonce }) =>
  signedCall({
    wallet,
    contract: RECIPIENT_LIST,
    method: "add_recipient",
    args: [address(person), u32(EVERYDAY_RULE), address(wallet)],
    rule: byOwners ? OWNERS_RULE : EVERYDAY_RULE,
    signers,
    lastLedger,
    nonce,
  });
