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

const hands = (...args) => {
  const run = spawnSync("pwsh", ["-NoProfile", "-File", path.join(__dirname, "hands.ps1"), ...args, "-Shots", shots], { encoding: "utf8" });
  if (run.stdout.trim()) console.log(run.stdout.trim());
  need(run.status === 0, `hands ${args.join(" ")}: ${run.stderr}`);
  return run.stdout;
};
const python = (...args) => execFileSync("python", [path.join(__dirname, "make_excel.py"), ...args], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } }).trim();
const instances = () => spawnSync("tasklist", ["/FI", "IMAGENAME eq thesis-studio.exe"], { encoding: "utf8" }).stdout.split("thesis-studio.exe").length - 1;
const running = () => instances() > 0;
const closeApp = async () => {
  spawnSync("taskkill", ["/IM", "thesis-studio.exe"]);
  for (let i = 0; i < 40 && running(); i++) await sleep(250);
  need(!running(), "The app did not close when its window was closed");
};

let last;
/** What the window of the app says, for the log of a run that failed. */
const lastWords = async () => (last ? (await last.locator("body").innerText({ timeout: 5000 })).replace(/\s+/g, " ").slice(0, 3000) : "no window was open yet");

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

module.exports = { app, closeApp, hands, installed, instances, lastWords, need, python, running, say, shots, sleep, startApp, windowOfApp };
