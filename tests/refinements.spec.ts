import { test, expect } from "@playwright/test";
import type { State, Habit, Activity } from "../src/lib/model";

test("habit detail and social links work at narrow Telegram widths in both themes", async ({ page }, testInfo) => {
  const today = "2026-12-16";
  const me = {
    id: "self",
    name: "Test user",
    photo: null,
    zone: "UTC",
    lang: "ru" as const,
    onboard: true,
    notify: false,
    quietstart: "22:00",
    quietend: "08:00",
  };
  const friend = { id: "friend", name: "Алина", photo: null, latestHabit: "Тренировка" };
  const habit: Habit = {
    id: "habit",
    name: "Тренировка",
    icon: 0,
    color: 1,
    reminder: null,
    shared: true,
    sharedBy: friend,
    created: "2026-12-01",
    archived: false,
    logs: ["2026-12-14", "2026-12-15"],
    versions: [{ since: "2026-12-01", goal: 3, days: [0, 1, 2, 3, 4, 5, 6] }],
    peers: [],
    finish: null,
    joined: null,
    guest: true,
    group: { done: 1, total: 2 },
    participants: [{ id: friend.id, done: true }],
  };
  const common = { id: friend.id, name: friend.name, photo: null, icon: 0, color: 1, kind: "shared" };
  const feed: Activity[] = [
    { ...common, seq: "3", habit: "Тренировка", habitId: habit.id, at: "2026-12-16T11:00:00.000Z" },
    { ...common, seq: "2", habit: "Тренировка", habitId: "hidden", at: "2026-12-15T11:00:00.000Z" },
    { ...common, seq: "1", habit: "Чтение", at: "2026-12-14T11:00:00.000Z" },
  ];
  const state: State = { me, today, habits: [habit], friends: [friend], blocked: [], badges: [], demo: true, feed };
  await page.route("**/api**", async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 204 });
    const data = route.request().postDataJSON();
    if (data.action === "login") return route.fulfill({ json: { token: "local-fixture", state } });
    if (data.action === "mark" || data.action === "markFriend") {
      habit.logs = habit.logs.filter((day) => day !== data.day);
      if (data.value) habit.logs.push(data.day);
      habit.group = { done: habit.logs.includes(today) ? 2 : 1, total: 2 };
    }
    return route.fulfill({ json: state });
  });
  await page.goto("/");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("События").click();
  await expect(page.locator(".date")).toHaveText(["Сегодня", "Вчера", "14 дек."]);
  await expect(page.getByRole("button", { name: "Открыть профиль: Алина" })).toHaveCount(3);
  const habitLink = button("Открыть привычку: Тренировка");
  await expect(habitLink).toHaveCount(1);
  await habitLink.click();
  await expect(page.getByRole("heading", { name: habit.name })).toBeVisible();
  await expect(page.locator(".habitWeekly")).toContainText("2/3");
  await expect(page.locator(".calendarGrid [data-day=missed]")).toHaveCount(0);
  await expect(page.locator(".calendar .current")).toHaveAttribute("aria-current", "date");
  await expect(page.locator(".progressHead")).toContainText("1/2");
  await button("Отметить сегодня").click();
  await expect(page.locator(".habitWeekly")).toContainText("3/3");
  await expect(page.locator(".progressHead")).toContainText("2/2");
  await expect(page.locator(".calendar .current")).toHaveAttribute("data-day", "done");
  await page.evaluate(() => document.fonts.ready);
  for (const theme of ["dark", "light"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const day = await page.locator(".calendar .current").boundingBox();
      expect(day?.height).toBeGreaterThanOrEqual(44);
      if (width === 390) {
        await page.screenshot({ path: testInfo.outputPath(`habit-detail-${theme}.png`), fullPage: true });
      }
    }
  }
  await button("Назад").click();
  await expect(page.getByRole("heading", { name: "События" })).toBeVisible();
  await button("Друзья").click();
  const add = button("Добавить друга");
  await expect(add).toBeVisible();
  const invite = await add.boundingBox();
  const row = await page.locator(".friendRow").boundingBox();
  expect(invite?.y).toBeLessThan(row?.y ?? 0);
});
