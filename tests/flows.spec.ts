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
  await button(page, "Save").click();
  await expect(page.getByText(/Couldn’t connect/)).toBeVisible();
  await expect(page.getByPlaceholder("Habit name")).toHaveValue("Swim");
  await button(page, "Save").click();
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
  await expect(other.locator(".event").filter({ hasText: "Swim 1 km" })).toHaveCount(1);
  await button(page, "Close").click();
  await button(page, "Back").click();
  await page.route("**/api", (r) => r.abort(), { times: 1 });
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
  await page.getByLabel("Language").selectOption("ru");
  await button(page, "Save").click();
  await button(page, "Новая привычка").click();
  await page.getByPlaceholder("Название привычки").fill("Длиннаяпривычка".repeat(4));
  await button(page, "Сохранить").click();
  await page.locator(".cardMain").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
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
