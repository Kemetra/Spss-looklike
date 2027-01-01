// What the scripts of this folder do with the installed app and its windows. Only for throw-away GitHub Windows machines.
const { chromium } = require("playwright-core");
const { execFileSync, spawnSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const shots = path.resolve(process.argv.at(-1));
const installed = path.join(process.env.LOCALAPPDATA, "Thesis Studio");
const app = path.join(installed, "thesis-studio.exe");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
const need = (truth, problem) => {
  if (!truth) throw new Error(problem);
};

// The machine of GitHub has the folder of its R on PATH, and the installer of R does not do that for a person. Once an R
// stands there again, the damaged R of the app would take the missing file from it.
const ofR = (dir) => /[\\/]R[\\/]/i.test(dir);
const dirs = process.env.PATH.split(path.delimiter);
say(`taken off PATH: ${dirs.filter(ofR).join(", ") || "nothing"}`);
process.env.PATH = dirs.filter((dir) => !ofR(dir)).join(path.delimiter);

const minute = 60 * 1000;
/** Runs a program to its end, for so many minutes at most. While it waits nothing else happens here, giveUpAfter included. */
const within = (minutes, program, args, options) => {
  const run = spawnSync(program, args, { encoding: "utf8", ...options, timeout: minutes * minute });
  // Also when it ended well, but something that it had started held on to its output.
  if (run.error) say(`${path.basename(program)} ${args.join(" ")}: ${run.error.message}`);
  return run;
};
/** The hands mostly give up by themselves before these limits, and say more then. */
const hands = (...args) => {
  const what = args[args.indexOf("-Do") + 1];
  if (what === "wizard" || what === "file") say(`hands: ${what} ${args[args.indexOf("-Name") + 1]}`);
  const run = within({ wizard: 10, file: 8, message: 2 }[what] ?? 1, "pwsh", ["-NoProfile", "-File", path.join(__dirname, "hands.ps1"), ...args, "-Shots", shots]);
  if (run.stdout?.trim()) console.log(run.stdout.trim());
  need(run.status === 0, `hands ${args.join(" ")}: ${run.error ?? ""} ${run.stderr ?? ""}`);
  return run.stdout;
};
const python = (...args) => execFileSync("python", [path.join(__dirname, "make_excel.py"), ...args], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" }, timeout: 2 * minute }).trim();
const instances = () => {
  const { error, stdout } = within(1, "tasklist", ["/FI", "IMAGENAME eq thesis-studio.exe"]);
  need(!error, `Windows does not say what runs: ${error}`);
  return stdout.split("thesis-studio.exe").length - 1;
};
const running = () => instances() > 0;
const closeApp = async () => {
  within(1, "taskkill", ["/IM", "thesis-studio.exe"]);
  for (let i = 0; i < 40 && running(); i++) await sleep(250);
  need(!running(), "The app did not close when its window was closed");
};

let last;
/** What the window of the app says, for the log of a run that failed. */
const lastWords = async () => (last ? (await last.locator("body").innerText({ timeout: 5000 })).replace(/\s+/g, " ").slice(0, 3000) : "no window was open yet");

/**
 * A journey can stand still without a word, and when the time of the job is over GitHub keeps neither its log nor its
 * pictures. So after these minutes, more than it ever needs, it says where it stands and fails.
 */
function giveUpAfter(minutes) {
  setTimeout(async () => {
    // First of all, because each of the others can fail or hang too.
    console.error(`Stuck: not at the end after ${minutes} minutes`);
    try {
      console.error(`The app says: ${await lastWords().catch((e) => e.message)}`);
      console.error(within(0.5, "tasklist", ["/V", "/FI", "USERNAME ne NT AUTHORITY\\SYSTEM"]).stdout);
      hands("-Do", "shot", "-Name", "stuck");
    } catch (e) {
      console.error(e);
    } finally {
      process.exit(1);
    }
  }, minutes * minute).unref();
}

async function windowOfApp() {
  for (let i = 0; ; i++) {
    try {
      const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
      const context = browser.contexts()[0];
      const page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 30000 }));
      page.setDefaultTimeout(20000);
      last = page;
      await page.locator(".app-shell").waitFor();
      return { browser, page };
    } catch (e) {
      if (i === 45) throw new Error("The window of the app did not open", { cause: e });
      await sleep(1000);
    }
  }
}

/** Opens the app, unless the last page of the installer did so already. */
async function startApp() {
  for (let i = 0; i < 20 && !running(); i++) await sleep(500);
  if (!running()) spawn(app, { detached: true, stdio: "ignore" }).unref();
  return windowOfApp();
}

/** Opens the folded choices of an analysis. In a question that was just begun, the list of its first gap is open by itself, over them. */
async function openChoices(page) {
  const fold = page.locator(".question-choices[aria-expanded=false]");
  if (!(await fold.count())) return;
  await sleep(300);
  if (await page.locator(".qs-slot[aria-expanded=true]").count()) await page.keyboard.press("Escape");
  await fold.click();
}

module.exports = { openChoices, app, closeApp, giveUpAfter, hands, installed, instances, lastWords, need, python, running, say, shots, sleep, startApp, windowOfApp, within };
