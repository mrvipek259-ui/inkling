// An alphabet nobody can read, for ten seconds of not being able to read. Drawn like a real
// typeface: one x-height, one pen, a few bowls and hooks that keep coming back.
// Each letter: [width, path]. x-height 0–10, ascenders to -4.6, descenders to 14.

const LETTERS = {
  a: [8, "M8 10V4A4 4 0 0 0 0 4V6.6H4.6"],
  e: [8, "M0 0V6A4 4 0 0 0 8 6V3.4H3.6"],
  i: [4.4, "M0 0V6.9A3.1 3.1 0 0 0 3.1 10H4.4"],
  o: [9, "M0 10V0H9V6A4 4 0 0 1 5 10H4.4V5.4"],
  u: [8.6, "M0 0V10H8.6M4.3 10V4.2A4.2 4.2 0 0 1 8.6 0"],
  m: [12, "M0 10V3A3 3 0 0 1 6 3V7A3 3 0 0 0 12 7V0"],
  n: [8.6, "M0 6V0H8.6V5.8A4.3 4.3 0 0 1 4.3 10H3.4M4.3 0V5.4"],
  t: [8, "M0-4.6V2.4A4 4 0 0 0 8 2.4V0M4 6.4V14"],
  r: [8, "M0 14V4A4 4 0 0 1 8 4V7"],
  s: [9, "M9 0V2.6A3.6 3.6 0 0 1 5.4 6.2H0M4.4 6.2V10H9"],
  k: [10.4, "M0-4.6H2.4V10M2.4 4.4A4 4 0 0 1 10.4 4.4V10H6.4"],
  l: [7, "M7-4.6H3.6A3.6 3.6 0 0 0 0-1V10H7"],
  d: [9.6, "M0 10V0H9.6V10M4.8 4V10"],
  g: [8.4, "M0 0V6A4.2 4.2 0 0 0 8.4 6V0M4.2 10.2V14.2H8.4"],
  v: [10, "M0 0A5 5 0 0 0 10 0M5 5V10H10"],
  y: [10, "M0 10A5 5 0 0 1 10 10M5 5V0H0"],
  0: [7, "M3.5-3A3.5 3.5 0 0 0 0 .5V6.5A3.5 3.5 0 0 0 7 6.5V.5M3.5 1V6"],
  5: [8, "M0-3H8L2.6 3.4A3.7 3.7 0 1 0 7.6 5.2"],
  4: [7, "M0-3V3.6A3.5 3.5 0 0 0 7 3.6V-3M3.5 7.1V10H7"],
  7: [7, "M7 10V.6A3.5 3.5 0 0 0 0 .6V3.4H7"],
  ".": [1.6, "M.8 9.2V10.6"],
};
const STAND_IN = { f: "t", b: "d", p: "r", c: "g", $: "7" }; // for what it has no letter for
const GAP = 3.1, SPACE = 6.6, ABOVE = 7, TALL = 23;

/** Where every letter of a line stands. */
function lay(text) {
  const letters = [];
  let x = 1;
  [...text.toLowerCase()].forEach((character, i) => {
    if (character !== " ") {
      const [width, path] = LETTERS[STAND_IN[character] ?? character] ?? LETTERS.o; // a browser may have translated the page
      letters.push({ i, x, path });
      x += width + GAP;
    } else x += SPACE;
  });
  return { letters, width: x };
}

const line = (width, size, bold, inside) =>
  `<svg width="${(width * size).toFixed(1)}" height="${TALL * size}" viewBox="0 ${-ABOVE} ${width.toFixed(1)} ${TALL}" fill="none"` +
  ` stroke="currentColor" stroke-width="${bold ? 2 : 1.3}" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;
const spread = (bold) => (bold ? 0.42 : 0.3);

/** An SVG of one line. Drawing every letter twice, a hair apart, gives thick stems and thin bars, as type has. */
export function write(text, size = 1, bold = false) {
  const { letters, width } = lay(text), paths = letters.map(({ x, path }) => `<path transform="translate(${x.toFixed(1)})" d="${path}"/>`).join("");
  return line(width, size, bold, [-1, 1].map((side) => `<g transform="translate(${side * spread(bold)})">${paths}</g>`).join(""));
}

/** The same for a line that could be read a moment ago: every letter in a group with its number, `from` on, so that they can come one by one. */
export function signs(text, size, { from = 0 } = {}) {
  const { letters, width } = lay(text);
  const groups = letters.map(({ i, x, path }) => `<g style="--i: ${from + i}">${[-1, 1].map((side) => `<path transform="translate(${(x + side * spread(false)).toFixed(2)})" d="${path}"/>`).join("")}</g>`);
  return line(width, size, false, groups.join(""));
}
