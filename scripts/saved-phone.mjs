// phone.json, as the page saves it. If something is wrong with the file, we say what, before anybody asks the network.
import "./plain-errors.mjs";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import "../public/vendor/stellar-sdk.min.js"; // Stellar's own library; it puts itself in globalThis.StellarSdk

const { StrKey } = globalThis.StellarSdk;
const PARTS = {
  wallet: (text) => StrKey.isValidContract(text),
  grocer: (text) => StrKey.isValidContract(text),
  seal: (text) => /^[0-9a-f]{64}$/.test(text),
  everyday: (text) => StrKey.isValidEd25519SecretSeed(text),
};

/** The phone in the file named on the command line, with at least the parts the script `needs`. */
export async function savedPhone(...needs) {
  const [, script, path] = process.argv;
  if (!path) {
    console.error(`usage: node scripts/${basename(script)} ~/Downloads/phone.json`);
    process.exit(2);
  }
  const text = await readFile(path, "utf8").catch(() => {
    throw new Error(`there is no file ${path}. The page's "Save phone.json" puts it in your downloads.`);
  });
  let phone;
  try {
    phone = JSON.parse(text);
  } catch {
    throw new Error(`${path} is not a phone.json from the page.`);
  }
  const bad = needs.filter((part) => typeof phone?.[part] !== "string" || !PARTS[part](phone[part]));
  if (bad.length) throw new Error(`${path} is not a whole phone.json: no good ${bad.map((part) => `"${part}"`).join(", ")} in it. Save it again from the page.`);
  return phone;
}
