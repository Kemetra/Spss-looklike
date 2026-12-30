// The first day of a person who is not a programmer, on a computer without R and without WebView2:
// the installer page by page, an Excel file, an analysis with the R that came with the app, a Word table, a second
// analysis, the libraries, the thesis in a file, a second install over the first, the saved thesis again, places on a
// computer that make trouble, a damaged R, and removing the app. Runs only on a throw-away GitHub Windows machine.
//
// node first_journey.cjs SETUP.exe SHOTS
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { app, closeApp, giveUpAfter, hands, installed, instances, lastWords, need, python, running, say, shots, sleep, windowOfApp, within } = require("./app.cjs");

const setup = path.resolve(process.argv[2]);
const work = path.join(os.homedir(), "Documents", "رسالتي");
const excel = path.join(work, "ردود الاستبيان.xlsx");
const word = path.join(work, "جدول المقارنة.docx");
const thesis = path.join(work, "رسالة الماجستير.tsout");

/**
 * What an address of the site of R leads to. The site sometimes breaks a connection off, is down, or refuses GitHub's
 * machines for a while because they ask too often (429). That says nothing about the app, so it is asked again, for seven
 * minutes, or ten when it asks for more patience itself or stays silent. Every other answer, such as a page that is not
 * there, comes back at once.
 */
async function download(read, address, copies, onlyWhenRefused = false) {
  const waits = [5, 15, 40, 120, 240];
  const begin = Date.now();
  for (let i = 0; ; i++) {
    const problems = [];
    let asked = 0;
    let refusedThere = false; // By the site itself.
    for (const place of [address, ...copies]) {
      if (onlyWhenRefused && place !== address && !refusedThere) break;
      try {
        // The limit also holds for reading: a site that accepts the call and stays silent would use up the time of the job.
        const answer = await fetch(place, { signal: AbortSignal.timeout(120000) });
        const refused = answer.status === 429 || answer.status >= 500;
        if (place === address) refusedThere = refused;
        // A copy may be behind the site; only the site itself says that a file is not there.
        if (!refused && (place === address || answer.ok)) {
          const content = await read(answer);
          if (problems.length) say(`${problems.join("; ")}. Taken from ${place}`);
          return { answer, content };
        }
        problems.push(`${place} answered ${answer.status}`);
        if (refused) asked = Math.max(asked, Number(answer.headers.get("retry-after")) || 0);
      } catch (e) {
        problems.push(`${place}: ${e.cause ?? e}`);
      }
    }
    const wait = Math.max(waits[i] ?? 0, Math.min(asked, 120));
    need(i < waits.length && Date.now() - begin + wait * 1000 < 600000, `The site of R gave no answer for minutes. Unless its address has died, that says nothing about the app: ${problems.join("; ")}`);
    say(`${problems.join("; ")}. Asked again in ${wait} seconds`);
    await sleep(wait * 1000);
  }
}

/** Installs the newest R from the address that the app gives, while the app is open. */
async function installR() {
  // bare_computer.ps1 closed the way to the site of R.
  const hosts = path.join(process.env.SystemRoot, "System32", "drivers", "etc", "hosts");
  fs.writeFileSync(hosts, fs.readFileSync(hosts, "utf8").split(/\r?\n/).filter((line) => !line.includes("r-project.org")).join("\r\n"));
  within(1, "ipconfig", ["/flushdns"]);
  // Two other sites of CRAN with the same files. The page is asked there only when its own site answers and refuses: a dead
  // address must show, because it is the one that the app gives.
  const sites = (file) => ["cran.rstudio.com", "cran.r-project.org"].map((site) => new URL(file, `https://${site}`).href);
  const address = "https://cloud.r-project.org/bin/windows/base/release.html";
  const { answer, content: text } = await download((page) => page.text(), address, sites("/bin/windows/base/release.html"), true);
  // The page only names the file beside it, and the copies have the same page.
  const next = /url=([^"'\s>]+\.exe)/i.exec(text);
  // What came instead tells a site that is down from a page that has changed.
  need(next, `The address of R no longer leads to its installer. ${answer.url} answered ${answer.status}: ${text.replace(/\s+/g, " ").slice(0, 600)}`);
  const file = path.join(os.tmpdir(), "R-setup.exe");
  const program = new URL(next[1], address);
  const { answer: installer, content } = await download((bytes) => bytes.arrayBuffer(), program.href, sites(program.pathname));
  need(installer.ok, `The installer of R is not at its address: ${installer.url} answered ${installer.status}`);
  fs.writeFileSync(file, Buffer.from(content));
  say(`R downloaded: ${next[1]}, ${Math.round(fs.statSync(file).size / 1e6)} MB`);
  // Not spawnSync: the app must be watched while R is being copied. "/CURRENTUSER" is what a person without rights gets.
  // On GitHub's machine, where everybody is an administrator, the installer puts R in Program Files all the same.
  const code = await new Promise((done) => spawn(file, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER"]).on("exit", done));
  need(code === 0, `The installer of R ended with ${code}`);
  say("R installed");
}

/** Keeps a file open the way Word does: others may read it, and nobody may write or replace it. Returns how to close it. */
async function holdOpen(file) {
  const program = spawn("pwsh", ["-NoProfile", "-Command", "$f = [IO.File]::Open($env:HELD, 'Open', 'ReadWrite', 'Read'); [Console]::WriteLine('open'); Start-Sleep 300"], { env: { ...process.env, HELD: file }, stdio: ["ignore", "pipe", "inherit"] });
  const ended = new Promise((done) => program.on("exit", done));
  const first = await Promise.race([new Promise((done) => program.stdout.once("data", (words) => done(String(words).trim()))), ended]);
  need(first === "open", `The other program could not open ${file}: ${first}`);
  return () => {
    program.kill();
    return ended;
  };
}

/** Takes the right to write in a folder away from everybody. Returns how to give it back. */
function lock(folder) {
  const icacls = (...args) => {
    const run = within(1, "icacls", [folder, ...args]);
    need(run.status === 0, `icacls ${args.join(" ")}: ${run.stdout} ${run.stderr}`);
  };
  // Everybody, whatever the language of Windows: new files and new folders.
  icacls("/deny", "*S-1-1-0:(WD,AD)");
  const probe = path.join(folder, "probe.txt");
  try {
    fs.writeFileSync(probe, "");
  } catch {
    return () => icacls("/remove:d", "*S-1-1-0");
  }
  throw new Error("The folder can still be written, so the step would prove nothing");
}

giveUpAfter(31);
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
  /** Runs R by the command behind the button, because a script that is run on the page joins the results of the thesis. */
  const script = (code) => page.evaluate(async (code) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    await invoke("start_script", { code, token: null });
    for (;;) {
      const { outcome } = await invoke("get_r_job");
      if (outcome) return JSON.stringify(outcome);
      await new Promise((r) => setTimeout(r, 500));
    }
  }, code);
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
  const pick = async (id, name) => page.locator(id).selectOption(await page.locator(`${id} option`, { hasText: name }).first().getAttribute("value"));
  const compare = async () => {
    await page.locator('.cat-entry[data-kind="compare_groups"]').click();
    // The question stands as a sentence, and the form is among the choices.
    await page.locator(".question-choices").waitFor();
    if ((await page.locator(".question-choices").getAttribute("aria-expanded")) === "false") await page.locator(".question-choices").click();
    await pick("#da-outcome", "الرضا");
    await pick("#da-group", "النوع");
    await page.locator("input[name=da-paired]").first().check();
  };
  await compare();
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
  const noDraft = (folder) => need(!fs.readdirSync(folder).some((f) => f.endsWith(".tmp")), "A draft was left beside the thesis");
  noDraft(work);

  // 6. The libraries that came with the app, for a person who writes scripts. There is still no way to the site of R.
  await go("scripts");
  await page.getByRole("tab", { name: "مكتبات R", exact: true }).click();
  await page.getByText("جاءت مع البرنامج", { exact: true }).first().waitFor({ timeout: 60000 });
  const names = await page.locator(".rs-libraries tbody tr td:first-child").allInnerTexts();
  const brought = await page.getByText("جاءت مع البرنامج", { exact: true }).count();
  need(names.length >= 17 && brought === names.length, `${brought} of ${names.length} libraries came with the app`);
  await shot("7-libraries");
  const opened = await script(`for (p in c(${names.map((n) => JSON.stringify(n.trim())).join(", ")})) library(p, character.only = TRUE)\ncat("opened:", ${names.length})\n`);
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

  // 10. Places that make trouble. First a temporary folder with a space and Arabic letters, as a person called so can have.
  // Only from here on, because Windows mostly gives such a person a short path without the space.
  const temporary = path.join(os.homedir(), "أحمد علي", "Temp");
  fs.mkdirSync(temporary, { recursive: true });
  spawn(app, { detached: true, stdio: "ignore", env: { ...process.env, TEMP: temporary, TMP: temporary } }).unref();
  ({ browser, page } = await windowOfApp());
  await button("أكمل التحليل").click();
  await page.locator(".an-form").waitFor();
  await go("analyse");
  await compare();
  await button("شغّل التحليل").click();
  await openTables();
  const there = await read();
  for (const mean of means) need(there.includes(mean), `With a space in the temporary folder, the average ${mean} is not on the page: ${there}`);
  await shot("11-temporary-folder");
  const where = await script('cat("there:", grepl("أحمد علي", normalizePath(tempdir()), fixed = TRUE), "|", tempdir(), "\\n")');
  need(where.includes("there: TRUE"), `A script did not run in the temporary folder of the person: ${where}`);
  say(`an analysis and a script ran with the temporary folder ${temporary}`);

  // The file of the thesis is open in another program, and then its folder may not be written.
  const refusal = page.getByText("إذا كان الملف مفتوحًا في برنامج آخر فأغلقه").first();
  const savedAt = () => JSON.parse(fs.readFileSync(thesis, "utf8")).savedAt;
  const save = async (why) => {
    const last = savedAt();
    await fileMenu("save");
    for (let i = 0; i < 40 && savedAt() === last; i++) await sleep(250);
    need(savedAt() !== last, `${why}: the thesis was not saved. The page: ${await page.locator(".app-shell").innerText()}`);
  };
  const refused = async (why, name, giveBack) => {
    const before = fs.readFileSync(thesis);
    const last = savedAt();
    await fileMenu("save");
    await refusal.waitFor().catch(async () => {
      throw new Error(`${why}: the app does not say what to do. The file ${savedAt() === last ? "was not" : "was"} saved. The page: ${await page.locator(".app-shell").innerText()}`);
    });
    await shot(name);
    need(fs.readFileSync(thesis).equals(before), `${why}: the saved thesis is not the one it was`);
    await giveBack();
    noDraft(work);
    await save(`${why}, afterwards`);
    await refusal.waitFor({ state: "detached" });
    say(`${why}: the app said what to do, the file stayed whole, and saving worked afterwards`);
  };
  await go("outputs");
  await save("before the trouble");
  await refused("a thesis that is open in another program", "11-file-held", await holdOpen(thesis));
  await refused("a folder that may not be written", "11-folder-locked", lock(work));

  // The window of Windows takes 259 letters at most. The draft that is written beside this file has more.
  let deep = work;
  while (deep.length < 222) deep = path.join(deep, "نتائج الدراسة الميدانية");
  const far = path.join(deep, "نسخة.tsout");
  fs.mkdirSync(deep, { recursive: true });
  await fileMenu("save-as");
  hands("-Do", "file", "-Path", far, "-Name", "11-deep-folder");
  await page.locator(".top-thesis", { hasText: /نسخة.*محفوظة/ }).waitFor();
  need(fs.existsSync(far), `The thesis is not in the deep folder (${far.length} letters)`);
  noDraft(deep);
  await shot("11-deep-folder-saved");
  // Longer than any window gives, by the commands behind saving and opening.
  const farther = path.join(deep, "الجزء الثاني من نتائج الدراسة الميدانية", "نسخة.tsout");
  fs.mkdirSync(path.dirname(farther));
  const copy = JSON.parse(fs.readFileSync(far, "utf8"));
  const readAgain = await page.evaluate(async ([path, doc]) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    await invoke("save_output_file", { path, doc, replaces: null });
    return (await invoke("open_output_file", { path })).items.length;
  }, [farther, copy]);
  need(readAgain === copy.items.length, `${readAgain} of ${copy.items.length} results came back from a path of ${farther.length} letters`);
  say(`saved and opened with paths of ${far.length} and ${farther.length} letters`);

  // How long three calculations take here, for docs/plans/2026-12-27-speed-baseline.md. The two models share their
  // samples with other copies of R. They only print: this machine is not a laptop.
  const axes = Array.from({ length: 6 }, (_, axis) => axis);
  let seed = 7;
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647 + (seed = (seed * 48271) % 2147483647) / 2147483647 - 1;
  const people = Array.from({ length: 300 }, () => {
    const mind = axes.map(chance);
    mind[5] = 0.6 * mind[0] + 0.4 * mind[1] + 0.6 * chance();
    return mind.flatMap((m) => [0, 1, 2, 3].map(() => Math.min(5, Math.max(1, Math.round(3 + 2 * m + chance())))));
  });
  const answers = path.join(work, "times.csv");
  fs.writeFileSync(answers, [people[0].map((_, i) => `Q${i + 1}`), ...people].map((row) => row.join(",")).join("\n") + "\n");
  const structure = { constructs: axes.map((axis) => ({ name: `L${axis + 1}`, items: [1, 2, 3, 4].map((item) => `V${axis * 4 + item}`) })), paths: axes.slice(0, 5).map((axis) => [axis, 5]) };
  for (const [name, request] of [
    ["a correlation", { analysis: "correlation", variables: ["V1", "V2"] }],
    ["PLS-SEM, six axes", { analysis: "pls", variables: [], structure }],
    ["a covariance model, six axes", { analysis: "sem", variables: [], structure }],
  ]) {
    const said = await page.evaluate(async ([path, request]) => {
      const { invoke } = window.__TAURI_INTERNALS__;
      try {
        const { token } = await invoke("open_dataset", { path });
        const start = performance.now();
        await invoke("run_data_analysis", { request: { token, ...request } });
        return `${((performance.now() - start) / 1000).toFixed(1)} s`;
      } catch (e) {
        return `no time, because ${e}`;
      }
    }, [answers, request]);
    say(`${name}: ${said} with ${os.cpus().length} processors`);
  }
  await browser.close();
  await closeApp();

  // 11. An antivirus program takes a part of R away. The app says how to get R, and finds the new one by itself.
  fs.rmSync(path.join(installed, "r-runtime", "bin", "x64", "R.dll"));
  spawn(app, { detached: true, stdio: "ignore" }).unref();
  ({ browser, page } = await windowOfApp());
  await page.locator(".r-setup").first().waitFor({ timeout: 120000 });
  await shot("12-R-damaged");
  await installR();
  await page.getByText(/برنامج R [\d.]+ جاهز، ويمكنك/).waitFor({ timeout: 120000 });
  const other = await snapshot();
  if (!other.rAvailable || other.rscriptPath.startsWith(installed)) {
    const damaged = within(0.5, r.rscriptPath, ["--vanilla", "-e", "cat(R.home())"]);
    throw new Error(`The app uses ${other.rscriptPath}, which ${other.rAvailable ? "starts" : "does not start"}. The damaged R ends with ${damaged.status}: ${damaged.stdout} ${damaged.stderr}`);
  }
  say(`the app found the R of the person by itself: ${other.rscriptPath}`);
  await shot("12-R-found");
  await browser.close();
  await closeApp();

  // 12. If WebView2 disappears later, the app says so.
  say("removing WebView2");
  const removed = within(5, "pwsh", ["-NoProfile", "-File", path.join(__dirname, "remove_webview2.ps1")]);
  need(removed.status === 0, `WebView2 was not removed: ${removed.stdout} ${removed.stderr}`);
  console.log(removed.stdout);
  spawn(app, { detached: true, stdio: "ignore" }).unref();
  need(hands("-Do", "message", "-Name", "13-without-webview2").includes("WebView2"), "The message does not name WebView2");
  for (let i = 0; i < 20 && running(); i++) await sleep(250);

  // 13. Removing the app leaves the person's files alone, and takes its R along.
  say("removing the app");
  within(3, path.join(installed, "uninstall.exe"), ["/S"]);
  for (let i = 0; i < 60 && fs.existsSync(app); i++) await sleep(500);
  need(!fs.existsSync(app), "The app was not removed");
  for (let i = 0; i < 60 && fs.existsSync(path.join(installed, "r-runtime")); i++) await sleep(1000);
  need(!fs.existsSync(path.join(installed, "r-runtime")), "The R of the app was left behind");
  need([excel, word, thesis, far].every((f) => fs.existsSync(f)), "Removing the app touched the person's files");
  say("removed; the person's files are still there");
})().catch(async (e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  console.error(`The app says: ${await lastWords().catch((other) => other.message)}`);
  process.exit(1);
});
