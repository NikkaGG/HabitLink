import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const key = () => crypto.randomUUID().slice(0, 8);
test("onboarding, persistence, invitation, activity and rollback", async ({ page, context }) => {
  const id = key();
  await page.goto(`/?as=${id}`);
  await button(page, "Get started").click();
  await button(page, "Add your first habit").click();
  await page.getByPlaceholder("Habit name").fill("Swim");
  await page.getByLabel("Visible to friends").check();
  await page.route("**/api", (r) => r.abort(), { times: 1 });
  await button(page, "Create habit").click();
  await expect(page.getByText(/Couldn’t connect/)).toBeVisible();
  await expect(page.getByPlaceholder("Habit name")).toHaveValue("Swim");
  await button(page, "Create habit").click();
  const check = button(page, "Check in Swim");
  await check.click();
  await expect(check).toBeEnabled();
  await page.reload();
  await expect(check).toHaveAttribute("aria-pressed", "true");
  await page.getByText("Swim", { exact: true }).click();
  await button(page, "Edit habit").click();
  await page.getByPlaceholder("Habit name").fill("Swim 1 km");
  await button(page, "Save").click();
  await expect(page.getByText("Swim 1 km", { exact: true })).toBeVisible();
  await button(page, "Invite a friend").click();
  await button(page, "Invite a friend").click();
  const link = await page.getByLabel("Copy link").inputValue();
  const other = await context.newPage();
  await other.goto(`${link}&as=${key()}`);
  await button(other, "Get started").click();
  await button(other, "Accept").click();
  await expect(other.getByText("Swim 1 km", { exact: true })).toBeVisible();
  await button(other, "Activity").click();
  const event = other.locator(".event").filter({ hasText: "Swim 1 km" });
  await expect(event).toHaveCount(1);
  await expect(event.getByRole("button", { name: /^Open profile:/ })).toBeVisible();
  // A guest's team copy is not the original linked by the event.
  await expect(event.locator(".eventHabit")).toHaveCount(0);
  await button(page, "Close").click();
  await button(page, "Back").click();
  let rejectMark = true;
  await page.route("**/api", (r) => {
    if (rejectMark && r.request().postDataJSON().action === "mark") {
      rejectMark = false;
      return r.abort();
    }
    return r.continue();
  });
  const edited = button(page, "Check in Swim 1 km");
  await edited.click();
  await expect(page.getByText(/Couldn’t connect/)).toBeVisible();
  await expect(edited).toHaveAttribute("aria-pressed", "true");
  await edited.click();
  await expect(edited).toBeEnabled();
  await other.reload();
  await button(other, "Activity").click();
  await expect(other.getByText("is now your friend")).toBeVisible();
  await expect(other.locator(".event").filter({ hasText: "Swim 1 km" })).toHaveCount(0);
});
test("Russian settings, narrow screens and archived habit", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 660 });
  await page.goto(`/?as=${key()}`);
  await button(page, "Get started").click();
  await button(page, "Profile").click();
  await button(page, "Language").click();
  await page.getByRole("option", { name: "Русский" }).click();
  await button(page, "Save").click();
  await button(page, "Новая привычка").click();
  await page.getByPlaceholder("Название привычки").fill("Длиннаяпривычка".repeat(4));
  const reminder = page.getByRole("textbox", { name: "Напоминание" });
  await expect(reminder).toHaveAttribute("placeholder", "ЧЧ:ММ");
  await reminder.fill("1260");
  await expect(reminder).toHaveAccessibleDescription("Введите 00:00–23:59");
  await expect(button(page, "Создать привычку")).toBeDisabled();
  await reminder.press("Backspace");
  await reminder.press("Backspace");
  await expect(reminder).toHaveValue("12");
  await reminder.press("Enter");
  await expect(reminder).toHaveAttribute("aria-invalid", "true");
  await expect(button(page, "Создать привычку")).toBeDisabled();
  await reminder.focus();
  await page.keyboard.type("05");
  await expect(reminder).toHaveValue("12:05");
  await expect(button(page, "Создать привычку")).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "artifacts/visual/reminder-ru.png", animations: "disabled" });
  await button(page, "Сбросить").click();
  await expect(reminder).toHaveValue("");
  await button(page, "Создать привычку").click();
  await page.locator(".cardMain").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByText("Управление привычкой", { exact: true }).click();
  await button(page, "В архив").click();
  await button(page, "Профиль").click();
  await page.getByText(/Длиннаяпривычка/).click();
  await button(page, "Восстановить").click();
  await expect(page.locator(".cardMain")).toBeVisible();
});
test("server authorization on direct requests", async ({ request, baseURL }) => {
  const url = "/api";
  const headers = { Origin: baseURL || "" };
  const data = { action: "login", zone: "UTC", key: key() };
  expect((await request.post(url, { data, headers: { Origin: "https://invalid.example" } })).status()).toBe(
    403,
  );
  const login = await (await request.post(url, { data, headers })).json();
  const other = await (await request.post(url, { data: { ...data, key: key() }, headers })).json();
  const id = crypto.randomUUID();
  const post = (token: string, data: Record<string, unknown>) =>
    request.post(url, { data, headers: { ...headers, Authorization: `Bearer ${token}` } });
  const create = {
    action: "create",
    name: "Private",
    color: 0,
    icon: 0,
    id,
    days: [1],
    goal: 0,
    shared: false,
    reminder: null,
  };
  expect((await post(login.token, create)).ok()).toBeTruthy();
  expect((await post(other.token, { action: "delete", id })).status()).toBe(404);
  expect((await post(other.token, { action: "profile", id: login.state.me.id })).status()).toBe(404);
  expect((await post("invalid", { action: "read" })).status()).toBe(401);
  expect((await request.post("/api/bot", { data })).status()).toBe(403);
});
test("calendar, custom date picker, team, quiet hours and confirmation dialogs", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto(`/?as=${key()}`);
  const click = (name: string) => button(page, name).click();
  await click("Get started");
  await click("New habit");
  await page.getByPlaceholder("Habit name").fill("Morning walk");
  await expect(page.locator(".editor .week")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Icon 1", exact: true })).toBeHidden();
  await page.getByText("Appearance", { exact: true }).click();
  await button(page, "Icon 2").click();
  await expect(button(page, "Icon 2")).toHaveAttribute("aria-pressed", "true");
  await page.getByText("Appearance", { exact: true }).click();
  await page.getByLabel("Visible to friends").check();
  await click("Schedule");
  await page.getByRole("option", { name: "Selected days" }).click();
  await expect(page.locator(".editor .week button")).toHaveCount(7);
  await click("Schedule");
  await page.getByRole("option", { name: "every day" }).click();
  await expect(page.locator(".editor .week")).toHaveCount(0);
  await click("Create habit");
  await page.locator(".cardMain").click();
  const today = page.locator(".calendar .current");
  await expect(today).toHaveAttribute("aria-current", "date");
  await click("Check in today");
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(today).toHaveAttribute("data-day", "done");
  await expect(button(page, "Done today. Undo check-in")).toBeVisible();
  await today.click();
  await expect(today).toHaveAttribute("aria-pressed", "false");
  await expect(button(page, "Check in today")).toBeEnabled();
  await click("Start a challenge");
  await click("End date");
  const date = page.getByRole("option").nth(10);
  const value = await date.innerText();
  await date.click();
  await expect(button(page, "End date")).toContainText(value);
  await click("Invite a friend");
  await expect(page.getByLabel("Copy link")).toBeVisible();
  await click("Close");
  await click("End for everyone");
  await click("Cancel");
  await click("End for everyone");
  await page.getByRole("dialog").getByRole("button", { name: "End for everyone" }).click();
  await expect(button(page, "Start a challenge")).toBeVisible();
  await page.getByText("Manage habit", { exact: true }).click();
  await click("Delete habit");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await click("Delete habit");
  await page.getByRole("dialog").getByRole("button", { name: "Delete habit" }).click();
  await expect(button(page, "Add your first habit")).toBeVisible();
  await click("Profile");
  await page.getByLabel("Telegram reminders").check();
  const start = page.getByRole("textbox", { name: "From" });
  const end = page.getByRole("textbox", { name: "Until" });
  await expect(start).toHaveAttribute("inputmode", "numeric");
  await expect(end).toHaveAttribute("inputmode", "numeric");
  await start.click();
  await page.keyboard.type("2359");
  await expect(start).toHaveValue("23:59");
  await end.fill("");
  await expect(button(page, "Save")).toBeDisabled();
  await end.fill("00:00");
  await expect(end).toHaveValue("00:00");
  await end.press("Enter");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "artifacts/visual/quiet-keyboard.png", animations: "disabled" });
  await click("Save");
  await click("Profile");
  await expect(start).toHaveValue("23:59");
  await expect(end).toHaveValue("00:00");
  await start.fill("24:00");
  await expect(button(page, "Save")).toBeDisabled();
  await page.getByLabel("Telegram reminders").uncheck();
  await expect(button(page, "Save")).toBeEnabled();
  await click("Delete account and all data");
  await page.getByRole("dialog").getByRole("button", { name: "Delete account and all data" }).click();
  await expect(page.getByText("You’re signed out.")).toBeVisible();
});
