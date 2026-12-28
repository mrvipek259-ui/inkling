// "Why not just look at who sent it?" Because many payments come from an address that pays for lots of people.
// This counts them on Stellar's main network. It only reads, keeps no addresses and prints totals.
//
//   node scripts/shared-senders.mjs [days back, default 0]
//
// It looks at eight moments spread over two days, 2,000 payment records each, and keeps the plain USDC payments
// of $1 or more: no swaps, no contract calls. "Shared" means at least ten different receivers in the sample.
import "./plain-errors.mjs";

const HORIZON = "https://horizon.stellar.org";
const USDC = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const LEDGERS_A_DAY = 17280;
const MOMENTS = 8;
const PAGES = 10;
const SHARED = 10;

const daysBack = Number(process.argv[2] ?? 0);

async function read(path, tries = 4) {
  const response = await fetch(HORIZON + path);
  if (response.ok) return (await response.json())._embedded.records;
  if (tries === 1 || (response.status < 500 && response.status !== 429)) throw new Error(`Horizon answered ${response.status}`);
  await new Promise((done) => setTimeout(done, 1000 * (5 - tries)));
  return read(path, tries - 1);
}

async function moment(ledger) {
  const found = [];
  let cursor = String(BigInt(ledger) << 32n);
  for (let page = 0; page < PAGES; page++) {
    const records = await read(`/payments?order=asc&limit=200&cursor=${cursor}`);
    if (!records.length) break;
    cursor = records.at(-1).paging_token;
    found.push(...records.filter((r) => r.type === "payment" && r.asset_issuer === USDC && r.from !== r.to && Number(r.amount) >= 1));
  }
  return found;
}

const [newest] = await read("/ledgers?order=desc&limit=1");
const end = newest.sequence - daysBack * LEDGERS_A_DAY;
const ledgers = Array.from({ length: MOMENTS }, (_, i) => end - Math.round(((i + 0.05) * 2 * LEDGERS_A_DAY) / MOMENTS));
const payments = (await Promise.all(ledgers.map(moment))).flat();

const receivers = Map.groupBy(payments, (payment) => payment.from);
const reach = new Map([...receivers].map(([from, sent]) => [from, new Set(sent.map((payment) => payment.to)).size]));
const shared = payments.filter((payment) => reach.get(payment.from) >= SHARED);
const days = payments.map((payment) => payment.created_at.slice(0, 10)).sort();

console.log(`${payments.length} plain USDC payments of $1 or more, ${days[0]} to ${days.at(-1)}`);
console.log(`${((100 * shared.length) / payments.length).toFixed(1)}% came from ${new Set(shared.map((payment) => payment.from)).size} wallet(s) that paid ${SHARED} or more addresses`);
console.log(`the widest one paid ${Math.max(...reach.values())} addresses`);
console.log("We don't know who runs those wallets.");
