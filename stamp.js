// A drawing becomes a secret seal; the seal makes one-time payment stamps.
//
//   seal  = SHA-256( strokes as JSON ‖ 16 random bytes )
//   stamp = r ‖ HMAC-SHA-256( seal, "inkling:" ‖ r )[0..4]        r = 4 random bytes
//
// The two phones share the seal once; it never goes on chain, and a new phone gets a new one.
// Each stamp is a 64-bit number that rides inside a fresh Stellar W… address (CAP-84) and
// comes back to her phone in the USDC transfer event as `to_muxed_id`.
//
// WebCrypto only, no dependencies: the same file runs in browsers and in Node.

const { subtle } = globalThis.crypto;
const PREFIX = new TextEncoder().encode("inkling:");

/** $0.50 in USDC units (7 decimals). Less never lights a drawing, so Elif's phone doesn't stamp less either. */
export const MIN_AMOUNT = 5_000_000n;

export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Strokes are [[x, x, …], [y, y, …]]. @returns {Promise<Uint8Array>} the 32-byte seal */
export async function makeSeal(strokes, salt = randomBytes(16)) {
  if (!strokes.some(([xs]) => xs.length > 0)) throw new Error("empty drawing");
  const drawing = new TextEncoder().encode(JSON.stringify(strokes));
  return new Uint8Array(await subtle.digest("SHA-256", join(drawing, salt)));
}

async function tag(seal, r) {
  const key = await subtle.importKey("raw", seal, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await subtle.sign("HMAC", key, join(PREFIX, r))).slice(0, 4);
}

/** A stamp for one payment. @returns {Promise<bigint>} an unsigned 64-bit number */
export async function newStamp(seal, r = randomBytes(4)) {
  return new DataView(join(r, await tag(seal, r)).buffer).getBigUint64(0);
}

/** Was this number made from this seal? An address holds 64 bits, so a bigger number never was. */
export async function fits(seal, stamp) {
  if (BigInt.asUintN(64, BigInt(stamp)) !== BigInt(stamp)) return false;
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(stamp));
  const expected = await tag(seal, bytes.slice(0, 4));
  return expected.every((byte, i) => byte === bytes[4 + i]);
}

/**
 * Her phone's decision, one payment at a time and in ledger order.
 *   "lit"      Elif's stamp, first time
 *   "copy"     a stamp that was already used
 *   "small"    an unused stamp on less than $0.50; it stays unused
 *   "unknown"  no stamp, or one this seal did not make
 * The money is hers in every case. Only the light differs.
 *
 * `used` are the stamps that have lit it before, as BigInts. Keep them as long as the seal: to a phone that has forgotten
 * them, a copy is new.
 */
export function createPhone(seal, used = new Set()) {
  let queue = Promise.resolve();

  async function judge({ id, amount }) {
    if (id === undefined || id === null || !(await fits(seal, id))) return "unknown";
    const stamp = BigInt(id);
    if (used.has(stamp)) return "copy";
    if (BigInt(amount) < MIN_AMOUNT) return "small";
    used.add(stamp);
    return "lit";
  }

  return {
    receive(payment) {
      const verdict = queue.then(() => judge(payment));
      queue = verdict.catch(() => {});
      return verdict;
    },
  };
}
