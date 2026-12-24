// Drives the installed Windows app through its WebView2 debugging port:
// open the bundled demo study, then visit every section in English and Arabic.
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
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(15000);
  await page.locator(".app-shell").waitFor();
  await page.screenshot({ path: `${out}/0-start.png` });
  await page.getByRole("button", { name: "Demo: V38 Fictional" }).click();
  await page.getByText("FRZ-SYNTH-2026-12-01").first().waitFor();
  for (const lang of ["en", "ar"]) {
    for (let i = 0; i < 5; i++) {
      await page.locator(".nav-item").nth(i).click();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${out}/${lang}-${i + 1}.png` });
    }
    await page.getByRole("button", { name: /Switch interface language/ }).click();
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
