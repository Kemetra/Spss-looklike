// A person who has worked with an older version for some days installs the new one over it: the thesis they saved, the
// results and the note they had not saved yet, their data file and their settings are all there, with the same numbers,
// and the work goes on. Runs only on a throw-away GitHub Windows machine.
//
// node update_journey.cjs OLDER-SETUP.exe NEW-SETUP.exe SHOTS
// The older version is always the one that windows-installer.yml names, so the first part follows its pages, not today's.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { closeApp, giveUpAfter, hands, installed, lastWords, need, python, say, shots, sleep, startApp } = require("./app.cjs");

const [older, newer] = process.argv.slice(2, 4).map((p) => path.resolve(p));
const work = path.join(os.homedir(), "Documents", "رسالتي");
const excel = path.join(work, "ردود الاستبيان.xlsx");
const thesis = path.join(work, "رسالة الماجستير.tsout");
const untouched = path.join(work, "نسخة قديمة.tsout");
const NOTE = "سؤال للمشرف قبل التحديث";

/** The places where something that was said before is gone or says something else. A newer version may say more. */
function lost(old, now, at = "") {
  if (Array.isArray(old)) return Array.isArray(now) && now.length === old.length ? old.flatMap((x, i) => lost(x, now[i], `${at}[${i}]`)) : [at];
  if (typeof old !== "object" || old === null) return Object.is(old, now) ? [] : [at];
  if (typeof now !== "object" || now === null) return [at];
  // Opening the app again changes when the work was last kept, and whether a result is open.
  return Object.entries(old).flatMap(([key, x]) => (["savedAt", "showResult"].includes(key) ? [] : lost(x, now[key], `${at}.${key}`)));
}
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
/** Every number of a result, by the names of its table, row and column. */
const numbers = (result) =>
  new Map(result.tables.flatMap((t) => t.rows.flatMap((r) => t.columns.map((c, i) => [[t.id, t.subject?.key, r.label.key, c.key].join("|"), r.cells[i]]))));

/** What a person does on a page of the app, in both versions. */
function personAt(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const go = (menu) => page.locator(`[data-menu="${menu}"]`).click();
  const results = page.locator(".sidepanel .outline-item:not(.out-table)");
  return {
    button,
    go,
    results,
    note: page.getByLabel("نص الملاحظة"),
    shot: (name) => page.screenshot({ path: path.join(shots, `${name}.png`) }),
    ask: (command) => page.evaluate((command) => window.__TAURI_INTERNALS__.invoke(command, {}), command),
    text: () => page.locator(".main-content").innerText(),
    isDark: () => page.evaluate(() => document.documentElement.dataset.theme === "dark"),
    state: (words) => page.locator(".top-thesis", { hasText: words }).waitFor(),
    fileMenu: async (act) => {
      await page.locator(".topbar .top-menu").click();
      await page.locator(`.topbar .act-list [data-act="${act}"]`).click();
    },
    openData: async (name) => {
      await go("home");
      await page.locator(".home-file .btn-primary").click();
      hands("-Do", "file", "-Path", excel, "-Name", name);
      await button("استخدم هذا الملف").click();
    },
    settled: () => page.locator("section[aria-label='النتيجة'][aria-busy=false]").waitFor({ timeout: 90000 }),
    compare: async () => {
      await go("analyse");
      // An analysis that is open stands before the list.
      await page.locator(".cat, .an-back").first().waitFor();
      if (await page.locator(".an-back").count()) await page.locator(".an-back").click();
      await page.locator('.cat-entry[data-kind="compare_groups"]').click();
      // The newer pages ask with a sentence, and keep the form folded.
      await page.locator(".question-choices, #da-outcome").first().waitFor();
      const fold = page.locator(".question-choices[aria-expanded=false]");
      if (await fold.count()) await fold.click();
      for (const [id, name] of [["#da-outcome", "الرضا"], ["#da-group", "النوع"]]) {
        await page.locator(id).selectOption(await page.locator(`${id} option`, { hasText: name }).first().getAttribute("value"));
      }
      await page.locator("input[name=da-paired]").first().check();
      await button("شغّل التحليل").click();
    },
  };
}

giveUpAfter(15);
(async () => {
  fs.mkdirSync(shots, { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const means = python("write", excel).split(/\s+/);

  // 1. The older version, and some work with it: two results in a saved thesis, a note that is not saved, and dark pages.
  hands("-Do", "wizard", "-Program", older, "-Name", "1-older");
  let { browser, page } = await startApp();
  let me = personAt(page);
  const before = hands("-Do", "version", "-Program", path.join(installed, "thesis-studio.exe")).trim();
  await me.openData("1-open-file");
  await me.compare();
  await me.settled();
  await me.go("analyse");
  await page.locator('.cat-entry[data-kind="correlation"]').click();
  for (const name of ["العمر", "الرضا"]) await page.locator(".an-form .da-columns").first().getByRole("checkbox", { name }).check();
  await me.button("شغّل التحليل").click();
  await me.settled();
  await me.go("outputs");
  await me.results.nth(1).waitFor();
  await me.fileMenu("save");
  hands("-Do", "file", "-Path", thesis, "-Name", "1-save-thesis");
  await me.state(/رسالة الماجستير.*محفوظة/);
  fs.copyFileSync(thesis, untouched);
  await me.go("settings");
  await page.getByText("داكنة", { exact: true }).click();
  need(await me.isDark(), "The older version did not turn dark");
  await me.go("outputs");
  await me.button("أضف ملاحظة").click();
  await me.note.fill(NOTE);
  await me.results.nth(2).waitFor();
  // The app writes its own store a moment after each change.
  await sleep(3000);
  const kept = await me.ask("load_outputs_draft");
  const session = await me.ask("load_analysis_session");
  need(kept.items.length === 3 && kept.unsaved, `The older version kept ${kept.items.length} entries`);
  need(session?.source?.path === excel, `The older version did not keep the open data file: ${JSON.stringify(session?.source)}`);
  need(read(thesis).items.length === 2, "The note is in the saved file already, so the step would prove less");
  await me.shot("1-older-work");
  await browser.close();
  await closeApp();
  say(`version ${before}: two results saved, and a note that is not saved`);

  // 2. The new version over it, with the choices that its installer proposes. Nothing of the person is touched.
  const files = [excel, thesis, untouched].map((f) => [f, fs.readFileSync(f)]);
  hands("-Do", "wizard", "-Program", newer, "-Name", "2-newer");
  ({ browser, page } = await startApp());
  me = personAt(page);
  const after = hands("-Do", "version", "-Program", path.join(installed, "thesis-studio.exe")).trim();
  need(before !== after, `The version is still ${after}, so nothing was updated`);
  for (const [file, bytes] of files) need(fs.readFileSync(file).equals(bytes), `The update changed ${file}`);
  const r = await me.ask("get_runtime_snapshot");
  need(r.rAvailable && r.rscriptPath.startsWith(path.join(installed, "r-runtime")), `R after the update: ${r.rscriptPath} ${r.rProblem} ${r.detectionNote}`);
  say(`version ${after} is installed over it`);

  // 3. What was not saved in any file is still there, and so are the settings.
  need(await me.isDark(), "The setting of dark pages is gone");
  const [now, open] = [await me.ask("load_outputs_draft"), await me.ask("load_analysis_session")];
  for (const [what, gone] of [["results", lost(kept, now)], ["open data file", lost(session, open)]]) need(gone.length === 0, `After the update the ${what} lost: ${gone.join(", ")}`);
  await me.go("outputs");
  await me.results.nth(2).waitFor();
  need((await me.results.count()) === 3, `${await me.results.count()} entries after the update`);
  await me.results.first().click();
  let words = await me.text();
  for (const mean of means) need(words.includes(mean), `The average ${mean} is not on the page after the update`);
  await me.results.nth(2).click();
  need((await me.note.inputValue()) === NOTE, "The note that was not saved is gone");
  await me.shot("3-after-update");
  say("the results, the note that was not saved and the settings are there");

  // 4. The work goes on: saved in the same file, which still says all that the older version wrote.
  const old = read(untouched);
  await me.fileMenu("save");
  for (let i = 0; i < 40 && read(thesis).items.length < 3; i++) await sleep(250);
  const again = read(thesis);
  const gone = lost(old, { ...again, items: again.items.slice(0, 2) });
  need(again.items.length === 3 && gone.length === 0, `Saved by the new version, the thesis has ${again.items.length} entries and lost: ${gone.join(", ")}`);

  // 5. A file that only the older version ever wrote.
  await me.fileMenu("new");
  await page.locator(".top-thesis").waitFor({ state: "detached" });
  await me.fileMenu("open");
  hands("-Do", "file", "-Path", untouched, "-Name", "5-open-older-file");
  await me.state(/نسخة قديمة.*محفوظة/);
  await me.go("outputs");
  await me.results.nth(1).waitFor();
  need((await me.results.count()) === 2, `The older file opened with ${await me.results.count()} results`);
  await me.results.first().click();
  words = await me.text();
  for (const mean of means) need(words.includes(mean), `The average ${mean} is not in the older file`);
  await me.shot("5-older-file");
  say("the file of the older version opened with both results");

  // 6. The same comparison, calculated by the new version from the same data file. In an empty thesis, because the app
  // keeps the old entry when the new numbers are the same.
  await me.fileMenu("new");
  await page.locator(".top-thesis").waitFor({ state: "detached" });
  await me.openData("6-open-file");
  await me.compare();
  await me.settled();
  await sleep(3000);
  const fresh = (await me.ask("load_outputs_draft")).items[0].result;
  need(fresh.ranAt !== old.items[0].result.ranAt, "The new version did not calculate anything");
  const [was, is] = [numbers(old.items[0].result), numbers(fresh)];
  const other = [...was].filter(([name, value]) => !(is.get(name) === value || (typeof value === "number" && typeof is.get(name) === "number" && Math.abs(is.get(name) - value) < 1e-9)));
  need(was.size >= 10 && other.length === 0, `Of ${was.size} numbers these are gone or differ: ${other.map(([name, value]) => `${name} ${value} → ${is.get(name)}`).join(", ")}`);
  await me.shot("6-calculated-again");
  say(`calculated again: the same ${was.size} numbers`);
  await browser.close();
  await closeApp();
})().catch(async (e) => {
  console.error(e);
  try {
    hands("-Do", "shot", "-Name", "failed");
  } catch {}
  console.error(`The app says: ${await lastWords().catch((other) => other.message)}`);
  process.exit(1);
});
