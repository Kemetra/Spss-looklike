// One installer over the other, both of the same version: the full one brings its R, the small one leaves that R where it
// is, and the work in the app stays. Goes on after update_journey.cjs, which has just put the small one over an older full
// one. Runs only on a throw-away GitHub Windows machine.
//
// Each part is a step of its own in the workflow. When the machine stands still, GitHub keeps nothing of the step that
// runs, but the log of the steps before it and the name of the step that stands.
//
// node over_journey.cjs FULL.exe SMALL.exe full|small|quiet|again|remove SHOTS
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { app, closeApp, giveUpAfter, hands, installed, need, say, shots, sleep, startApp, within } = require("./app.cjs");

const [full, small] = process.argv.slice(2, 4).map((p) => path.resolve(p));
const part = process.argv[4];
const own = path.join(installed, "r-runtime");
/** The work that was in the app before the first part. */
const kept = path.join(os.tmpdir(), "over-journey-work.json");
const gigabytes = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
/** What is free on the machine: without room it can stand still. */
function room() {
  try {
    const { bavail, bsize } = fs.statfsSync(installed);
    say(`free: ${gigabytes(bavail * bsize)} on the disk, ${gigabytes(os.freemem())} of memory`);
  } catch (e) {
    say(`what is free is not known: ${e.message}`);
  }
}

/** Opens the app, looks at its R and at the work in it, and closes it. */
async function look() {
  say("opening the app");
  const { browser, page } = await startApp();
  say("its window is open");
  const ask = (command) => page.evaluate((command) => window.__TAURI_INTERNALS__.invoke(command, {}), command);
  const seen = { r: await ask("get_runtime_snapshot"), work: JSON.stringify((await ask("load_outputs_draft")).items) };
  say("it answered");
  await browser.close();
  await closeApp();
  say("it is closed");
  return seen;
}

giveUpAfter(6);
(async () => {
  fs.mkdirSync(shots, { recursive: true });
  room();
  if (part === "full") {
    const { work } = await look();
    need(JSON.parse(work).length > 0, "There is no work in the app, so the steps would prove less");
    fs.writeFileSync(kept, work);
  }
  const work = fs.readFileSync(kept, "utf8");
  const same = async (name) => {
    const now = await look();
    need(now.r.rAvailable && now.r.rscriptPath.startsWith(own), `${name}: R is ${now.r.rscriptPath} ${now.r.rProblem} ${now.r.detectionNote}`);
    need(now.work === work, `${name}: the work in the app is not the same`);
    say(`${name}: R and the work are there`);
  };
  const over = async (setup, name) => {
    hands("-Do", "wizard", "-Program", setup, "-Name", name);
    await same(name);
  };
  const parts = {
    full: () => over(full, "1-full-over-small"),
    small: () => over(small, "2-small-over-full"),
    // Without questions, where Tauri removes an app of the same version first.
    quiet: async () => {
      const quiet = within(3, small, ["/P"]);
      need(quiet.status === 0, `The small installer without questions ended with ${quiet.status} ${quiet.error ?? ""}`);
      await same("the small one without questions");
    },
    // The small one as it is for somebody who never had the full one.
    again: async () => {
      fs.rmSync(own, { recursive: true });
      await over(full, "3-full-over-small-without-R");
      await over(small, "4-small-over-full-again");
    },
    // Removing the app takes the R along that the full one had brought.
    remove: async () => {
      say("removing the app");
      within(3, path.join(installed, "uninstall.exe"), ["/S"]);
      for (let i = 0; i < 120 && fs.existsSync(installed); i++) await sleep(500);
      need(!fs.existsSync(app) && !fs.existsSync(installed), `Left behind: ${fs.existsSync(installed) && fs.readdirSync(installed)}`);
      say("removed, and nothing is left behind");
    },
  };
  need(parts[part], `No such part: ${part}`);
  await parts[part]();
  if (part !== "remove") room();
})().catch((e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  process.exit(1);
});
