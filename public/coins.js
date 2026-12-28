// A coin for every dollar: up out of the sender's phone, through the air for as long as the network
// takes, then down into hers, where they can be counted: side by side, or in piles of five.
import { arrived, calm, clamp, mix, smooth, wait } from "./time.js";

const CELL = 224, ACROSS = 6, FACE = 100; // the sheet of turning coins: a frame every 15°, face radius 100
const FLAT = 120; // the turn at which a coin lies on the floor
const R = 23.5; // a coin's radius on her screen
const THICK = 4.3; // how much higher the next coin of a pile lies
const EDGE = 0.55; // from the middle of a lying coin to its upper edge, in radiuses
const FLOOR = 540; // where the row lies
const SHELF = 484; // where earlier payments wait, in piles
const HOLDS = 20; // the shelf's five piles grow no higher than that: like her purse, it holds a hundred
const FALL = 0.46, HOPS = [[0.19, 15], [0.11, 4]]; // seconds, height
const POUR = 1.75; // seconds after which the last of them falls, however many there are

const HOME = { y: SHELF, size: 1, shade: 0 }; // the shelf's place, unless new piles need the room

const picture = (name) => Object.assign(new Image(), { src: `art/${name}.webp` });
const ready = (...images) => Promise.all(images.map((image) => image && arrived(image)));
const seconds = () => performance.now() / 1000;
/** How much of its way something has behind it. With less motion there is no way: it's there. */
const part = (past, takes) => (calm.matches ? 1 : clamp(past / takes));

export class Coins {
  #flying = [];
  #falling = [];
  #row = [];
  #stacks = [];
  #heights = [0, 0, 0, 0, 0]; // of the shelf's five piles
  #shelf = { from: HOME, to: HOME, start: 0 };
  #purse = [];
  #wanted = [];
  #rows = {};
  #light = 0;
  #sky = null;
  #running = false;
  #last = 0;
  #first = null;
  #shadow = shadow();

  /**
   * `route()` tells where both phones are right now, in the pixels of the air canvas. `onLand(i)` is the clink, and
   * `onCount()` hears that there are more or fewer of them on her screen.
   * Where no `lamp` will ever burn, the coins don't need their pictures by lamplight.
   */
  constructor({ air, tray, route, onLand, onCount, lamp = true }) {
    Object.assign(this, { air, tray, route, onLand, onCount });
    this.art = { dim: new Image(), restDim: picture("coin-rest-dim"), ...(lamp && { lit: new Image(), restLit: picture("coin-rest-lit") }) };
  }

  /** The coins at rest are small pictures and come at once. */
  lying() {
    return ready(this.art.restDim, this.art.restLit);
  }

  /** The two sheets of turning coins are large, and nothing turns before the first payment. */
  loaded() {
    const { dim, lit } = this.art;
    dim.src = "art/coin-dim.webp";
    if (lit) lit.src = "art/coin-lit.webp";
    return ready(dim, lit);
  }

  /** How many can be seen on her screen, those included that are just falling. */
  get count() {
    return this.#row.length + this.#falling.length + this.#purse.length + this.#wanted.length + this.#stacks.flat().filter(({ level }) => level < HOLDS).length;
  }

  resize({ air, tray }) {
    for (const [canvas, { width, height, sharp }] of [[this.air, air], [this.tray, tray]]) {
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      canvas.sharp = sharp;
    }
    this.#wake();
  }

  /** The lamp warms the coins too. */
  warm(level) {
    if (Math.abs(level - this.#light) < 0.02 && level !== 0) return;
    if (level === this.#light) return;
    this.#light = level;
    this.#wake();
  }

  /** Coins leave the sender's phone and glide toward hers. They never arrive on their own. */
  launch(count) {
    const now = seconds();
    this.#flying = Array.from({ length: count }, (_, i) => ({ i, born: now + i * 0.17, far: 0, speed: 0, landing: 0 }));
    this.#sky = null;
    this.#wake();
  }

  /** Nothing was sent: the coins go back where they came from. */
  async back() {
    if (!this.#flying.length) return;
    const now = seconds();
    for (const coin of this.#flying) coin.back = now + (this.#flying.length - 1 - coin.i) * 0.05;
    this.#wake();
    await wait(800);
    this.#flying = [];
    this.#wake();
  }

  /**
   * The network has the payment: the coins drop onto her floor, one by one or a handful at a time. Resolves when they lie still.
   * `flown` is for our own payment, whose coins are in the air; anyone else's just fall in.
   * `gap` is the time from one to the next, in seconds, as long as they aren't too many for it. `onFirst()` hears the first one touch the floor.
   */
  async land(count, { flown = false, gap = 0.29, onFirst } = {}) {
    this.#first = onFirst;
    if (this.#row.length) {
      this.aside();
      await wait(calm.matches ? 60 : 160);
    }
    const now = seconds(), spots = heap(count), step = Math.min(gap, POUR / Math.max(1, spots.at(-1).turn));
    this.#shelve(spots);
    spots.forEach((spot, i) => {
      const start = now + spot.turn * step + spot.on * Math.min(0.035, step / 6), above = flown && this.#flying[i];
      const coin = { i: spot.turn, spot, start: above ? null : start, turns: 540 + 47 * (i % 3) };
      if (above) Object.assign(above, { landing: start, into: coin });
      this.#falling.push(coin);
    });
    this.onCount?.();
    this.#wake();
    await new Promise((done) => (this.settled = done));
  }

  /** New piles must not be taken for old ones: behind them the shelf moves back, into the shade. For a small payment it comes home. */
  #shelve(spots) {
    const now = seconds(), y = Math.min(SHELF - 22, Math.min(...spots.map(({ y, r }) => y - EDGE * r)) - 21);
    const to = spots.length > 5 ? { y, size: 1 - (SHELF - y) / 300, shade: 0.45 } : HOME;
    if (to.y !== this.#shelf.to.y) this.#shelf = { from: this.#shelfAt(now), to, start: now };
  }
  #shelfAt(now) {
    const { from, to, start } = this.#shelf, k = smooth(part(now - start, 0.5));
    return { y: mix(from.y, to.y, k), size: mix(from.size, to.size, k), shade: mix(from.shade, to.shade, k), moving: k < 1 };
  }

  /** Makes room: what lies there slides onto the shelf at the back, a pile for every handful. */
  aside() {
    if (!this.#row.length) return;
    const now = seconds(), piles = [], lag = calm.matches ? 0 : 1;
    for (const spot of this.#row) (piles[spot.pile] ??= []).push(spot);
    piles.forEach((coins, n) => this.#pile(coins, (i) => now + lag * (piles.length > 1 ? n * 0.03 + i * 0.015 : i * 0.045)));
    this.#row = [];
    this.#wake();
  }

  /** The same, for all her money at once and without moving. */
  stack(count) {
    this.clear();
    for (let left = count; left > 0; left -= 5) this.#pile(Array(Math.min(5, left)).fill(null), () => 0);
    this.onCount?.();
  }

  /** One more pile, on the lowest one there. What would be too much for the shelf disappears into it. */
  #pile(coins, start) {
    const height = Math.min(...this.#heights), column = this.#heights.indexOf(height);
    this.#stacks.push(coins.map((from, i) => ({ from, column, level: height + i, start: start(i) })));
    this.#heights[column] = Math.min(HOLDS, height + coins.length);
  }

  clear() {
    this.#flying = [];
    this.#falling = [];
    this.#row = [];
    this.#stacks = [];
    this.#heights.fill(0);
    this.#shelf = { from: HOME, to: HOME, start: 0 };
    this.#purse = [];
    this.#wanted = [];
    this.#touched(); // whoever waits for them goes on
    this.settled?.();
    this.onCount?.();
    this.#wake();
  }

  /** All her money, open on her screen in rows of five. `front` is where the first row lies; past `rows` they pile up. */
  purse(count, { front, rows }) {
    this.clear();
    this.#rows = { front, rows };
    this.#purse = Array.from({ length: count }, (_, i) => ({ spot: inRows(i, count, front, rows) }));
    this.onCount?.();
  }

  /**
   * Someone wants five of them. Without a `pocket` they slide to the edge of her screen and bunch up against it; with one
   * they lift off and come nearer and nearer to it. Both ways they are still hers: the network says keep() or give().
   */
  want(pocket = null) {
    this.#gather();
    const now = seconds(), five = this.#purse.splice(-5).sort((a, b) => a.spot.x - b.spot.x);
    this.#wanted = five.map(({ spot }, i) => ({ i, spot, pocket, since: now + i * (pocket ? 0.12 : 0.03), far: 0 }));
    this.#wake();
  }

  /** The network refused: back to where they lay. */
  async keep() {
    const mine = this.#wanted, now = seconds();
    for (const coin of mine) Object.assign(coin, { kept: now, at: coin.now ?? coin.spot });
    this.#wake();
    await wait(480);
    if (mine === this.#wanted) this.#gather();
  }

  /** The network agreed: into the pocket, or out over the edge. The rest moves up. */
  async give() {
    const mine = this.#wanted, now = seconds();
    mine.forEach((coin, i) => Object.assign(coin, { gone: now + i * 0.1, from: coin.far }));
    this.#wake();
    await wait(calm.matches ? 360 : 560 + mine.length * 100);
    if (mine !== this.#wanted) return;
    this.#wanted = [];
    this.onCount?.();
    this.#closeUp();
  }

  #gather() {
    this.#purse.push(...this.#wanted.filter((coin) => !coin.gone).map(({ spot }) => ({ spot })));
    this.#wanted = [];
    this.#wake();
  }

  #closeUp() {
    const now = seconds(), { front, rows } = this.#rows;
    this.#purse.forEach((coin, i) => {
      const spot = inRows(i, this.#purse.length, front, rows);
      Object.assign(coin, { from: coin.spot, spot, start: now });
    });
    this.#wake();
  }

  /** A row that already lies still, for a small picture of the moment. */
  still(context, count, floor, light) {
    const spots = heap(count);
    for (const { x, y, r } of spots) this.#ground(context, x, y - FLOOR + floor, r, light);
    for (const { x, y, r } of spots) this.#lie(context, x, y - FLOOR + floor, r, light);
  }

  #wake() {
    if (this.#running) return;
    this.#running = true;
    this.#last = seconds();
    requestAnimationFrame(() => this.#frame());
  }

  #frame() {
    const now = seconds(), passed = Math.min(0.05, now - this.#last);
    this.#last = now;
    const flying = this.#drawAir(now, passed), moving = this.#drawTray(now);
    if (flying || moving) requestAnimationFrame(() => this.#frame());
    else this.#running = false;
  }

  /** @returns {boolean} whether anything is in the air */
  #drawAir(now, passed) {
    const context = this.air.getContext("2d"), { sharp = 1 } = this.air;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.air.width, this.air.height);
    this.#flying = this.#flying.filter((coin) => !coin.landing || coin.into);
    if (!this.#flying.length) return false;
    context.setTransform(sharp, 0, 0, sharp, 0, 0);
    const { from, to, scale, sky } = this.route(), r = R * scale;
    this.#sky = mix(this.#sky ?? sky, sky, 1 - Math.exp(-7 * passed)); // when the words over them change, they don't jump
    const lane = flight(from, to, scale, this.#sky);
    const drawn = [];
    for (const coin of this.#flying) {
      const age = now - coin.born;
      if (age < 0) continue;
      const left = coin.back ? clamp((now - coin.back) / 0.55) : coin.landing ? clamp((now - coin.landing) / 0.4) : 0;
      if (calm.matches) {
        coin.far = lane.rise + lane.arc * (0.59 - coin.i * 0.122); // they stand in the air, and fade where they stand
      } else if (coin.back || left) {
        coin.far0 ??= coin.far;
        coin.far = coin.back ? coin.far0 * (1 - left ** 2) : mix(coin.far0, lane.end, left * left * (1.7 - 0.7 * left));
      } else {
        // Out quickly, then ever slower: the coins are always a little closer, however long it takes.
        const share = 0.34 + 0.5 * (1 - Math.exp(-age / 4.5)) - coin.i * 0.122;
        const goal = lane.rise + lane.arc * Math.max(0.02, share);
        coin.speed += (30 * (goal - coin.far) - 10.5 * coin.speed) * passed;
        coin.far += coin.speed * passed;
      }
      if (coin.into && left === 1) {
        coin.into.start = now;
        coin.into = null;
      }
      if (coin.landing && !coin.into) continue;
      const spot = lane.at(coin.far), sway = Math.min(1, age);
      drawn.push({
        x: spot.x,
        y: spot.y + (calm.matches ? 0 : 3.5 * scale * sway * Math.sin(age * 2.1 + coin.i * 1.3)),
        turn: calm.matches ? 0 : 900 * Math.exp(-age * 2.1) + 24 * Math.sin(age * 1.7 + coin.i * 0.9),
        alpha: calm.matches ? clamp(age * 2) * (1 - left) : 1,
        inside: coin.far < lane.rise + r,
      });
    }
    // In the air: anywhere except in front of the phones, so coins slip out of one and into the other.
    context.save();
    context.beginPath();
    context.rect(0, 0, this.air.width / sharp, this.air.height / sharp);
    for (const phone of [from, to]) context.roundRect(phone.left, phone.top, phone.width, phone.height, 48 * scale);
    context.clip("evenodd");
    for (const { x, y, alpha } of drawn) this.#cast(context, x + 9 * scale, y + 24 * scale, r * 1.25, r * 1.2, 0.34 * alpha);
    for (const { x, y, turn, alpha } of drawn) this.#spin(context, x, y, r, turn, 0, alpha);
    context.restore();
    // And on the sender's screen, on the way out.
    if (drawn.some((coin) => coin.inside)) {
      context.save();
      context.beginPath();
      context.roundRect(from.left + 9 * scale, from.top + 9 * scale, from.width - 18 * scale, from.height - 18 * scale, 39 * scale);
      context.clip();
      for (const { x, y, turn, alpha, inside } of drawn) if (inside) this.#spin(context, x, y, r, turn, 0, alpha);
      context.restore();
    }
    return true;
  }

  /** @returns {boolean} whether anything on her screen still moves */
  #drawTray(now) {
    const context = this.tray.getContext("2d"), { sharp = 1 } = this.tray, light = this.#light;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.tray.width, this.tray.height);
    context.setTransform(sharp, 0, 0, sharp, 0, 0);
    const shelf = this.#shelfAt(now);
    let { moving } = shelf;

    for (const stack of this.#stacks) {
      stack.forEach((coin) => {
        const t = part(now - coin.start, 0.5), k = smooth(t);
        moving ||= t < 1;
        if (t === 1 && coin.level >= HOLDS) return;
        const to = shelved(coin, shelf), from = coin.from ?? to;
        const x = mix(from.x, to.x, k), y = mix(from.y, to.y, k) - 26 * Math.sin(Math.PI * k), r = mix(from.r, to.r, k);
        if (coin.level === 0 || t < 1) this.#ground(context, x, mix(from.y, to.y, k), r, light); // the others lie on coins
        this.#lie(context, x, y, r, light);
      });
    }
    if (shelf.shade) {
      context.globalCompositeOperation = "source-atop"; // so far there is nothing but the shelf
      context.fillStyle = `rgba(24, 17, 20, ${shelf.shade})`;
      context.fillRect(0, 0, 282, 594);
      context.globalCompositeOperation = "source-over";
    }

    for (const { x, y, r, on } of this.#row) if (!on) this.#ground(context, x, y, r, light);
    for (const { x, y, r } of this.#row) this.#lie(context, x, y, r, light);

    if (this.#drawPurse(context, now, light)) moving = true;

    const landed = [];
    for (const coin of this.#falling) {
      moving = true;
      if (coin.start === null || now < coin.start) continue;
      const t = now - coin.start, { spot } = coin, ground = !spot.on; // the others lie on coins
      if (calm.matches) {
        const k = clamp(t / 0.3);
        if (!coin.heard && ground) this.#hear(coin, 0.8);
        if (ground) this.#ground(context, spot.x, spot.y, spot.r, light, k);
        this.#lie(context, spot.x, spot.y, spot.r, light, k);
        if (k === 1) landed.push(coin);
        continue;
      }
      if (t < FALL) {
        const k = t / FALL, y = mix(-34, spot.y, 0.36 * k + 0.64 * k * k), x = mix(141, spot.x, k);
        if (ground) this.#ground(context, x, spot.y, spot.r * mix(1.7, 1, k), light, k * k * 0.8);
        this.#spin(context, x, y, spot.r, FLAT - coin.turns * (1 - k), light);
        continue;
      }
      if (!coin.heard && ground) this.#hear(coin, 1);
      let left = t - FALL, hop = 0;
      while (hop < HOPS.length && left > HOPS[hop][0]) left -= HOPS[hop++][0];
      if (hop === HOPS.length) {
        landed.push(coin);
        if (ground) this.#ground(context, spot.x, spot.y, spot.r, light);
        this.#lie(context, spot.x, spot.y, spot.r, light);
        continue;
      }
      const [long, high] = HOPS[hop], k = left / long, up = 4 * high * k * (1 - k) * spot.hop;
      if (ground) this.#ground(context, spot.x, spot.y, spot.r * (1 + up / 60), light, 1 - up / 40);
      this.#spin(context, spot.x, spot.y - up, spot.r, FLAT + (hop ? -8 : 17) * Math.sin(Math.PI * k) * spot.hop, light);
    }
    for (const { spot } of landed) this.#row.push(spot);
    if (landed.length) {
      this.#falling = this.#falling.filter((coin) => !landed.includes(coin));
      if (!this.#falling.length) this.settled?.();
    }
    return moving;
  }

  /** @returns {boolean} whether any of it still moves */
  #drawPurse(context, now, light) {
    let moving = this.#wanted.length > 0;
    const lying = this.#purse.map(({ from, spot, start }) => {
      const k = from ? smooth(part(now - start, 0.36)) : 1;
      moving ||= k < 1;
      return k < 1 ? { x: mix(from.x, spot.x, k), y: mix(from.y, spot.y, k), r: mix(from.r, spot.r, k) } : spot;
    });
    for (const { x, y, r } of lying) this.#ground(context, x, y, r, light);
    for (const { x, y, r } of lying) this.#lie(context, x, y, r, light);

    for (const coin of this.#wanted) coin.now = coin.pocket ? lifted(coin, now) : tugged(coin, now);
    const seen = this.#wanted.filter((coin) => !coin.now.done);
    for (const { now: at } of seen) this.#ground(context, at.x, at.shade?.y ?? at.y, at.r, light, at.alpha * (at.shade?.alpha ?? 1));
    for (const coin of seen) {
      const { x, y, r, turn, alpha, sunk } = coin.now;
      if (coin.gone && now >= coin.gone && !coin.heard && (sunk || !coin.pocket)) this.#hear(coin, 0.8);
      context.save();
      if (sunk) {
        context.beginPath();
        context.rect(0, 0, 282, coin.pocket.y);
        context.clip();
      }
      if (turn === undefined) this.#lie(context, x, y, r, light, alpha);
      else this.#spin(context, x, y, r, turn, light, alpha);
      context.restore();
    }
    return moving;
  }

  #hear(coin, loud) {
    coin.heard = true;
    this.onLand?.(coin.i, loud);
    this.#touched();
  }

  #touched() {
    this.#first?.();
    this.#first = null;
  }

  /** A turning coin. Two neighbouring frames share the picture, so slow turns stay smooth. */
  #spin(context, x, y, r, turn, light, alpha = 1) {
    const at = (((turn % 360) + 360) % 360) / 15, frame = Math.floor(at), size = (CELL * r) / FACE;
    for (const [sheet, level] of [[this.art.dim, 1], [this.art.lit, light]]) {
      if (level <= 0) continue;
      for (const [n, share] of [[frame, 1], [frame + 1, at - frame]]) {
        if (share < 0.04) continue;
        context.globalAlpha = alpha * level * share;
        context.drawImage(sheet, (n % ACROSS) * CELL, (Math.floor(n / ACROSS) % 4) * CELL, CELL, CELL, x - size / 2, y - size / 2, size, size);
      }
    }
    context.globalAlpha = 1;
  }

  /** A coin at rest. */
  #lie(context, x, y, r, light, alpha = 1) {
    const width = (320 * r) / 150, height = (200 * r) / 150;
    for (const [image, level] of [[this.art.restDim, 1], [this.art.restLit, light]]) {
      if (level <= 0) continue;
      context.globalAlpha = alpha * level;
      context.drawImage(image, x - width / 2, y - height / 2, width, height);
    }
    context.globalAlpha = 1;
  }

  /** Its shadow on the paper. The lamp hangs above and behind, so it pushes the shadow toward us. */
  #ground(context, x, y, r, light, alpha = 1) {
    this.#cast(context, x, y + r * (0.3 + 0.16 * light), r * (1.22 + 0.06 * light), r * (0.56 + 0.12 * light), alpha * (0.62 + 0.2 * light));
  }

  #cast(context, x, y, rx, ry, alpha) {
    if (alpha <= 0) return;
    context.globalAlpha = Math.min(1, alpha);
    context.drawImage(this.#shadow, x - rx, y - ry, rx * 2, ry * 2);
    context.globalAlpha = 1;
  }
}

/** Where a coin of an earlier payment waits. */
const shelved = ({ column, level }, { y, size }) => ({ x: 141 + (50 * column - 99) * size, y: y - Math.min(level, HOLDS - 1) * THICK * size, r: 21 * size });

/** The i-th of all her coins: rows of five from the back to the front, then a second layer. */
function inRows(i, count, front, rows) {
  const five = Math.floor(i / 5), here = Math.min(5, count - five * 5), deep = Math.min(rows, Math.ceil(count / 5)) - 1 - (five % rows), small = 1 - 0.06 * deep;
  return { x: 141 + ((i % 5) - (here - 1) / 2) * 50.5 * small, y: front - 38 * deep - THICK * Math.floor(five / rows), r: R * small };
}

/** A coin pulled toward the edge of her screen. It slides, it bunches up with the others, the edge holds. */
function tugged({ i, spot, since, kept, gone, at }, now) {
  if (calm.matches) return { ...spot, alpha: gone ? 1 - clamp((now - gone) / 0.3) : 1, done: gone && now > gone + 0.3 };
  if (kept) return { x: mix(at.x, spot.x, smooth(clamp((now - kept) / 0.45))), y: spot.y, r: spot.r, alpha: 1 };
  const age = Math.max(0, now - since), pull = age > 0.45 ? 0.5 - 0.5 * Math.cos((2 * Math.PI * (age - 0.45)) / 0.72) : 0;
  const x = mix(spot.x, 25 + i * (31 - 3.5 * pull), 1 - Math.exp(-6.5 * age)), out = gone ? clamp((now - gone) / 0.4) : 0;
  return { x: x - 120 * out * out, y: spot.y, r: spot.r, alpha: 1, done: out === 1 };
}

/** A coin on its way to the pocket: up between the two drawings, then over to him, smaller as it goes. */
function lifted(coin, now) {
  const { i, spot, pocket, since, kept, gone, from = 0 } = coin, age = now - since;
  if (calm.matches) {
    const waiting = clamp(age / 0.3), alpha = kept ? mix(0.4, 1, clamp((now - kept) / 0.3)) : gone ? 0.4 * (1 - clamp((now - gone) / 0.3)) : mix(1, 0.4, waiting);
    return { ...spot, alpha, done: gone && now > gone + 0.3 };
  }
  if (age <= 0) return { ...spot, alpha: 1 };
  let sink = 0;
  if (kept) coin.far = coin.at.far * (1 - clamp((now - kept) / 0.45) ** 2);
  else if (gone && now > gone) {
    coin.far = mix(from, 1, clamp((now - gone) / 0.34) ** 1.6);
    sink = clamp((now - gone - 0.34) / 0.2);
  } else coin.far = Math.max(coin.far, 0.9 * (1 - Math.exp(-age / 1.25)) - i * 0.12);
  const t = Math.max(0, coin.far), u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t, up = spot.y - pocket.y;
  const x = a * spot.x + b * (spot.x * 0.55 + 62) + c * (pocket.x - 62) + d * pocket.x, y = a * spot.y + b * (spot.y - 0.42 * up) + c * (pocket.y - 26) + d * (pocket.y - 13);
  return {
    x,
    y: y + 32 * sink * sink + 2.5 * Math.min(1, t * 4) * (1 - sink) * Math.sin(age * 2.1 + i * 1.3),
    r: mix(spot.r, 12, smooth(t)),
    turn: t === 0 ? undefined : 840 * Math.exp(-age * 2.1) + 24 * Math.sin(age * 1.7 + i * 0.9),
    shade: t === 0 ? undefined : { y: mix(spot.y, y + 7, smooth(clamp(t * 1.6))), alpha: 0.5 * (1 - sink) },
    alpha: 1,
    far: coin.far,
    sunk: sink > 0,
    done: sink === 1,
  };
}

/**
 * Where the coins of one payment lie, in the order in which they fall. Up to five lie side by side. More stand in piles of
 * five, in rows from the back to the front, and what is left over lies in front of them, coin by coin.
 * `turn` counts what falls together, `pile` what goes to the shelf together, `on` how many coins are under this one, and
 * `hop` is how high it bounces.
 */
function heap(count) {
  const single = count > 5 ? count % 5 : count, piles = (count - single) / 5, rows = Math.ceil(piles / 5), before = Number(single > 0);
  const floor = rows + before > 1 ? FLOOR + 12 : FLOOR, apart = Math.max(30, 43 - 3 * rows - 5 * before); // the more rows, the closer
  const spot = (i, across, back, on = 0) => {
    const small = 1 - 0.06 * back;
    return { x: 141 + (i - (across - 1) / 2) * 50.5 * small, y: floor - apart * back * (1.03 - 0.03 * back) - THICK * on * small, r: R * small, on };
  };
  const five = (n) => {
    const row = Math.floor(n / 5), across = Math.min(5, piles - row * 5);
    return Array.from({ length: 5 }, (_, on) => ({ ...spot(n % 5, across, rows - 1 - row + before, on), turn: n, pile: n, hop: on === 4 ? 0.5 : 0.22 }));
  };
  return [
    ...Array.from({ length: piles }, (_, n) => five(n)).flat(),
    ...Array.from({ length: single }, (_, i) => ({ ...spot(i, single, 0), turn: piles + i, pile: piles, hop: 1 })),
  ];
}

/** The way from the sender's amount, up through the top of that phone, over, and in at the top of hers. Above `sky` there is text: then they may pass low. */
function flight(from, to, scale, sky) {
  const start = { x: from.x, y: from.y }, out = { x: from.x, y: from.top }, into = { x: to.x, y: to.top };
  const room = Math.min(out.y, into.y) - R * scale - 4 - sky, lift = clamp(room, sky > 0 ? 5 : 24, 100 * scale) / 0.75;
  const curve = (t) => {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return { x: (a + b) * out.x + (c + d) * into.x, y: a * out.y + b * (out.y - lift) + c * (into.y - lift) + d * into.y };
  };
  const steps = 48, lengths = [0], points = [curve(0)];
  for (let i = 1; i <= steps; i++) {
    points.push(curve(i / steps));
    lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const rise = start.y - out.y, arc = lengths[steps];
  return {
    rise,
    arc,
    end: rise + arc,
    at(far) {
      if (far <= rise) return { x: start.x, y: start.y - far };
      const along = Math.min(arc, far - rise);
      let i = 1;
      while (i < steps && lengths[i] < along) i++;
      const t = (along - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      return { x: mix(points[i - 1].x, points[i].x, t), y: mix(points[i - 1].y, points[i].y, t) };
    },
  };
}

function shadow() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  const context = canvas.getContext("2d"), blot = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [[0, 1], [0.45, 0.86], [0.72, 0.36], [1, 0]]) blot.addColorStop(at, `rgba(14, 7, 6, ${alpha})`);
  context.fillStyle = blot;
  context.fillRect(0, 0, 128, 128);
  return canvas;
}
