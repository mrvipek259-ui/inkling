// A QR code for one link, so that a phone can become Elif's. Bytes only, error correction level L.
// The standard: ISO/IEC 18004.

const CHECKS = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28]; // check bytes per block, by version
const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];
const LARGEST = 20;

/** → { size, path }: an SVG path of the dark squares, on a size × size grid without the white border it needs. */
export function qr(text) {
  const grid = encode(new TextEncoder().encode(text));
  let path = "";
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const from = x;
      while (row[x] === 1) x++;
      if (x > from) path += `M${from} ${y}h${x - from}v1h${from - x}z`;
    }
  });
  return { size: grid.length, path };
}

export function encode(data) {
  let version = 1;
  while (version <= LARGEST && capacity(version) < data.length + (version < 10 ? 2 : 3)) version++;
  if (version > LARGEST) throw new Error("too long for a code a phone can read");
  const drawings = Array.from({ length: 8 }, (_, mask) => draw(version, mask, codewords(version, data)));
  return drawings.reduce((best, grid) => (penalty(grid) < penalty(best) ? grid : best));
}

/** Squares left for data and checks once the fixed patterns are in place, in bytes. */
function room(version) {
  let squares = (16 * version + 128) * version + 64;
  if (version > 1) {
    const marks = Math.floor(version / 7) + 2;
    squares -= (25 * marks - 10) * marks - 55;
    if (version > 6) squares -= 36;
  }
  return squares >> 3;
}
const capacity = (version) => room(version) - CHECKS[version] * BLOCKS[version];

/** The message, padded, cut into blocks, each with its checks, and shuffled together. */
function codewords(version, data) {
  const bits = [];
  const push = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(0b0100, 4); // bytes
  push(data.length, version < 10 ? 8 : 16);
  data.forEach((byte) => push(byte, 8));
  const total = capacity(version);
  push(0, Math.min(4, total * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < total * 8; pad ^= 0xec ^ 0x11) push(pad, 8);
  const bytes = Array.from({ length: total }, (_, i) => parseInt(bits.slice(8 * i, 8 * i + 8).join(""), 2));

  const count = BLOCKS[version];
  const short = Math.floor(total / count);
  const shorts = count - (total % count);
  const blocks = Array.from({ length: count }, (_, i) => bytes.splice(0, short + (i < shorts ? 0 : 1)));
  const checks = blocks.map((block) => remainder(block, CHECKS[version]));
  const shuffle = (rows) => Array.from({ length: Math.max(...rows.map((row) => row.length)) }, (_, i) => rows.map((row) => row[i])).flat().filter((byte) => byte !== undefined);
  return [...shuffle(blocks), ...shuffle(checks)];
}

/** Multiplication in the field the checks are computed in. */
function times(a, b) {
  let product = 0;
  for (; b; b >>= 1, a = (a << 1) ^ (a & 0x80 ? 0x11d : 0)) if (b & 1) product ^= a;
  return product;
}

/** Reed and Solomon: what is left after dividing the block by a polynomial of the given degree. */
function remainder(block, degree) {
  let divisor = [1];
  for (let i = 0, root = 1; i < degree; i++, root = times(root, 2)) {
    divisor = [...divisor, 0].map((c, j) => c ^ (j ? times(divisor[j - 1], root) : 0));
  }
  const left = new Array(degree).fill(0);
  for (const byte of block) {
    const factor = byte ^ left.shift();
    left.push(0);
    divisor.slice(1).forEach((c, j) => { left[j] ^= times(c, factor); });
  }
  return left;
}

const MASKS = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

function draw(version, mask, bytes) {
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => new Array(size).fill(undefined));
  const set = (x, y, dark) => { if (x >= 0 && x < size && y >= 0 && y < size) grid[y][x] = dark ? 1 : 0; };
  const square = (cx, cy, reach, dark) => {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) set(cx + dx, cy + dy, dark(Math.max(Math.abs(dx), Math.abs(dy))));
  };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) square(x, y, 4, (d) => d !== 2 && d !== 4);
  const marks = places(version, size);
  for (const x of marks) for (const y of marks) {
    const corner = (x === 6 && y === 6) || (x === 6 && y === size - 7) || (x === size - 7 && y === 6);
    if (!corner) square(x, y, 2, (d) => d !== 1);
  }

  let format = 0b01000 | mask; // level L
  for (let i = 0, rest = format; i < 10; i++) { rest = (rest << 1) ^ ((rest >> 9) * 0x537); if (i === 9) format = ((format << 10) | rest) ^ 0x5412; }
  const bit = (i) => (format >> i) & 1;
  for (let i = 0; i < 6; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, 1);

  if (version > 6) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
    const label = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, (label >> i) & 1); set(b, a, (label >> i) & 1);
    }
  }

  let i = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5; // the dotted line takes a whole column
    const up = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) for (const x of [right, right - 1]) {
      const y = up ? size - 1 - step : step;
      if (grid[y][x] !== undefined) continue;
      const dark = i < bytes.length * 8 ? (bytes[i >> 3] >> (7 - (i & 7))) & 1 : 0;
      grid[y][x] = dark ^ (MASKS[mask](x, y) === 0 ? 1 : 0);
      i++;
    }
  }
  return grid;
}

/** Where the small squares go. */
function places(version, size) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => size - 7 - i * step).reverse()];
}

/** How hard the code would be to read: long runs, blocks, false corners, too dark or too light. */
function penalty(grid) {
  const size = grid.length;
  let score = 0;
  for (const lines of [grid, grid[0].map((_, x) => grid.map((row) => row[x]))]) {
    for (const line of lines) {
      const text = line.join("");
      for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
      score += 40 * ((text.match(/(?=10111010000)/g) ?? []).length + (text.match(/(?=00001011101)/g) ?? []).length);
    }
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) {
    const sum = grid[y][x] + grid[y - 1][x] + grid[y][x - 1] + grid[y - 1][x - 1];
    if (sum === 0 || sum === 4) score += 3;
  }
  const dark = grid.flat().reduce((sum, cell) => sum + cell, 0) / (size * size);
  return score + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}
