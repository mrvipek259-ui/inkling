// What every scene shares: this one visit, and the few things all of them ask the page for.

export const byId = (id) => document.getElementById(id);
export const practice = new URLSearchParams(location.search).has("sim");
export const sharp = Math.min(3, devicePixelRatio || 1);
export const idle = window.requestIdleCallback ?? setTimeout;
export const OVER = Symbol("start over");

export let run; // everything that belongs to one visit: the drawing, the accounts, the payments
/** What this page knows when a visit begins. The scenes hand it to each other through here. */
export function newVisit() {
  run = {
    begun: false,
    account: null, opening: null, open: false, shut: false, stop: null, // { chain, app, wallet }, on its way, here, not coming; ends the listening
    seal: null, phone: null, // what the two phones share, the one that decides about the light
    next: null, used: null, // addresses: Elif's next one, and the last one that lit the drawing
    shown: null, worn: false, twice: false, // the one a visitor was given: has it lit the drawing, was it paid once more
    payments: [], line: Promise.resolve(), expecting: null, // all that arrived, handled one by one, and the story's own
    pair: null, renewed: false, // the two payments we compare; Elif's is a later one by now
    spent: 0, thief: null, // dollars that left her wallet, and who tried to get them
    tried: false, closing: false, // the thief has tried something, and it was the last thing that happened
    tapped: null, eager: false, invited: false, // Elif's first tap; she has a phone of her own
    idle: null, interrupt: null, // the words while nothing happens, and how money from outside gets in between
  };
}
