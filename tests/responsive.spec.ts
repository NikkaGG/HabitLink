import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const key = () => crypto.randomUUID().slice(0, 8);

test("home list and invite button stop above the safe-area dock", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/?as=preview");
  const home = page.locator("main");
  const invite = button(page, "Invite a friend");
  await expect(invite).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--tg-safe-area-inset-bottom", "24px");
    document.documentElement.style.setProperty("--tg-content-safe-area-inset-bottom", "10px");
  });
  const dock = await page.locator("nav").boundingBox();
  if (!dock) throw Error("Navigation is missing");
  expect(dock.y + dock.height).toBeLessThanOrEqual(568 - 34);
  const edge = await home.evaluate((list) => {
    list.scrollTop = list.scrollHeight;
    return list.getBoundingClientRect().top + list.clientTop + list.clientHeight;
  });
  expect(edge).toBeLessThanOrEqual(dock.y);
  const bounds = await invite.boundingBox();
  if (!bounds) throw Error("Invitation is missing");
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(edge);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(page, "My habits").click();
  await expect(home).toHaveJSProperty("scrollTop", 0);
});

test("two identical habits keep independent marks during slow writes and reload", async ({ page }) => {
  await page.goto(`/?as=${key()}`);
  await button(page, "Get started").click();
  for (let i = 1; i <= 2; i++) {
    await button(page, "New habit").click();
    await page.getByPlaceholder("Habit name").fill("Walk");
    await button(page, "Create habit").click();
    await expect(page.locator(".tick")).toHaveCount(i);
  }
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const calls: string[] = [];
  await page.route("**/api", async (route) => {
    const { action, id } = route.request().postDataJSON();
    if (action === "mark") {
      calls.push(id);
      await gate;
    }
    return route.continue();
  });
  const first = page.locator(".tick").first(),
    second = page.locator(".tick").last();
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(second).toHaveAttribute("aria-pressed", "false");
  await expect(second).toBeEnabled();
  await expect(second).toHaveCSS("opacity", "1");
  await expect(page.locator(".card").last().locator(".lit")).toHaveCount(0);
  await button(page, "Profile").click();
  await expect(button(page, "Time zone")).toBeVisible();
  await button(page, "My habits").click();
  release();
  await expect(first).toBeEnabled();
  await page.reload();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(second).toHaveAttribute("aria-pressed", "false");
  await first.click();
  await expect(first).toBeEnabled();
  await expect(second).toHaveAttribute("aria-pressed", "false");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toBe(calls[1]);
  await second.click();
  await first.click();
  await expect(first).toBeEnabled();
  await expect(second).toBeEnabled();
  await page.reload();
  await expect(page.locator(".tick[aria-pressed=true]")).toHaveCount(2);
  expect(calls[2]).not.toBe(calls[3]);
});
test("custom scroll thumb, edge-to-edge avatar and compact editor", async ({ page }) => {
  await page.setViewportSize({ width: 448, height: 680 });
  await page.goto("/?as=preview");
  await button(page, "Profile").click();
  const avatar = page.locator(".profilePhoto .avatar");
  await expect(avatar).toHaveCSS("box-shadow", "none");
  await expect(avatar.locator("img")).toHaveCSS("width", "56px");
  await button(page, "Time zone").click();
  const handle = page.locator(".scrollHandle");
  await expect(handle).toBeVisible();
  await expect(page.locator(".options")).toHaveCSS("scrollbar-width", "none");
  await page.screenshot({ path: "artifacts/visual/timezones.png" });
  const box = await handle.boundingBox();
  if (!box) throw Error();
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 8, box.y + 85);
  await page.mouse.up();
  expect(await page.locator(".options").evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await button(page, "My habits").click();
  await button(page, "New habit").click();
  await button(page, "Schedule").click();
  await page.getByRole("option", { name: "Selected days" }).click();
  await page.getByPlaceholder("Habit name").fill("Morning walk");
  await page.getByPlaceholder("Habit name").blur();
  for (const [width, height] of [
    [448, 680],
    [360, 640],
    [390, 680],
    [375, 667],
    [320, 568],
    [430, 740],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(button(page, "Create habit")).toBeInViewport({ ratio: 1 });
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollHeight), String(height))
      .toBeLessThanOrEqual(height);
    if (width === 448) await page.screenshot({ path: "artifacts/visual/compact-editor.png" });
  }
});
test("delayed profile response does not block switches or reopen previous screen", async ({ page }) => {
  await page.goto("/?as=preview");
  await button(page, "Friends").click();
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api", async (route) => {
    if (["profile", "feed"].includes(route.request().postDataJSON().action)) await gate;
    await route.continue();
  });
  await button(page, "Michael Johnson").click();
  await expect(page.getByRole("heading", { name: "Michael Johnson" })).toBeVisible();
  await button(page, "Back").click();
  await button(page, "Activity").click();
  await button(page, "Profile").click();
  await expect(button(page, "Time zone")).toBeVisible();
  release();
  await button(page, "My habits").click();
  await expect(page.getByText("Digital detox")).toBeVisible();
});
