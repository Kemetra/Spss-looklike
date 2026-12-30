// Drives the installed Windows app through its WebView2 debugging port:
// open the bundled demo study, then visit every section in Arabic and English.
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const out = process.argv[2];

async function connect() {
  let lastError;
  for (let i = 0; i < 30; i++) {
    try {
      return await chromium.connectOverCDP("http://127.0.0.1:9222");
    } catch (e) {
      lastError = e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error("Could not reach the installed app window", { cause: lastError });
}

// Opens a file with an Arabic name and lets the computer's own R compare two groups. The system
// file dialog cannot be driven from here, so the app's commands are called directly.
async function analyseOwnFile(page) {
  const file = path.join(os.tmpdir(), "بيانات.csv");
  fs.writeFileSync(file, "الدرجة,النوع\n1,أنثى\n2,أنثى\n3,أنثى\n4,ذكر\n5,ذكر\n9,ذكر\n");
  const result = await page.evaluate(async (path) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    const data = await invoke("open_dataset", { path, sheet: null });
    return invoke("run_data_analysis", {
      request: { token: data.token, analysis: "compare_groups", outcome: "V1", group: "V2" },
    });
  }, file);
  const table = result.tables.find((t) => t.id === "group_stats");
  const mean = table.columns.findIndex((c) => c.key === "mean");
  const got = table.rows.map((r) => [r.label.names[0], r.cells[mean]]);
  if (JSON.stringify(got) !== JSON.stringify([["أنثى", 2], ["ذكر", 6]])) {
    throw new Error(`Unexpected analysis result: ${JSON.stringify(got)}`);
  }
  console.log(`Analysed a data file with R ${result.rVersion}`);
}

// Runs a script on the file opened above and installs one small library from CRAN, as a person would.
async function runScriptAndInstallLibrary(page) {
  const job = async (command, args) => {
    const done = await page.evaluate(
      async ([command, args]) => {
        const { invoke } = window.__TAURI_INTERNALS__;
        await invoke(command, args);
        for (;;) {
          const job = await invoke("get_r_job");
          if (job.outcome) return { outcome: job.outcome, libraries: await invoke("list_libraries") };
          await new Promise((r) => setTimeout(r, 300));
        }
      },
      [command, args],
    );
    if (done.outcome.type === "failed") throw new Error(`${command}: ${done.outcome.value}`);
    return done;
  };
  const token = await page.evaluate(
    (path) => window.__TAURI_INTERNALS__.invoke("open_dataset", { path, sheet: null }).then((d) => d.token),
    path.join(os.tmpdir(), "بيانات.csv"),
  );
  const code = "aggregate(data$`الدرجة`, list(data$`النوع`), mean)\nplot(data$`الدرجة`)\nlibrary(praise)\n";
  const first = (await job("start_script", { code, token })).outcome.value;
  const kinds = first.blocks.map((b) => b.type).join();
  if (kinds !== "table,plot,error" || first.blocks[0].rows[0][1] !== "أنثى" || first.blocks[2].missingLibrary !== "praise") {
    throw new Error(`Unexpected script result: ${JSON.stringify(first).slice(0, 2000)}`);
  }
  const install = await job("start_library_job", { action: "install", names: ["praise"] });
  if (!install.libraries.some((l) => l.name === "praise" && l.own)) {
    throw new Error(`The library was not installed: ${JSON.stringify(install.outcome)}`);
  }
  const second = (await job("start_script", { code, token })).outcome.value;
  if (second.status !== "finished") throw new Error(`Unexpected second run: ${JSON.stringify(second).slice(0, 2000)}`);
  console.log(`Ran a script with R ${second.rVersion} and ${second.libraries.join(", ")}`);
}

// Reads the commands of this computer's R and the options of one of them.
async function describeCommand(page) {
  const [count, options] = await page.evaluate(async () => {
    const { invoke } = window.__TAURI_INTERNALS__;
    const all = await invoke("list_commands");
    const forms = await invoke("command_forms", { library: "stats", name: "t.test" });
    return [all.length, forms.map((f) => `${f.id}:${f.options.map((o) => o.name)}`)];
  });
  if (count < 1000 || !options[0].startsWith("columns:x,y,alternative") || !options[1]?.startsWith("formula:formula,data")) {
    throw new Error(`Unexpected commands: ${count}, ${options}`);
  }
  console.log(`Read ${count} R commands`);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await connect();
  // The debugging port can open a moment before the window has its page.
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 30000 }));
  page.setDefaultTimeout(15000);
  await page.locator(".app-shell").waitFor();
  await page.screenshot({ path: `${out}/0-start.png` });
  await page.locator('[data-menu="study"]').click();
  await page.locator('[data-demo="Demo: Home Gardening"]').click();
  await page.locator(".track").waitFor({ timeout: 60000 });
  // The app opens in Arabic.
  // What each page exists to show. A page that opens without it is a failure, not a slow success.
  const content = {
    home: ".home-file .btn-primary",
    map: ".tm-files .tm-file-icon",
    plan: ".qn .btn-primary",
    data: ".da-open .btn-primary",
    analyse: ".da-open .btn-primary",
    outputs: ".da-open .btn-primary",
    writing: ".writing-group",
    scripts: "#rs-code",
    study: ".study-pages",
    checks: ".checks-table",
    settings: ".main-content h1",
  };
  const studyPages = [".finding-value", ".main-content h1", ".forest-plot", "#printable-preview-frame"];
  const visit = async (lang, name, button, shows) => {
    await button.click();
    const started = Date.now();
    await page.locator(shows).first().waitFor({ timeout: 5000 });
    console.log(`${lang} ${name}: ready after ${Date.now() - started} ms`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${lang}-${name}.png` });
  };
  for (const lang of ["ar", "en"]) {
    await page.locator(`html[lang="${lang}"]`).waitFor({ state: "attached" });
    for (const [name, shows] of Object.entries(content)) await visit(lang, name, page.locator(`[data-menu="${name}"]`), shows);
    await page.locator('[data-menu="study"]').click();
    for (const [i, shows] of studyPages.entries()) await visit(lang, `study-${i + 1}`, page.locator(".study-pages button").nth(i), shows);
    await page.locator("[data-language-switch]").click();
  }
  await analyseOwnFile(page);
  await runScriptAndInstallLibrary(page);
  await describeCommand(page);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
