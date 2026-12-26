// The first day of a person who is not a programmer, on a computer without R and without WebView2:
// the installer page by page, an Excel file, steps to get R, an analysis, a Word table, a second analysis,
// the thesis in a file, a second install over the first, the saved thesis again, and removing the app. Runs only on a throw-away GitHub Windows machine.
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
  const address = "https://cran.r-project.org/bin/windows/base/release.html";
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

  // 2. The first page says what is missing and how to get it.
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
  await page.locator(".r-setup").waitFor();
  await shot("2-start-without-R");

  // 3. An Excel file through the real file window, although R is missing.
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
  await button("شغّل التحليل").click();
  await page.locator(".an-answer .r-setup").waitFor();
  await page.waitForTimeout(1500);
  await shot("4-analysis-without-R");

  // 4. R arrives while the app is open. Nobody presses anything.
  await installR();
  await page.getByText(/برنامج R [\d.]+ جاهز، ويمكنك/).waitFor({ timeout: 90000 });
  say("the app found R by itself");
  await shot("5-R-found");

  // 5. The result, and its table in Word.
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

  // 6. A second analysis, and both of them in a file of the thesis.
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

  // 10. If WebView2 disappears later, the app says so.
  console.log(execFileSync("pwsh", ["-NoProfile", "-File", path.join(__dirname, "remove_webview2.ps1")], { encoding: "utf8" }));
  spawn(app, { detached: true, stdio: "ignore" }).unref();
  need(hands("-Do", "message", "-Name", "12-without-webview2").includes("WebView2"), "The message does not name WebView2");
  for (let i = 0; i < 20 && running(); i++) await sleep(250);

  // 11. Removing the app leaves the person's files alone.
  spawnSync(path.join(installed, "uninstall.exe"), ["/S"]);
  for (let i = 0; i < 60 && fs.existsSync(app); i++) await sleep(500);
  need(!fs.existsSync(app), "The app was not removed");
  need([excel, word, thesis].every((f) => fs.existsSync(f)), "Removing the app touched the person's files");
  say("removed; the person's files are still there");
})().catch((e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  process.exit(1);
});
