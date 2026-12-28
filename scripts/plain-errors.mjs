// When something fails, say so in a sentence. Node would print the whole library first.
process.on("uncaughtException", (error) => {
  console.error(`\nStopped: ${error.message}`);
  if (["offline", "busy"].includes(error.code)) console.error("The test network is having a moment. Try again in a minute.");
  if (error.code === "slow") console.error("It may still arrive. Look at her wallet before you try that again.");
  process.exit(1);
});
