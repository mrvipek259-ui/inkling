// The invite: how the drawing and the secret get from her mother's phone to Elif's.
// It travels in the part of a link after "#", which browsers never send to a server:
//
//   …/#elif=<her wallet's address>.<the seal>.<the drawing>.<a checksum>
//
// Whoever holds the link can stamp payments as Elif, so in real life it goes from hand to hand.

const POINTS = 90; // enough for a flower or a face, and few enough for a code that a phone camera can read
const STROKES = 30; // with all of somebody's hair, no points would be left for the rest
const LONGEST = ((STROKES + 2 * POINTS) * 4) / 3; // letters: a byte for each stroke, two for each point
const SHEET = 300; // drawings live on a 300 × 300 sheet

const toText = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const toBytes = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

/** CRC-16, the one Stellar's addresses carry too. */
function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}
/** So that a link that lost a few letters on the way isn't taken for a whole one. */
const checksum = (text) => crc16(new TextEncoder().encode(text)).toString(16).padStart(4, "0");

const CONTRACT = 16; // what a contract's address begins with
/** An address is 35 bytes in base 32: what kind it is, the address itself, and the checksum of both in the last two. */
function isContract(text) {
  const bytes = [];
  let bits = 0, held = 0;
  for (const letter of text) {
    held = (held << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter);
    bits += 5;
    if (bits >= 8) bytes.push((held >> (bits -= 8)) & 0xff);
  }
  return bytes[0] === CONTRACT && crc16(bytes.slice(0, 33)) === (bytes[33] | (bytes[34] << 8));
}

export function writeInvite({ wallet, seal, strokes }) {
  const drawing = simplify(strokes).flatMap(([xs, ys]) => [xs.length, ...xs.flatMap((x, i) => [toByte(x), toByte(ys[i])])]);
  const invite = `${wallet}.${toText(seal)}.${toText(drawing)}`;
  return `#elif=${invite}.${checksum(invite)}`;
}

/** Returns null for anything that isn't a whole invite. Anyone can write a link, so nothing in it is taken for granted. */
export function readInvite(hash) {
  const [, invite, wallet, seal, drawing, sum] = /^#elif=((C[A-Z2-7]{55})\.([\w-]{43})\.([\w-]+))\.(\w{4})$/.exec(hash) ?? [];
  if (!invite || checksum(invite) !== sum || !isContract(wallet)) return null;
  if (drawing.length > LONGEST || drawing.length % 4 === 1) return null; // no bytes make that many letters
  const bytes = toBytes(drawing);
  const strokes = [];
  for (let at = 0; at < bytes.length; ) {
    const count = bytes[at++];
    if (!count || at + 2 * count > bytes.length) return null;
    const points = Array.from({ length: count }, (_, i) => [bytes[at + 2 * i], bytes[at + 2 * i + 1]].map(fromByte));
    strokes.push([points.map(([x]) => x), points.map(([, y]) => y)]);
    at += 2 * count;
  }
  return { wallet, seal: toBytes(seal), strokes };
}

const toByte = (x) => Math.max(0, Math.min(255, Math.round((x / SHEET) * 255)));
const fromByte = (b) => Math.round((b / 255) * SHEET);

const gap = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);

/** Drops the points that matter least until the drawing fits. Only the picture gets lighter: the seal was made before. */
function simplify(strokes) {
  const lines = thin(strokes.filter(([xs]) => xs.length).map(([xs, ys]) => xs.map((x, i) => [x, ys[i]])));
  for (let tolerance = 0.5; ; tolerance *= 1.3) {
    const lighter = lines.map((points) => keep(points, tolerance));
    if (lighter.flat().length <= POINTS) return lighter.map((points) => [points.map(([x]) => x), points.map(([, y]) => y)]);
  }
}

/**
 * Of too many lines it takes the longest, and then always the one that goes farthest from all it has. So both eyes stay,
 * and of a hundred hairs there are fewer everywhere, which nobody misses.
 */
function thin(lines) {
  if (lines.length <= STROKES) return lines;
  const rough = lines.map((points) => keep(points, 2)), taken = new Set(), apart = lines.map(() => Infinity);
  const long = rough.map((points) => points.slice(1).reduce((sum, point, i) => sum + gap(points[i], point), 0));
  let next = long.indexOf(Math.max(...long));
  while (taken.size < STROKES && apart[next] > 0) {
    taken.add(next);
    rough.forEach((points, i) => (apart[i] = Math.min(apart[i], Math.max(...points.map((point) => beside(point, rough[next]))))));
    next = apart.indexOf(Math.max(...apart));
  }
  return lines.filter((_, i) => taken.has(i));
}
/** How far a point is from a line. */
const beside = (point, line) => Math.min(...line.map((end, i) => away(point, line[Math.max(0, i - 1)], end)));
/** And from the straight piece between two points. */
function away([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}

/** Ramer, Douglas and Peucker: keep the ends, and the farthest point in between if it is far enough. */
function keep(points, tolerance) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  let far = 0;
  points.forEach((point, i) => { if (away(point, a, b) > away(points[far], a, b)) far = i; });
  if (away(points[far], a, b) <= tolerance) return [a, b];
  return [...keep(points.slice(0, far + 1), tolerance), ...keep(points.slice(far), tolerance).slice(1)];
}
