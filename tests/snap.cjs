const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  try {
    const page = await b.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });
    page.on("pageerror", (e) => console.log(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 300));
    });
    await page.goto("http://127.0.0.1:3000");
    await page
      .locator("h1")
      .first()
      .waitFor({ timeout: 25000 })
      .catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    console.log(await page.title(), (await page.locator("body").innerText()).slice(0, 500));
    await page.screenshot({ path: "artifacts/visual/preview.png" });
  } finally {
    await b.close();
  }
})();
