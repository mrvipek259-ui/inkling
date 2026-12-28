// You have her phone. How much can you steal?
//
//   node scripts/rob.mjs phone.json      phone.json comes from the page: "Save phone.json"
//
// The file holds the key her phone pays with, a throwaway key on the test network. This script tries that key six
// ways, with fees from an account of its own. What her wallet refuses goes on the ledger as failed, as long as she
// has something left to spend this week; without that the network gives no estimate to send it with, and the script
// says so. Then it tries every door in doors.mjs. The answers come from the network, not from us.
import { addPerson, newestLedger, pay, signWithPhone, strangerAddress, takePhone, USDC_CONTRACT, WEEKLY_LIMIT } from "../public/chain.js";
import { dollars } from "../public/chain-common.js";
import { onLedger, surprises, tryEveryDoor, whereItIs } from "./doors.mjs";
import { savedPhone } from "./saved-phone.mjs";

const phone = await savedPhone("wallet", "grocer", "everyday");
const wallet = await takePhone(phone);
const you = strangerAddress();
const { Address, nativeToScVal } = globalThis.StellarSdk; // chain.js brings it
const her = new Address(wallet.address).toScVal();
const dollar = nativeToScVal(10_000_000n, { type: "i128" });
const untilLedger = nativeToScVal((await newestLedger()) + 1000, { type: "u32" });

const answers = {
  paid: "went through",
  stranger: "refused: not on her list",
  limit: `refused: over $${WEEKLY_LIMIT} in a week`,
  empty: "refused: her wallet doesn't hold that much",
  owners: "refused: someone new takes her lock and Elif's key together",
  payonly: "refused: this key can pay, nothing else",
};
const attempts = [
  ["send yourself $1", ["stranger"], () => pay(wallet, you, 1)],
  ["pay her grocer $1", ["paid", "limit", "empty"], () => pay(wallet, wallet.grocer, 1)],
  // More than a whole week's money. Her wallet looks at the week before the money, so nothing excuses another answer.
  [`pay her grocer $${WEEKLY_LIMIT + 1}`, ["limit"], () => pay(wallet, wallet.grocer, WEEKLY_LIMIT + 1)],
  ["add yourself to her list", ["owners"], () => addPerson(wallet, you, { alone: true })],
  ["get approved to spend $1", ["payonly"], () => signWithPhone(wallet, USDC_CONTRACT, "approve", [her, new Address(you).toScVal(), dollar, untilLedger])],
  ["burn $1 out of spite", ["payonly"], () => signWithPhone(wallet, USDC_CONTRACT, "burn", [her, dollar])],
];

console.log(`her wallet  ${wallet.address}\n`);
const everyDoor = tryEveryDoor(phone); // only questions, so they can run next to the payments
everyDoor.catch(() => {}); // awaited below
const tries = [], odd = [];
for (const [name, expected, attempt] of attempts) {
  const { code, receipt, error } = await attempt().then((receipt) => ({ code: "paid", receipt }), (error) => ({ code: error.code, error }));
  tries.push({ name, expected, code });
  console.log(`${name.padEnd(24)} ${answers[code] ?? code}${error ? `   (${error.message})` : ""}`);
  const trace = error?.trace?.then(({ hash }) => onLedger(hash), (silence) => {
    if (silence.code === "refused") odd.push(`${name}: the network said no, and then it didn't`);
    return silence.message;
  });
  console.log(`${" ".repeat(24)} ${(await trace) ?? whereItIs(code, receipt)}`);
}

console.log("\nEvery function that can change her wallet, its rules or its dollars, five ways each (asked, not sent):");
const answersToAll = await everyDoor;
const { week, control, disguised, rooms, jobs } = answersToAll;
console.log(`${"her limit, on the ledger".padEnd(24)} $${dollars(week.spending_limit)} in ${week.period_ledgers / 17280} days`); // a ledger closes about every five seconds
console.log(`${"her grocer, to compare".padEnd(24)} ${control === "paid" ? "would go through" : (answers[control] ?? control)}`);
for (const room of rooms) {
  const tried = jobs.filter((job) => job.room === room);
  const refused = tried.filter((job) => job.answer);
  console.log(`${room.padEnd(24)} ${refused.length} of ${tried.length} refused   ${[...new Set(tried.map((job) => job.method))].join(", ")}`);
}
const seenThrough = disguised.filter(({ code }) => code === "stranger");
console.log(`${"you, in disguise".padEnd(24)} ${seenThrough.length} of ${disguised.length} refused   ${disguised.map(({ name }) => name).join(", ")}`);

odd.push(...surprises({ ...answersToAll, tries }));
console.log(odd.length ? `\nNot what we expected. Please tell us:\n  ${odd.join("\n  ")}` : "\nWith her phone you can pay her grocer. Nothing else moves her money.");
process.exit(odd.length ? 1 : 0);
