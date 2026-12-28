// Elif's voice message. A person recorded it, because the one it's for can't read.
const message = new Audio("voice/elif.mp3");
message.preload = "auto";
const others = []; // whoever makes sounds of their own
let on = true;

export const soundOn = () => on;
export const onSound = (tell) => others.push(tell);
export function setSound(value) {
  on = value;
  message.muted = !value;
  others.forEach((tell) => tell(value));
}

/** How long the recording is, in milliseconds: a guess until it has arrived. */
export const lasts = () => (message.duration || 5) * 1000;

/** Plays it, from a tap. Resolves when it ends; with the sound off it runs muted, so the story keeps its pace. */
export async function say() {
  message.currentTime = 0;
  message.muted = !on;
  await new Promise((done) => {
    message.onended = message.onerror = done;
    message.play().catch(done); // a browser may refuse: then the words on the screen have to do
    setTimeout(done, 8000); // and the story doesn't wait for a sound that got stuck
  });
  message.pause(); // or what still arrives of it would talk over the next scene
}
