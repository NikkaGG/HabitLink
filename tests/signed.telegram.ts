import { test, expect, type Page } from "@playwright/test";
import { botButtonUrl } from "../src/server/entry";
import { createHmac, randomInt } from "node:crypto";
import sharp from "sharp";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
async function webview(
  p: Page,
  first_name: string,
  start_param = "",
  age = 0,
  viaBot = false,
  photo_url?: string,
) {
  const id = randomInt(1e9, 2e9);
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000) - age),
    start_param: viaBot ? "" : start_param,
    user: JSON.stringify({ id, first_name, language_code: "en", photo_url }),
  });
  const key = createHmac("sha256", "WebAppData").update("local-e2e").digest();
  params.set(
    "hash",
    createHmac("sha256", key)
      .update(Array.from(params, ([k, v]) => `${k}=${v}`).join("\n"))
      .digest("hex"),
  );
  await p.route("https://telegram.org/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
  await p.addInitScript(
    ({ initData, start_param }) => {
      const noop = () => {};
      const app = {
        initData,
        initDataUnsafe: { start_param },
        colorScheme: "light",
        ready: noop,
        close: noop,
        expand: noop,
        setHeaderColor: noop,
        isVersionAtLeast: () => true,
        viewportStableHeight: 844,
        onEvent: (name: string, fn: () => void) => window.addEventListener(name, fn),
        offEvent: (name: string, fn: () => void) => window.removeEventListener(name, fn),
        BackButton: {
          show: noop,
          hide: noop,
          onClick: (f: () => void) => window.addEventListener("tgback", f),
          offClick: (f: () => void) => window.removeEventListener("tgback", f),
        },
        openTelegramLink: (url: string) => (document.documentElement.dataset.share = url),
      };
      Object.assign(window, { Telegram: { WebApp: app } });
      window.addEventListener("dark", () => {
        app.colorScheme = "dark";
        window.dispatchEvent(new Event("themeChanged"));
      });
    },
    { initData: params.toString(), start_param: viaBot ? "" : start_param },
  );
  const route = viaBot
    ? new URL(botButtonUrl(`/start ${start_param}`, String(id), "https://example.test", "local-e2e")).search
    : "?startapp=bogus&as=preview";
  await p.goto(`/${route}`);
}
for (const viaBot of [false, true]) {
  test(`${viaBot ? "Legacy bot button" : "Main Mini App"} signed A to B through onboarding, retry, feed and both friend lists`, async ({
    page,
    context,
  }) => {
    await webview(page, "Alice");
    await button(page, "Get started").click();
    await button(page, "Friends").click();
    await button(page, "Add friend").click();
    await button(page, "Invite a friend").click();
    const link = await page.getByLabel("Copy link").inputValue();
    expect(link).toMatch(/^https:\/\/t\.me\/habitlink_robot\?startapp=[a-zA-Z0-9_-]{32}$/);
    expect(await page.locator("html").getAttribute("data-share")).toBe(
      `https://t.me/share/url?url=${encodeURIComponent(link)}`,
    );
    await button(page, "Close").click();
    const b = await context.newPage();
    const param = new URL(link).searchParams.get("startapp") || "";
    await webview(b, "Bob", param, 0, viaBot);
    let failed = false;
    await b.route("**/api", (route) => {
      if (!failed && route.request().postDataJSON().action === "preview") {
        failed = true;
        return route.abort();
      }
      return route.continue();
    });
    await button(b, "Get started").click();
    await expect(b.locator("main").getByRole("alert")).toContainText("Couldn’t connect");
    await button(b, "Retry").click();
    await expect(b.getByText("Alice")).toBeVisible();
    await button(b, "Accept").click();
    await expect(button(b, "Alice")).toBeVisible();
    await button(page, "Friends").click();
    await expect(button(page, "Bob")).toBeVisible();
    await button(b, "Activity").click();
    await expect(b.getByText("is now your friend")).toBeVisible();
    await button(b, "Friends").click();
    await expect(b.getByLabel("Paste the link or code")).toHaveCount(0);
    await button(b, "Add friend").click();
    await b.getByText("Already have an invite link?", { exact: true }).click();
    await b
      .getByLabel("Paste the link or code")
      .fill(link.replace("?startapp=", viaBot ? "?start=" : "/HabitLink?startapp="));
    await button(b, "Review invitation").click();
    await expect(b.locator("main").getByRole("alert")).toContainText("expired");
  });
}
async function checkPhoto(page: Page, container: string) {
  const avatar = page.locator(`${container} .avatarPhoto`).first();
  const image = avatar.locator("img");
  await expect(image).toBeVisible();
  await image.evaluate((img: HTMLImageElement) => img.decode());
  await expect(avatar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(avatar).toHaveCSS("background-image", "none");
  await expect(avatar).toHaveCSS("box-shadow", "none");
  await expect(avatar).toHaveCSS("border-width", "0px");
  await expect(image).toHaveCSS("object-fit", "cover");
  await expect(image).toHaveCSS("filter", "none");
  expect(await image.boundingBox()).toEqual(await avatar.boundingBox());
}

test("friends see a shared habit before check-in, then lose access when hidden", async ({
  page,
  context,
}) => {
  const photo = "https://avatars.example.test/alice.png";
  const body = await sharp("public/woman.png").flatten({ background: "#84c8c7" }).png().toBuffer();
  await context.route(photo, (route) => route.fulfill({ contentType: "image/png", body }));
  await webview(page, "Alice", "", 0, false, photo);
  await button(page, "Get started").click();
  await button(page, "Profile").click();
  await checkPhoto(page, ".profilePhoto");
  await button(page, "Friends").click();
  await button(page, "Add friend").click();
  await checkPhoto(page, ".art");
  await button(page, "Invite a friend").click();
  const link = await page.getByLabel("Copy link").inputValue();
  await button(page, "Close").click();
  await button(page, "My habits").click();
  const b = await context.newPage();
  await webview(b, "Bob", new URL(link).searchParams.get("startapp") || "");
  await button(b, "Get started").click();
  await button(b, "Accept").click();
  await checkPhoto(b, ".friendRow");
  await button(b, "Alice").click();
  await checkPhoto(b, ".profilePhoto");
  await expect(b.getByText("No habits visible to friends")).toBeVisible();
  await button(page, "New habit").click();
  await page.getByPlaceholder("Habit name").fill("Evening walk");
  const toggle = page.getByLabel("Visible to friends");
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await button(page, "Create habit").click();
  await expect(button(page, "Check in Evening walk")).toHaveAttribute("aria-pressed", "false");
  const resume = () => b.evaluate(() => window.dispatchEvent(new Event("activated")));
  await resume();
  await expect(b.getByText("Evening walk", { exact: false })).toBeVisible();
  await button(b, "Back").click();
  await expect(button(b, "Alice")).toContainText("Evening walk");
  await button(b, "My habits").click();
  const myCheck = button(b, "Check in Evening walk");
  const ownerCheck = button(page, "Check in Evening walk");
  await expect(myCheck).toHaveAttribute("aria-pressed", "false");
  await expect(b.locator(".groupLine")).toHaveText("Together 0/2");
  await checkPhoto(b, ".invite");
  await checkPhoto(b, ".faceBadge");
  const bobBadge = page.locator(".faceBadge");
  const aliceBadge = b.locator(".faceBadge");
  await expect(bobBadge).toHaveAttribute("title", "Bob — Not yet");
  await expect(bobBadge.locator(".avatarInitial")).toHaveCSS("box-shadow", "none");
  await expect(aliceBadge).toHaveAttribute("title", "Alice — Not yet");
  const firstCheck = Date.now();
  await myCheck.click();
  await expect(myCheck).toBeEnabled();
  await expect(page.locator(".groupLine")).toHaveText("Together 1/2", { timeout: 2000 });
  console.log("Friend check-in to owner screen (ms)", Date.now() - firstCheck);
  await expect(bobBadge).toHaveAttribute("data-done", "true");
  await expect(bobBadge.locator("svg")).toBeVisible();
  await expect(aliceBadge).toHaveAttribute("data-done", "false");
  await aliceBadge.click();
  const sheet = b.getByRole("dialog", { name: "Team · Evening walk" });
  await expect(sheet.locator(".progressMember").filter({ hasText: "Alice" })).toContainText("Not yet");
  await checkPhoto(b, ".progressMember");
  await expect(sheet.locator(".progressMember").filter({ hasText: "You" })).toContainText("Done");
  await expect(ownerCheck).toHaveAttribute("aria-pressed", "false");
  await ownerCheck.click();
  await expect(ownerCheck).toBeEnabled();
  await expect(b.locator(".groupLine")).toHaveText("Together 2/2", { timeout: 3000 });
  await expect(sheet.locator(".progressMember").filter({ hasText: "Alice" })).toContainText("Done");
  await button(b, "Close").click();
  await expect(aliceBadge).toHaveAttribute("title", "Alice — Done");
  await expect(myCheck).toHaveAttribute("aria-pressed", "true");
  await b.reload();
  // Reopening a consumed invitation shows its expired state before returning home.
  await button(b, "Back").click();
  await expect(myCheck).toHaveAttribute("aria-pressed", "true");
  await expect(b.locator(".groupLine")).toHaveText("Together 2/2");
  await b.evaluate(() => document.fonts.ready);
  await b.screenshot({ path: "artifacts/visual/shared-home.png", animations: "disabled" });
  await b.locator(".cardMain").click();
  await expect(b.locator(".calendar .current")).toHaveAttribute("aria-pressed", "true");
  await checkPhoto(b, ".progressMember");
  await expect(button(b, "Edit habit")).toHaveCount(0);
  await expect(button(b, "Delete habit")).toHaveCount(0);
  await button(b, "Done today. Undo check-in").click();
  await expect(button(b, "Check in today")).toBeEnabled();
  await expect(b.locator(".progressHead").first()).toContainText("Together 1/2");
  const alice = b.locator(".progressMember").filter({ hasText: "Alice" });
  await expect(alice).toContainText("Done");
  await expect(b.locator(".progressMember").filter({ hasText: "You" })).toContainText("Not yet");
  await expect(page.locator(".groupLine")).toHaveText("Together 1/2", { timeout: 3000 });
  await expect(bobBadge).toHaveAttribute("data-done", "false");
  await expect(bobBadge.locator("svg")).toHaveCount(0);
  await b.setViewportSize({ width: 320, height: 640 });
  expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await b.setViewportSize({ width: 390, height: 844 });
  await b.screenshot({ path: "artifacts/visual/live-progress.png", animations: "disabled" });
  const undo = Date.now();
  await ownerCheck.click();
  await expect(ownerCheck).toBeEnabled();
  await expect(alice).toContainText("Not yet", { timeout: 2000 });
  console.log("Owner undo to friend status (ms)", Date.now() - undo);
  await expect(b.locator(".progressHead").first()).toContainText("Together 0/2", { timeout: 3000 });
  await button(b, "Back").click();
  await button(b, "Activity").click();
  const event = b.locator(".event").filter({ hasText: "Evening walk" });
  await expect(event).toContainText("shared a habit");
  await button(b, "Open habit: Evening walk").click();
  await expect(b.getByRole("heading", { name: "Evening walk" })).toBeVisible();
  await button(b, "Back").click();
  await expect(b.getByRole("heading", { name: "Activity" })).toBeVisible();
  await checkPhoto(b, ".event");
  await b.evaluate(() => window.dispatchEvent(new Event("dark")));
  await expect(b.locator("html")).toHaveAttribute("data-theme", "dark");
  await checkPhoto(b, ".event");
  await b.evaluate(() => document.fonts.ready);
  for (const width of [320, 390]) {
    await b.setViewportSize({ width, height: 680 });
    expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await b.screenshot({ path: "artifacts/visual/shared-event.png", animations: "disabled" });
  await page.getByText("Evening walk", { exact: true }).click();
  await button(page, "Edit habit").click();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await button(page, "Save").click();
  await expect(button(page, "Edit habit")).toBeVisible();
  await resume();
  await expect(event).toHaveCount(0);
  await button(b, "My habits").click();
  await expect(button(b, "Add your first habit")).toBeVisible();
  await expect(myCheck).toHaveCount(0);
  await button(b, "Friends").click();
  await expect(button(b, "Alice")).not.toContainText("Evening walk");
  await button(b, "Alice").click();
  await expect(b.getByText("No habits visible to friends")).toBeVisible();
});
test("expired Telegram launch", async ({ page }) => {
  await webview(page, "Alice", "", 700);
  await expect(page.getByText(/Session expired/)).toBeVisible();
  await expect(page.locator("nav")).toHaveCount(0);
});
test("custom sheets, theme, safe areas and Telegram back", async ({ page }) => {
  await webview(page, "Alice");
  await button(page, "Get started").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--tg-content-safe-area-inset-top", "25px"),
  );
  const top = await page.locator("header").evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBe(55);
  await button(page, "Profile").click();
  await button(page, "Time zone").click();
  await page.getByPlaceholder("Search").fill("Almaty");
  await page.screenshot({ path: "artifacts/visual/sheet-light.png" });
  await option(page, "Asia/Almaty").click();
  await button(page, "Save").click();
  await button(page, "New habit").click();
  await page.getByPlaceholder("Habit name").fill("Practice");
  await button(page, "Schedule").click();
  await option(page, "Weekly goal").click();
  await button(page, "Weekly goal").click();
  await option(page, "4 days / week").click();
  const reminder = page.getByRole("textbox", { name: "Reminder" });
  await reminder.click();
  await expect(reminder).toBeFocused();
  await expect(reminder).toHaveAttribute("inputmode", "numeric");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.type("0830");
  await expect(reminder).toHaveValue("08:30");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "artifacts/visual/reminder-keyboard.png", animations: "disabled" });
  await reminder.press("Enter");
  await expect(reminder).not.toBeFocused();
  await button(page, "Create habit").click();
  await expect(page.locator(".card .sub")).toHaveText("4 days / week");
  await page.locator(".cardMain").click();
  await button(page, "Edit habit").click();
  await expect(reminder).toHaveValue("08:30");
  await button(page, "Clear").click();
  await button(page, "Save").click();
  await button(page, "Edit habit").click();
  await expect(reminder).toHaveValue("");
  await button(page, "Close").click();
  await button(page, "Back").click();
  await page.screenshot({ path: "artifacts/visual/home-light.png" });
  await page.evaluate(() => window.dispatchEvent(new Event("dark")));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await button(page, "Profile").click();
  await expect(button(page, "Time zone")).toContainText("Asia/Almaty");
  await button(page, "Language").click();
  await page.screenshot({ path: "artifacts/visual/sheet-dark.png" });
  await page.evaluate(() => window.dispatchEvent(new Event("tgback")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Time zone")).toBeVisible();
  await page.route("**/api", (r) => r.fulfill({ status: 401, json: { error: 401 } }), { times: 1 });
  await button(page, "Save").click();
  await expect(page.getByText(/Session expired/)).toBeVisible();
});
