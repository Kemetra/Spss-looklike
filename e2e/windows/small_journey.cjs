// The small installer, which holds no R, on a computer without R: the download fails and the app is installed all the
// same, the button in the app says why, R that lies beside the installer is taken, an analysis runs, R comes from its
// real site, and removing the app leaves R alone. Runs only on a throw-away GitHub Windows machine.
//
// node small_journey.cjs SETUP.exe FOLDER-OF-R SHOTS      FOLDER-OF-R: the downloads of scripts/r_runtime.py, named by SHA-256
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { app, closeApp, giveUpAfter, hands, installed, lastWords, need, python, say, shots, sleep, startApp, within } = require("./app.cjs");

const setup = path.resolve(process.argv[2]);
const { version, sha256 } = JSON.parse(fs.readFileSync(path.join(__dirname, "../../scripts/r_runtime.json"), "utf8")).r;
const work = path.join(os.homedir(), "Documents", "رسالتي");
const excel = path.join(work, "ردود الاستبيان.xlsx");

/** Runs a script of this folder beside the others. Gives what it wrote. */
const beside = (file, ...args) =>
  new Promise((done, fail) => {
    const program = spawn("pwsh", ["-NoProfile", "-File", path.join(__dirname, file), ...args]);
    let words = "";
    for (const from of [program.stdout, program.stderr]) from.on("data", (part) => (words += part));
    program.on("exit", (code) => {
      console.log(words.trim());
      if (code === 0) done(words);
      else fail(new Error(`${file} ended with ${code}: ${words}`));
    });
  });

giveUpAfter(21);
(async () => {
  fs.mkdirSync(shots, { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const means = python("write", excel).split(/\s+/);

  // 1. The site of R is out of reach. The installer says so, and installs the app.
  const [pages, question] = await Promise.all([
    beside("hands.ps1", "-Do", "wizard", "-Program", setup, "-Name", "1-install", "-Shots", shots),
    beside("answer_no.ps1", "-Process", path.basename(setup, ".exe")),
  ]);
  need(pages.includes("Download R and install it"), `The installer does not offer R. The pages that were read:\n${pages}`);
  need(question.includes("could not be reached"), "The installer does not say why there is no R");
  need(fs.existsSync(app), "The app is not installed");
  need(!fs.existsSync(path.join(installed, "r-runtime")), "The small installer brought an R");

  // 2. The button in the app tries again, and says why it did not work.
  let { browser, page } = await startApp();
  const get = page.locator(".r-setup").first().getByRole("button", { name: "أحضر R وثبّته", exact: true });
  await get.waitFor({ timeout: 60000 });
  await get.click();
  await page.locator(".r-setup [role=alert]", { hasText: "تعذّر الوصول إلى موقع R" }).first().waitFor({ timeout: 60000 });
  await page.screenshot({ path: path.join(shots, "2-no-connection.png") });
  say("without a way to the site of R the app is installed, and says what to do");
  await browser.close();
  await closeApp();

  // 3. R brought from another computer lies beside the installer.
  const brought = path.join(path.dirname(setup), `R-${version}-win.exe`);
  fs.copyFileSync(path.join(path.resolve(process.argv[3]), sha256), brought);
  hands("-Do", "wizard", "-Program", setup, "-Name", "3-install-with-R");
  ({ browser, page } = await startApp());
  const snapshot = () => page.evaluate(() => window.__TAURI_INTERNALS__.invoke("get_runtime_snapshot", {}));
  const r = await snapshot();
  need(r.rAvailable && r.rVersion.includes(version), `R after the installation: ${r.rVersion} ${r.rProblem} ${r.detectionNote}`);
  need(!r.rscriptPath.startsWith(installed), `R is not a program of its own: ${r.rscriptPath}`);
  need((await page.locator(".r-setup").count()) === 0, "The app asks for R");
  say(`the installer installed R: ${r.rscriptPath}`);

  // 4. An analysis with this R, which has none of the libraries of the full installer.
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.locator(".home-file .btn-primary").click();
  hands("-Do", "file", "-Path", excel, "-Name", "4-open-file");
  await button("استخدم هذا الملف").click();
  await button("اختر التحليل").click();
  await page.locator('.cat-entry[data-kind="compare_groups"]').click();
  await page.locator(".question-choices").waitFor();
  if ((await page.locator(".question-choices").getAttribute("aria-expanded")) === "false") await page.locator(".question-choices").click();
  const pick = async (id, name) => page.locator(id).selectOption(await page.locator(`${id} option`, { hasText: name }).first().getAttribute("value"));
  await pick("#da-outcome", "الرضا");
  await pick("#da-group", "النوع");
  await page.locator("input[name=da-paired]").first().check();
  await button("شغّل التحليل").click();
  await page.locator("section[aria-label='النتيجة'][aria-busy=false]").waitFor({ timeout: 90000 });
  await page.getByRole("tab", { name: "التفاصيل العلمية", exact: true }).click();
  const shown = await page.locator("section[aria-label='النتيجة']").innerText();
  for (const mean of means) need(shown.includes(mean), `The average ${mean} is not on the page`);
  await page.screenshot({ path: path.join(shots, "4-result.png") });
  say("an analysis ran with it");
  await browser.close();
  await closeApp();

  // 5. The real site, by the same way as the installer.
  fs.rmSync(brought);
  const hosts = path.join(process.env.SystemRoot, "System32", "drivers", "etc", "hosts");
  fs.writeFileSync(hosts, fs.readFileSync(hosts, "utf8").split(/\r?\n/).filter((line) => !/r-project\.org|rstudio\.com/.test(line)).join("\r\n"));
  within(1, "ipconfig", ["/flushdns"]);
  say("getting R from its real site");
  // The app gives the download twelve minutes, and then R installs itself.
  const real = within(16, app, ["--get-r", path.dirname(setup)]);
  console.log(real.stdout?.trim());
  // The site refuses GitHub's machines now and then (12) or breaks off (11), which says nothing about the app.
  need([0, 11, 12].includes(real.status), `Getting R from its site ended with ${real.status}`);
  say(real.status === 0 ? "R came from its real site" : "NOT PROVED TODAY: the site of R did not give the file");

  // 6. Removing the app leaves R, a program of its own.
  say("removing the app");
  within(3, path.join(installed, "uninstall.exe"), ["/S"]);
  for (let i = 0; i < 60 && fs.existsSync(app); i++) await sleep(500);
  need(!fs.existsSync(app), "The app was not removed");
  need(fs.existsSync(r.rscriptPath), "Removing the app removed the R of the person");
  say("removed; R is still there");
})().catch(async (e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  console.error(`The app says: ${await lastWords().catch((other) => other.message)}`);
  process.exit(1);
});
