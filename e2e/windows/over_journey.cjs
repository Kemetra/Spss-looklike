// One installer over the other, both of the same version: the full one brings its R, the small one leaves that R where it
// is, and the work in the app stays. Goes on after update_journey.cjs, which has just put the small one over an older full
// one. Runs only on a throw-away GitHub Windows machine.
//
// node over_journey.cjs FULL.exe SMALL.exe SHOTS
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { app, closeApp, hands, installed, lastWords, need, running, say, shots, sleep, startApp } = require("./app.cjs");

const [full, small] = process.argv.slice(2, 4).map((p) => path.resolve(p));
const own = path.join(installed, "r-runtime");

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

// It has stood still a few times without a word. This says where, before the time of the step is over.
setTimeout(async () => {
  console.error(`Stuck. The app ${running() ? "runs" : "does not run"}, and says: ${await lastWords().catch((e) => e.message)}`);
  console.error(spawnSync("tasklist", ["/V", "/FI", "USERNAME ne NT AUTHORITY\\SYSTEM"], { encoding: "utf8", timeout: 30000 }).stdout);
  try {
    hands("-Do", "shot", "-Name", "stuck");
  } finally {
    process.exit(1);
  }
}, 12 * 60 * 1000).unref();

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  const { work } = await look();
  need(JSON.parse(work).length > 0, "There is no work in the app, so the steps would prove less");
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

  await over(full, "1-full-over-small");
  await over(small, "2-small-over-full");
  // Without questions, where Tauri removes an app of the same version first.
  const quiet = spawnSync(small, ["/P"], { timeout: 180000 });
  need(quiet.status === 0, `The small installer without questions ended with ${quiet.status} ${quiet.error ?? ""}`);
  await same("the small one without questions");
  // The small one as it is for somebody who never had the full one.
  fs.rmSync(own, { recursive: true });
  await over(full, "3-full-over-small-without-R");
  await over(small, "4-small-over-full-again");

  // Removing the app takes the R along that the full one had brought.
  spawnSync(path.join(installed, "uninstall.exe"), ["/S"]);
  for (let i = 0; i < 120 && fs.existsSync(installed); i++) await sleep(500);
  need(!fs.existsSync(app) && !fs.existsSync(installed), `Left behind: ${fs.existsSync(installed) && fs.readdirSync(installed)}`);
  say("removed, and nothing is left behind");
})().catch((e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  process.exit(1);
});
