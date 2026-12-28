// Two pages in one. An invite, the part of a link after "#elif=", opens Elif's money app on whatever phone it reached;
// without one it is her mother's story. This runs before anything is drawn, so nobody sees the wrong one first.
const root = document.documentElement, invited = location.hash.startsWith("#elif=");
root.dataset.page = invited ? "elif" : "story";
if (invited) document.querySelector('meta[name="theme-color"]').content = "#2b2531";
root.classList.toggle("practice", new URLSearchParams(location.search).has("sim"));
// Whoever is sent back here in the middle of the story knows the cover by now.
root.classList.toggle("known", new URLSearchParams(location.search).has("story"));
// The cover's lines never break. Where a system has none of the page's fonts and its own run wider than the widths here
// (at 100 px), each line is set smaller by as much, and stays as long as it was drawn.
if (!invited) {
  const line = document.createElement("span");
  for (const [name, font, usual, words] of [
    ["--fit-title", "800 100px var(--display)", 802, "her daughter paid."],
    ["--fit-label", "700 100px var(--display)", 777, "Try it as her mother"],
    ["--fit-text", "500 100px var(--text)", 2146, "The drawing lights up when the money is Elif's."],
    ["--fit-lie", "600 100px var(--text)", 848, "by mistake. Please"],
    ["--fit-close", "600 100px var(--display)", 696, "by mistake. Please"],
  ]) {
    line.style.cssText = `position: absolute; visibility: hidden; white-space: nowrap; font: ${font}; font-stretch: condensed`;
    line.textContent = words;
    root.append(line);
    const wider = line.offsetWidth / usual;
    if (wider > 1.03) root.style.setProperty(name, (1 / wider).toFixed(3));
  }
  line.remove();
}
// The cover can be read, and its buttons pressed, before app.js is here, and so can Elif's page. What was pressed last
// happens then. Whoever has waited eight seconds hears that something is missing. Elif's page says so even if nobody
// pressed: until elif.js is here, its paper is blank.
const here = () => root.dataset.early === "over"; // app.js or elif.js says so
addEventListener("click", ({ target }) => {
  const button = target.closest?.("#cover button, #send");
  if (!button || here()) return;
  if (root.classList.contains("lost")) return location.reload();
  root.dataset.early = button.id;
  setTimeout(lost, 8000);
});
if (invited) setTimeout(lost, 8000);
const code = Object.assign(document.createElement("script"), { type: "module", src: invited ? "elif.js" : "app.js" });
code.onerror = lost;
document.head.append(code);
/** Some of the code didn't arrive. Without it this page is only a picture, so it says so. */
function lost() {
  if (here()) return;
  if (document.readyState === "loading") return addEventListener("DOMContentLoaded", lost);
  root.classList.remove("known");
  root.classList.add("lost"); // the cover has a line about it
  if (!invited) return;
  document.getElementById("own").classList.add("broken");
  document.getElementById("told-big").textContent = "Part of this page didn't arrive.";
  document.getElementById("told-small").textContent = "Reload it to try again.";
}
// What app.js will need first, asked for at once: her phones are there one round trip earlier.
if (!invited) {
  const link = (rel, href, as) => document.head.append(Object.assign(document.createElement("link"), { rel, href, ...(as && { as }) }));
  for (const name of ["chain-common", "coins", "draw", "drawings", "invite", "letters", "light", "qr", "sound", "stage", "stamp", "taps", "time", "voice", "story/addresses", "story/buttons", "story/compare", "story/cover", "story/mother", "story/outside", "story/pad", "story/payments", "story/picture", "story/senders", "story/thief", "story/visit", "story/words"]) link("modulepreload", `${name}.js`);
  for (const name of ["coin-rest-dim", "coin-rest-lit"]) link("preload", `art/${name}.webp`, "image");
}
addEventListener("hashchange", () => location.reload()); // the other page, if a link is pasted where this one stands
