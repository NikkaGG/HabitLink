import { test, expect, type Page } from "@playwright/test";
import { existsSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import pixelmatch from "pixelmatch";
const round = process.env.ROUND || "refined";
async function shot(page: Page, n: number, poster = false) {
  const folder = `artifacts/visual/large-${round}${poster ? "-poster" : ""}-`;
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
  const path = `${folder + n}.png`;
  await page.screenshot({ path, animations: "disabled" });
  const source = `references/screenshots/large-${n}.png`;
  if (!existsSync(source)) return;
  const width = 332,
    height = 566;
  const ref = await sharp(source)
    .extract({ left: 53, top: 317, width, height })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const actual = await sharp(path)
    .extract({ left: 0, top: 0, width: 390, height: 665 })
    .resize(width, height)
    .ensureAlpha()
    .raw()
    .toBuffer();
  const raw = { width, height, channels: 4 as const };
  const diff = Buffer.alloc(ref.length),
    overlay = Buffer.from(actual.map((x, i) => (x + ref[i]) / 2));
  const changed = pixelmatch(ref, actual, diff, width, height, { threshold: 0.1, includeAA: true });
  writeFileSync(
    `${folder + n}.json`,
    JSON.stringify({
      changed,
      pixels: width * height,
      match: +(100 - (100 * changed) / (width * height)).toFixed(2),
    }),
  );
  await sharp({ create: { width: width * 4, height, channels: 4, background: "#141414" } })
    .composite([ref, actual, overlay, diff].map((input, i) => ({ input, raw, left: i * width, top: 0 })))
    .png()
    .toFile(`${folder + n}-comparison.png`);
  await sharp(`${folder + n}-comparison.png`)
    .extract({ left: 0, top: 0, width: width * 2, height })
    .png()
    .toFile(`${folder + n}-pair.png`);
  // R1 and R4 in the supplied references include illustrations over the UI.
  if (poster || n === 2 || n === 3) {
    expect.soft(changed / (width * height), `R${n} reference composition`).toBeLessThanOrEqual(0.05);
  }
}
test("mobile references", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 180));
  });
  await page.goto("/?as=social");
  await expect(page.getByText("Team workout")).toBeVisible();
  await shot(page, 1);
  await page.goto("/?as=social&poster=1");
  await expect(page.getByText("Team workout")).toBeVisible();
  await shot(page, 1, true);
  await page.locator(".portraitPair").click();
  await expect(page.locator(".portraitPair")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New habit", exact: true })).toBeVisible();
  await page.goto("/?as=gym");
  await page.getByText("Go to the gym").click();
  await page.getByText("Invite a friend").click();
  await expect(page.getByText("Invite your friends to")).toBeVisible();
  await shot(page, 3);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByText("Back").click();
  await page.goto("/?as=feed");
  await page.getByRole("button", { name: "Activity" }).click();
  await expect(page.getByText("Michael Johnson")).toBeVisible();
  await shot(page, 4);
  await page.goto("/?as=feed&screen=activity&poster=1");
  await expect(page.getByText("Michael Johnson")).toBeVisible();
  await expect(page.getByText("is now Jacob’s friend")).toBeVisible();
  await shot(page, 4, true);
  await page.locator(".medallion").click();
  await expect(page.locator(".medallion")).toHaveCount(0);
  await expect(page.getByText("is now your friend")).toBeVisible();
  for (const width of [360, 375, 390, 393, 414, 430]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=custom");
  await expect(page.getByText("Digital detox")).toBeVisible();
  await shot(page, 2);
  for (const width of [360, 375, 390, 393, 414, 430, 844, 1280]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  expect(errors).toEqual([]);
});

test("home avatar check-ins fit compact cards and open a live roster", async ({ page }) => {
  await page.goto("/?as=preview");
  const wide = page.locator(".card").first();
  const compact = page.locator(".card").nth(1);
  await expect(wide.locator(".faceBadge")).toHaveCount(5);
  await expect(wide.locator('[data-done="true"] .faceMark svg')).toHaveCount(2);
  await expect(compact.locator(".faceMore > :visible")).toHaveText("+3");
  await expect(compact.locator('.faceBadge[data-done="true"]')).toHaveCount(2);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
  await page.screenshot({ path: "artifacts/visual/avatar-status.png", animations: "disabled" });
  for (const width of [320, 360, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 680 });
    await expect(compact.locator(".faceMore > :visible")).toHaveText(width < 390 ? "+4" : "+3");
    await expect(compact.locator(".faceBadge:visible").first()).toHaveAttribute("data-done", "true");
    const fits = await page.locator(".faceStatus").evaluateAll((buttons) =>
      buttons.every((button) => {
        const rect = button.getBoundingClientRect();
        const icon = button.parentElement?.querySelector(".cardMain > svg")?.getBoundingClientRect();
        const tick = button.parentElement?.querySelector(".tick")?.getBoundingClientRect();
        return (
          icon &&
          tick &&
          icon.right <= rect.left &&
          tick.left >= rect.right &&
          rect.width >= 44 &&
          rect.height >= 44
        );
      }),
    );
    expect(fits, `separate targets at ${width}px`).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await compact.locator(".faceMore").click();
  const roster = page.getByRole("dialog");
  await expect(roster.locator(".progressMember")).toHaveCount(6);
  await expect(roster.locator('.progressMember[data-done="true"]')).toHaveCount(2);
  await page.screenshot({ path: "artifacts/visual/avatar-roster.png", animations: "disabled" });
  await roster.getByRole("button", { name: "Close" }).click();
  await expect(compact.locator(".tick")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".calendar")).toHaveCount(0);
});

test("detail, challenge, settings and friend profile layouts", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  async function capture(name: string) {
    await page.evaluate(() => document.fonts.ready);
    for (const width of [360, 375, 390, 393, 414, 430]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width === 390) await page.screenshot({ path: `artifacts/visual/${name}.png`, fullPage: true });
    }
  }
  await page.goto("/?as=preview");
  await page.getByText("Lock in", { exact: true }).click();
  await capture("detail");
  await button("Start a challenge").click();
  await capture("challenge");
  await button("Close").click();
  await button("Back").click();
  await button("New habit").click();
  await capture("editor");
  await button("Close").click();
  await button("Profile").click();
  await capture("settings");
  await button("Friends").click();
  await capture("friends");
  await page.getByText("Michael Johnson").click();
  await page.getByText("Manage friend", { exact: true }).click();
  await expect(button("Block")).toBeVisible();
  await capture("profile");
});
