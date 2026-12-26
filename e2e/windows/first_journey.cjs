// The first day of a person who is not a programmer, on a computer without R and without WebView2:
// the installer page by page, an Excel file, an analysis with the R that came with the app, a Word table, a second
// analysis, the libraries, the thesis in a file, a second install over the first, the saved thesis again, a damaged R,
// and removing the app. Runs only on a throw-away GitHub Windows machine.
//
// node first_journey.cjs SETUP.exe SHOTS
const { chromium } = require("playwright-core");
const { execFileSync, spawnSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const [setup, shots] = process.argv.slice(2).map((p) => path.resolve(p));
const work = path.join(os.homedir(), "Documents", "رسالتي");
const excel = path.join(work, "ردود الاستبيان.xlsx");
const word = path.join(work, "جدول المقارنة.docx");
const thesis = path.join(work, "رسالة الماجستير.tsout");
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

async function windowOfApp() {
  for (let i = 0; ; i++) {
    try {
      const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
      const context = browser.contexts()[0];
      const page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 30000 }));
      page.setDefaultTimeout(20000);
      await page.locator(".app-shell").waitFor();
      return { browser, page };
    } catch (e) {
      if (i === 45) throw new Error("The window of the app did not open", { cause: e });
      await sleep(1000);
    }
  }
}

/** Installs the newest R from the address that the app gives, for this user only, while the app is open. */
async function installR() {
  // bare_computer.ps1 closed the way to the site of R.
  const hosts = path.join(process.env.SystemRoot, "System32", "drivers", "etc", "hosts");
  fs.writeFileSync(hosts, fs.readFileSync(hosts, "utf8").split(/\r?\n/).filter((line) => !line.includes("r-project.org")).join("\r\n"));
  spawnSync("ipconfig", ["/flushdns"]);
  const address = "https://cloud.r-project.org/bin/windows/base/release.html";
  const next = /url=([^"'\s>]+\.exe)/i.exec(await (await fetch(address)).text());
  need(next, "The address of R no longer leads to its installer");
  const file = path.join(os.tmpdir(), "R-setup.exe");
  fs.writeFileSync(file, Buffer.from(await (await fetch(new URL(next[1], address))).arrayBuffer()));
  say(`R downloaded: ${next[1]}, ${Math.round(fs.statSync(file).size / 1e6)} MB`);
  // Not spawnSync: the app must be watched while R is being copied.
  const code = await new Promise((done) => spawn(file, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER"]).on("exit", done));
  need(code === 0, `The installer of R ended with ${code}`);
  say("R installed");
}

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const means = python("write", excel).split(/\s+/);

  // 1. The installer, page by page. Its last page opens the app.
  hands("-Do", "wizard", "-Program", setup, "-Name", "1-install");
  need(fs.existsSync(app), "The app is not installed");
  const lnk = path.join(os.homedir(), "Desktop", "Thesis Studio.lnk");
  need(fs.existsSync(lnk), "There is no icon on the desktop");
  for (let i = 0; i < 20 && !running(); i++) await sleep(500);
  const byInstaller = running();
  say(`the last page of the installer opened the app: ${byInstaller}`);
  if (!byInstaller) spawn(app, { detached: true, stdio: "ignore" }).unref();

  // 2. The app is ready: R came with it, and nobody hears about it.
  let { browser, page } = await windowOfApp();
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
  const button = (name) => page.getByRole("button", { name, exact: true });
  /** Waits for the result and opens its tables. */
  const openTables = async () => {
    await page.locator("section[aria-label='النتيجة'][aria-busy=false]").waitFor({ timeout: 90000 });
    await page.getByRole("tab", { name: "التفاصيل العلمية", exact: true }).click();
    await page.locator("section[aria-label='النتيجة'] table").first().waitFor();
  };
  const go = (menu) => page.locator(`[data-menu="${menu}"]`).click();
  const fileMenu = async (act) => {
    await page.locator(".topbar .top-menu").click();
    await page.locator(`.topbar .act-list [data-act="${act}"]`).click();
  };
  /** The results of the open thesis. */
  const results = () => page.locator(".sidepanel .outline-item:not(.out-table)");
  /** What the open result says, with every table. */
  const read = () => page.locator(".main-content").innerText();
  const snapshot = () => page.evaluate(() => window.__TAURI_INTERNALS__.invoke("get_runtime_snapshot", {}));
  const r = await snapshot();
  need(r.rAvailable, `R does not work: ${r.rProblem} ${r.detectionNote}`);
  need(r.rscriptPath.startsWith(path.join(installed, "r-runtime")), `The app uses another R: ${r.rscriptPath}`);
  say(`${r.rVersion} came with the app, with ${r.packages.length} libraries`);
  need((await page.locator(".r-setup").count()) === 0, "The app asks for R");
  await shot("2-start");

  // 3. An Excel file through the real file window.
  await page.locator(".home-file .btn-primary").click();
  hands("-Do", "file", "-Path", excel, "-Name", "3-open-file");
  await button("استخدم هذا الملف").waitFor();
  await shot("3-look");
  await button("استخدم هذا الملف").click();
  await button("اختر التحليل").click();
  await page.locator('.cat-entry[data-kind="compare_groups"]').click();
  const pick = async (id, name) => page.locator(id).selectOption(await page.locator(`${id} option`, { hasText: name }).first().getAttribute("value"));
  await pick("#da-outcome", "الرضا");
  await pick("#da-group", "النوع");
  await page.locator("input[name=da-paired]").first().check();
  await shot("4-analysis");

  // 4. The result, and its table in Word.
  await button("شغّل التحليل").click();
  await openTables();
  await shot("6-result");
  const shown = await page.locator("section[aria-label='النتيجة']").innerText();
  for (const mean of means) need(shown.includes(mean), `The average ${mean} is not on the page`);
  await button("احفظ في Word").click();
  hands("-Do", "file", "-Path", word, "-Name", "7-save-word");
  await page.getByText("تم الحفظ.").waitFor();
  await shot("7-saved");
  need(fs.existsSync(word), `The Word file is not where it was saved; the folder has: ${fs.readdirSync(work).join(", ")}`);
  const table = python("read", word);
  console.log(table);
  for (const mean of means) need(table.includes(mean), `The average ${mean} is not in the Word file`);

  // 5. A second analysis, and both of them in a file of the thesis.
  // Pressed again, it leaves the analysis that is open.
  await go("analyse");
  await page.locator('.cat-entry[data-kind="correlation"]').click();
  for (const name of ["العمر", "الرضا"]) await page.locator(".an-form .da-columns").first().getByRole("checkbox", { name }).check();
  await button("شغّل التحليل").click();
  await openTables();
  await shot("7-second-result");
  await go("outputs");
  await fileMenu("save");
  hands("-Do", "file", "-Path", thesis, "-Name", "7-save-thesis");
  await page.locator(".top-thesis", { hasText: /رسالة الماجستير.*محفوظة/ }).waitFor();
  const saved = JSON.parse(fs.readFileSync(thesis, "utf8")).items.map((i) => i.result.analysis);
  need(saved.join() === "compare_groups,correlation", `The thesis file holds: ${saved.join(", ")}`);
  need(!fs.readdirSync(work).some((f) => f.endsWith(".tmp")), "A draft was left beside the thesis");

  // 6. The libraries that came with the app, for a person who writes scripts. There is still no way to the site of R.
  await go("scripts");
  await page.getByRole("tab", { name: "مكتبات R", exact: true }).click();
  await page.getByText("جاءت مع البرنامج", { exact: true }).first().waitFor({ timeout: 60000 });
  const names = await page.locator(".rs-libraries tbody tr td:first-child").allInnerTexts();
  const brought = await page.getByText("جاءت مع البرنامج", { exact: true }).count();
  need(names.length >= 17 && brought === names.length, `${brought} of ${names.length} libraries came with the app`);
  await shot("7-libraries");
  // By the command behind the button, because a script that is run on the page joins the results of the thesis.
  const opened = await page.evaluate(async (code) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    await invoke("start_script", { code, token: null });
    for (;;) {
      const { outcome } = await invoke("get_r_job");
      if (outcome) return JSON.stringify(outcome);
      await new Promise((r) => setTimeout(r, 500));
    }
  }, `for (p in c(${names.map((n) => JSON.stringify(n.trim())).join(", ")})) library(p, character.only = TRUE)\ncat("opened:", ${names.length})\n`);
  need(opened.includes(`opened: ${names.length}`), `A script cannot use the libraries: ${opened}`);
  say(`a script opened all ${names.length} libraries without the internet`);
  await go("outputs");

  // 7. The next day: the work is still there.
  await browser.close();
  await closeApp();
  hands("-Do", "wizard", "-Program", setup, "-Name", "8-install-again");
  for (let i = 0; i < 20 && !running(); i++) await sleep(500);
  if (!running()) spawn(app, { detached: true, stdio: "ignore" }).unref();
  ({ browser, page } = await windowOfApp());
  await button("أكمل التحليل").click();
  await openTables();
  need((await page.locator(".r-setup").count()) === 0, "The app asks for R again");
  await shot("9-continued");
  need((await snapshot()).rscriptPath === r.rscriptPath, "Another R is used after installing again");
  say("the work continued after installing over the first install");

  // 8. A second start beside the open window is turned away, so that two windows never write over each other.
  spawn(app, { detached: true, stdio: "ignore" }).unref();
  need(hands("-Do", "message", "-Name", "10-second-start").includes("already open"), "The second start does not say that the app is open");
  for (let i = 0; i < 40 && instances() > 1; i++) await sleep(250);
  need(instances() === 1, "The second start did not end");

  // 9. An empty thesis, and the saved one opened from its file with both results.
  await fileMenu("new");
  await page.locator(".top-thesis", { hasText: "رسالة الماجستير" }).waitFor({ state: "detached" });
  await fileMenu("open");
  hands("-Do", "file", "-Path", thesis, "-Name", "11-open-thesis");
  await page.locator(".top-thesis", { hasText: /رسالة الماجستير.*محفوظة/ }).waitFor();
  await go("outputs");
  await results().nth(1).waitFor();
  need((await results().count()) === 2, `The thesis opened with ${await results().count()} results`);
  await results().first().click();
  const again = await read();
  for (const mean of means) need(again.includes(mean), `The average ${mean} is not in the thesis that was opened again`);
  await shot("11-thesis-again");
  say("the saved thesis opened again with both results");
  await browser.close();
  await closeApp();

  // 10. An antivirus program takes a part of R away. The app says how to get R, and finds the new one by itself.
  fs.rmSync(path.join(installed, "r-runtime", "bin", "x64", "R.dll"));
  spawn(app, { detached: true, stdio: "ignore" }).unref();
  ({ browser, page } = await windowOfApp());
  await page.locator(".r-setup").first().waitFor({ timeout: 120000 });
  await shot("12-R-damaged");
  await installR();
  await page.getByText(/برنامج R [\d.]+ جاهز، ويمكنك/).waitFor({ timeout: 120000 });
  const other = await snapshot();
  if (!other.rAvailable || other.rscriptPath.startsWith(installed)) {
    const damaged = spawnSync(r.rscriptPath, ["--vanilla", "-e", "cat(R.home())"], { encoding: "utf8", timeout: 30000 });
    throw new Error(`The app uses ${other.rscriptPath}, which ${other.rAvailable ? "starts" : "does not start"}. The damaged R ends with ${damaged.status}: ${damaged.stdout} ${damaged.stderr}`);
  }
  say(`the app found the R of the person by itself: ${other.rscriptPath}`);
  await shot("12-R-found");
  await browser.close();
  await closeApp();

  // 11. If WebView2 disappears later, the app says so.
  console.log(execFileSync("pwsh", ["-NoProfile", "-File", path.join(__dirname, "remove_webview2.ps1")], { encoding: "utf8" }));
  spawn(app, { detached: true, stdio: "ignore" }).unref();
  need(hands("-Do", "message", "-Name", "13-without-webview2").includes("WebView2"), "The message does not name WebView2");
  for (let i = 0; i < 20 && running(); i++) await sleep(250);

  // 12. Removing the app leaves the person's files alone, and takes its R along.
  spawnSync(path.join(installed, "uninstall.exe"), ["/S"]);
  for (let i = 0; i < 60 && fs.existsSync(app); i++) await sleep(500);
  need(!fs.existsSync(app), "The app was not removed");
  for (let i = 0; i < 60 && fs.existsSync(path.join(installed, "r-runtime")); i++) await sleep(1000);
  need(!fs.existsSync(path.join(installed, "r-runtime")), "The R of the app was left behind");
  need([excel, word, thesis].every((f) => fs.existsSync(f)), "Removing the app touched the person's files");
  say("removed; the person's files are still there");
})().catch((e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  process.exit(1);
});
