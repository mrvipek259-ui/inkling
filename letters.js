// What a text is to someone who can't read: loops of ink, for ten seconds of not being able to read.
// Every loop stands where a letter would, a tall one for a tall letter, so a line keeps its words and their lengths.
// The line is at 10; small loops reach up to about 2, tall ones to -5.

/** One loop of the pen, [width, path]: up to `top` and back down to the line, where the next one goes on. */
function loop(width, top) {
  const at = (part, y) => `${(width * part).toFixed(1)} ${y.toFixed(1)}`;
  return [width, `M0 10C${at(0.62, 9.6)} ${at(0.98, top + 4.6)} ${at(0.8, top + 1.6)}S${at(0.24, top - 0.6)} ${at(0.24, (top + 10) / 2)} ${at(0.56, 10)} ${at(1, 10)}`];
}
const LOOPS = [
  [/[.,?!]/, [3, "M1.6 9.6V10.4"]],
  [/[bdfhklt]/, loop(8.4, -5)],
  [/[\d$]/, loop(9.4, -2.6)],
  [/[gpqvy]/, loop(10.4, -0.6)],
  [/[mnw]/, loop(8.6, 0.2)],
  [/[aou]/, loop(10, 1.6)],
  [/./, loop(7.6, 2.8)], // the rest, and any other script: a browser may have translated the page
];
const SPACE = 8, ABOVE = 7, HEIGHT = 23;

/** Where every loop of a line stands. */
function lay(text) {
  const loops = [];
  let x = 1;
  [...text.toLowerCase()].forEach((character, i) => {
    if (character !== " ") {
      const [width, path] = LOOPS.find(([letters]) => letters.test(character))[1];
      loops.push({ i, x, path });
      x += width;
    } else x += SPACE;
  });
  return { loops, width: x };
}

const line = (width, size, bold, inside) =>
  `<svg width="${(width * size).toFixed(1)}" height="${HEIGHT * size}" viewBox="0 ${-ABOVE} ${width.toFixed(1)} ${HEIGHT}" fill="none"` +
  ` stroke="currentColor" stroke-width="${bold ? 2 : 1.3}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${inside}</svg>`;
const spread = (bold) => (bold ? 0.42 : 0.3);

/** An SVG of one line. Drawing every loop twice, a hair apart, gives thick and thin strokes, as a pen has. */
export function write(text, size = 1, bold = false) {
  const { loops, width } = lay(text), paths = loops.map(({ x, path }) => `<path transform="translate(${x.toFixed(1)})" d="${path}"/>`).join("");
  return line(width, size, bold, [-1, 1].map((side) => `<g transform="translate(${side * spread(bold)})">${paths}</g>`).join(""));
}

/** The same for a line that could be read a moment ago: every loop in a group with its number, `from` on, so that they can come one by one. */
export function signs(text, size, { from = 0 } = {}) {
  const { loops, width } = lay(text);
  const groups = loops.map(({ i, x, path }) => `<g style="--i: ${from + i}">${[-1, 1].map((side) => `<path transform="translate(${(x + side * spread(false)).toFixed(2)})" d="${path}"/>`).join("")}</g>`);
  return line(width, size, false, groups.join(""));
}
