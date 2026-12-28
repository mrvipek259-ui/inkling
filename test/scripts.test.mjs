// The scripts, given something that is no good: they say so in a sentence and never ask the network.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { surprises, whereItIs } from "../scripts/doors.mjs";
import { start } from "./chrome.mjs";

const wallet = "CBMMIJ6LWM2DW7OPBLMX6L4DXNFLBXTZ3HLIU4A53YO2URGRISVWUMGO";
const phone = { wallet, grocer: wallet, seal: "ab".repeat(32), everyday: globalThis.StellarSdk.Keypair.random().secret() }; // doors.mjs brings the library
const run = (script, ...files) =>
  new Promise((done) => execFile(process.execPath, [`scripts/${script}.mjs`, ...files], (error, out, said) => done({ code: error?.code, said: out + said })));

test("a phone.json that is missing or damaged gets a sentence, not a stack of code", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "inkling-"));
  t.after(() => rm(folder, { recursive: true }));
  const file = join(folder, "phone.json");
  const answers = async (scripts) => (await Promise.all(scripts.map((script) => run(script, file)))).map(({ code, said }) => {
    assert.equal(code, 1);
    assert.equal(said.trim().split("\n").length, 1, said);
    return said;
  });
  const both = ["verify", "rob"];
  for (const said of await answers(both)) assert.match(said, /there is no file .*phone\.json\. .* in your downloads/);
  await writeFile(file, "hello");
  for (const said of await answers(both)) assert.match(said, /not a phone\.json from the page/);
  for (const nothing of ["null", "[]", "{}"]) {
    await writeFile(file, nothing);
    assert.match((await answers(["verify"]))[0], /no good "wallet", "seal" in it/);
  }
  await writeFile(file, JSON.stringify({ ...phone, seal: "abc", everyday: undefined }));
  const [verify, rob] = await answers(both);
  assert.match(verify, /no good "seal" in it/);
  assert.match(rob, /no good "everyday" in it/);
  const typo = wallet.replace("M", "N"); // one wrong letter in an address
  await writeFile(file, JSON.stringify({ ...phone, wallet: `${wallet}AA` }));
  for (const said of await answers(both)) assert.match(said, /no good "wallet" in it/);
  await writeFile(file, JSON.stringify({ ...phone, wallet: typo, grocer: typo, everyday: `S${"A".repeat(55)}` }));
  assert.match((await answers(["rob"]))[0], /no good "wallet", "grocer", "everyday" in it/);
});

test("rob.mjs tells an open door from a closed one, and a refusal from a mistake of ours", () => {
  const closed = { room: "her wallet", method: "upgrade", way: "with your own key", answer: "HostError: Error(Auth, InvalidAction)" };
  const burn = { name: "burn $1", expected: ["payonly"], code: "payonly" };
  const well = {
    tries: [burn, { name: "pay her grocer $1", expected: ["paid", "limit"], code: "paid" }],
    week: { spending_limit: 200_000_000n, period_ledgers: 120_960 },
    control: "paid",
    disguised: [{ name: "a mask", code: "stranger" }],
    jobs: [closed, { ...closed, method: "clawback", answer: "HostError: Error(Contract, #10)" }],
    missing: [],
  };
  assert.deepEqual(surprises(well), []);
  for (const [change, said] of [
    [{ tries: [{ ...burn, code: "paid" }] }, /^burn \$1: GOT THROUGH$/],
    [{ tries: [{ ...burn, code: "stranger" }] }, /^burn \$1: stranger$/],
    [{ week: { ...well.week, spending_limit: 210_000_000n } }, /her limit isn't \$20 in 7 days/],
    [{ week: { ...well.week, period_ledgers: 17_280 } }, /her limit isn't/],
    [{ control: "stranger" }, /can't pay her grocer/],
    [{ disguised: [{ name: "a mask", code: "paid" }] }, /^a mask: GOT THROUGH$/],
    [{ jobs: [closed, { ...closed, answer: null }] }, /upgrade, with your own key: GOT THROUGH$/],
    [{ jobs: [{ ...closed, answer: "HostError: Error(Value, UnexpectedType)" }] }, /UnexpectedType/],
    [{ jobs: [{ ...closed, answer: "HostError: Error(Contract, #10)" }] }, /#10/], // a reason that only counts for clawback
    [{ missing: ["her wallet: give_away"] }, /no try for her wallet: give_away/],
  ]) {
    const found = surprises({ ...well, ...change });
    assert.equal(found.length, 1, String(said));
    assert.match(found[0], said);
  }
});

test("rob.mjs says where a try can be seen, and that nothing left her wallet only if nothing did", () => {
  assert.match(whereItIs("paid", { hash: "ab12", link: "the Lab" }), /^https:.*\/ab12$/);
  assert.match(whereItIs("paid", { hash: "ab12", link: null }), /somebody else's transaction/); // we don't know which
  assert.match(whereItIs("slow"), /may still arrive/);
  for (const code of ["busy", "offline"]) assert.equal(whereItIs(code), "nothing left her wallet");
});

test("pay.mjs takes a whole address and up to $100, and says what is wrong with anything else", async () => {
  const address = /isn't a whole W… or C… address/, amount = /above 0 and up to 100/;
  const tries = [[[], /^usage: node scripts\/pay\.mjs W… \[dollars\]\n$/], [["W123"], address], [[wallet.replace("M", "N")], address]];
  for (const wrong of ["0", "-5", "101", "1e2", "0x5", "five", ""]) tries.push([[wallet, wrong], amount]);
  await Promise.all(tries.map(async ([words, answer]) => {
    const { code, said } = await run("pay", ...words);
    assert.equal(code, 2, words.join(" "));
    assert.match(said, answer);
    assert.equal(said.trim().split("\n").length, 1, said);
  }));
});

test("when a script fails it says what to do next, and nobody is told to pay again while the first may still arrive", async () => {
  const says = (code) => new Promise((done) => {
    const fails = `throw Object.assign(new Error("no luck"), { code: "${code}" })`;
    execFile(process.execPath, ["--import", "./scripts/plain-errors.mjs", "-e", fails], (error, out, said) => done(said.trim()));
  });
  for (const code of ["busy", "offline"]) assert.match(await says(code), /^Stopped: no luck\n.*Try again in a minute\.$/);
  assert.match(await says("slow"), /^Stopped: no luck\nIt may still arrive\. Look at her wallet before you try that again\.$/);
});

test("without a file they say how to use them", async () => {
  for (const script of ["verify", "rob"]) {
    const { code, said } = await run(script);
    assert.equal(code, 2);
    assert.equal(said, `usage: node scripts/${script}.mjs ~/Downloads/phone.json\n`);
  }
});

test("server.mjs takes another port when its own is taken, and prints the one that works", async (t) => {
  const taken = createServer().listen(0, "127.0.0.1");
  await once(taken, "listening");
  const { port } = taken.address();
  const { running, heard } = start(process.execPath, ["server.mjs"], /Inkling: (http:\S+)/, { env: { ...process.env, PORT: port } });
  t.after(() => (running.kill(), taken.close()));
  const address = await heard;
  assert.notEqual(new URL(address).port, String(port));
  assert.match(await (await fetch(address)).text(), /<title>Inkling/);
});
