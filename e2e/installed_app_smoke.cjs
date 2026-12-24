// Drives the installed Windows app through its WebView2 debugging port:
// open the bundled demo study, then visit every section in Arabic and English.
const { chromium } = require("playwright-core");
const fs = require("node:fs");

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

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await connect();
  // The debugging port can open a moment before the window has its page.
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 30000 }));
  page.setDefaultTimeout(15000);
  await page.locator(".app-shell").waitFor();
  await page.screenshot({ path: `${out}/0-start.png` });
  await page.locator('[data-demo="Demo: V38 Fictional"]').click();
  await page.locator(".track").waitFor({ timeout: 60000 });
  // The app opens in Arabic. The language button sits among the sections, so it is left out of the tour.
  // What each page exists to show. A page that opens without it is a failure, not a slow success.
  const content = { 1: ".finding-value", 3: ".forest-plot", 4: "#printable-preview-frame" };
  const sections = page.locator(".nav-item:not([data-language-switch])");
  for (const lang of ["ar", "en"]) {
    await page.locator(`html[lang="${lang}"]`).waitFor({ state: "attached" });
    for (let i = 0; i < (await sections.count()); i++) {
      await sections.nth(i).click();
      const started = Date.now();
      if (content[i + 1]) await page.locator(content[i + 1]).first().waitFor({ timeout: 5000 });
      console.log(`${lang} section ${i + 1}: ready after ${Date.now() - started} ms`);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${lang}-${i + 1}.png` });
    }
    await page.locator("[data-language-switch]").click();
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
