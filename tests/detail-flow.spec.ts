import { expect, test, type Page } from "@playwright/test";
import type { Activity, Habit, State } from "../src/lib/model";

const today = "2026-12-16";
const friend = { id: "friend", name: "Алина", photo: null };
const makeHabit = (id: string, name: string): Habit => ({
  id,
  name,
  icon: 0,
  color: 1,
  reminder: null,
  shared: false,
  created: "2026-12-01",
  archived: false,
  logs: [],
  versions: [{ since: "2026-12-01", goal: 0, days: [0, 2, 4] }],
  peers: [],
  finish: null,
  joined: null,
  guest: false,
});
const fixture = (): State => ({
  me: {
    id: "self",
    name: "Test user",
    photo: null,
    zone: "UTC",
    lang: "ru",
    onboard: true,
    notify: false,
    quietstart: "22:00",
    quietend: "08:00",
  },
  today,
  habits: [
    {
      ...makeHabit("walk", "Совместная прогулка"),
      sharedBy: friend,
      shared: true,
      group: { done: 1, total: 2 },
      participants: [{ id: friend.id, done: true }],
    },
    { ...makeHabit("read", "Чтение"), archived: true, logs: ["2026-12-14"] },
  ],
  friends: [friend],
  blocked: [],
  badges: [],
  demo: true,
  profile: [],
});
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const nativeBack = (p: Page) => p.evaluate(() => window.dispatchEvent(new Event("test-back")));
const refresh = (p: Page) => p.evaluate(() => window.dispatchEvent(new Event("activated")));
async function fakeTelegram(page: Page) {
  await page.addInitScript(() => {
    const noop = () => {};
    Object.assign(window, {
      Telegram: {
        WebApp: {
          initData: "local-test",
          colorScheme: "light",
          ready: noop,
          expand: noop,
          setHeaderColor: noop,
          isVersionAtLeast: () => true,
          viewportStableHeight: 844,
          onEvent: (s: string, f: () => void) => window.addEventListener(s, f),
          offEvent: (s: string, f: () => void) => window.removeEventListener(s, f),
          BackButton: {
            show: noop,
            hide: noop,
            onClick: (f: () => void) => window.addEventListener("test-back", f),
            offClick: (f: () => void) => window.removeEventListener("test-back", f),
          },
          openTelegramLink: () => {
            document.documentElement.dataset.nativeShare = "called";
          },
        },
      },
    });
  });
}
function gate() {
  let release = () => {};
  const closed = new Promise<void>((resolve) => { release = resolve; });
  return { closed, release };
}

test("archived habit, author profile and friend invitation restore their own origins", async ({ page }) => {
  const state = fixture();
  await fakeTelegram(page);
  await page.route("**/api**", async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 204 });
    const { action } = route.request().postDataJSON();
    return route.fulfill({ json: action === "login" ? { token: "local-test", state } : state });
  });
  await page.goto("/");
  await button(page, "Профиль").click();
  await expect(button(page, "Выйти")).toHaveCount(0);
  const archive = button(page, "Чтение");
  await archive.focus();
  await archive.press("Enter");
  await expect(page.getByRole("heading", { name: "Чтение" })).toBeVisible();
  await expect(page.locator(".calendar .current")).toBeDisabled();
  await expect(page.locator(".calendarGrid button[data-day=done]")).toHaveCount(1);
  await nativeBack(page);
  await expect(archive).toBeFocused();

  await button(page, "Мои привычки").click();
  await page.getByText("Совместная прогулка", { exact: true }).click();
  await expect(page.locator(".calendar [data-day=missed]").first()).toBeVisible();
  await expect(page.locator(".calendar [data-day=off]").first()).toBeVisible();
  await expect(page.locator(".progressHead")).toContainText("1/2");
  for (const theme of ["dark", "light"]) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
  await button(page, "Алина").click();
  await expect(page.getByRole("heading", { name: "Алина" })).toBeVisible();
  await button(page, "Назад").click();
  await expect(page.getByRole("heading", { name: "Совместная прогулка" })).toBeVisible();
  await button(page, "Назад").click();
  await button(page, "Друзья").click();
  await expect(page.getByText("Уже есть ссылка или код?")).toHaveCount(0);
  await button(page, "Добавить друга").click();
  await page.getByText("Уже есть ссылка или код?", { exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Вставьте ссылку или код" })).toBeVisible();
  await button(page, "Закрыть").click();
  await expect(page.getByRole("heading", { name: "Друзья" })).toBeVisible();
});

for (const method of ["close", "native Back"]) {
  test(`closing invite with ${method} suppresses late external sharing`, async ({ page }) => {
    const state = fixture(), delayed = gate();
    let requests = 0;
    await fakeTelegram(page);
    await page.route("**/api**", async (route) => {
      if (route.request().method() !== "POST") return route.fulfill({ status: 204 });
      const { action } = route.request().postDataJSON();
      if (action === "login") return route.fulfill({ json: { token: "local-test", state } });
      if (action === "invite") {
        requests++;
        await delayed.closed;
        return route.fulfill({
          json: { ...state, link: "https://t.me/habitlink_robot?startapp=abcd1234abcd1234abcd1234abcd1234" },
        });
      }
      return route.fulfill({ json: state });
    });
    await page.goto("/");
    await button(page, "Друзья").click();
    const add = button(page, "Добавить друга");
    await add.click();
    try {
      await button(page, "Пригласить друга").click();
      await expect.poll(() => requests).toBe(1);
      if (method === "close") await button(page, "Закрыть").click();
      else await nativeBack(page);
      await expect(page.getByRole("heading", { name: "Друзья" })).toBeVisible();
    } finally {
      delayed.release();
    }
    await expect(add).toBeEnabled();
    expect(await page.locator("html").getAttribute("data-native-share")).toBeNull();
    await expect(page.getByRole("textbox", { name: "Скопировать ссылку" })).toHaveCount(0);
  });
}

test("feed retains rows offline, retries the failed cursor and updates relative dates", async ({ page }) => {
  const state = { ...fixture(), demo: false };
  let failFirst = false, failMore = false;
  const history: (string | null)[] = [];
  const feed = (n: number): Activity => ({
    ...friend,
    seq: String(n),
    icon: 0,
    kind: "shared",
    habit: "Тест привычки",
    color: 1,
    at: "2026-12-16T08:00:00Z",
  });
  await page.clock.setFixedTime(new Date("2026-12-16T23:59:00Z"));
  await fakeTelegram(page);
  await page.route("**/api**", async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 204 });
    const { action, before } = route.request().postDataJSON();
    if (action === "login") return route.fulfill({ json: { token: "local-test", state } });
    if (action === "feed") {
      history.push(before ?? null);
      if (before ? failMore : failFirst) return route.fulfill({ status: 503, json: { error: 503 } });
      return route.fulfill({ json: { feed: before ? [feed(0)] : Array.from({ length: 20 }, (_, i) => feed(20 - i)) } });
    }
    return route.fulfill({ json: state });
  });
  await page.goto("/");
  await button(page, "События").click();
  const rows = page.locator(".event");
  const retry = button(page, "Повторить");
  await expect(rows).toHaveCount(20);
  failFirst = true;
  await refresh(page);
  await expect(retry).toBeVisible();
  await expect(rows).toHaveCount(20);
  await expect(page.getByText("Пока нет событий")).toHaveCount(0);
  failFirst = false;
  await retry.click();
  await expect(retry).toHaveCount(0);
  expect(history.at(-1)).toBeNull();
  failMore = true;
  await button(page, "Загрузить ещё").click();
  await expect(retry).toBeVisible();
  await expect(rows).toHaveCount(20);
  expect(history.at(-1)).toBe("1");
  failMore = false;
  await retry.click();
  await expect(rows).toHaveCount(21);
  await expect(retry).toHaveCount(0);
  expect(history.at(-1)).toBe("1");

  await page.clock.setFixedTime(new Date("2026-12-17T00:01:00Z"));
  await refresh(page);
  await expect(page.locator(".date").first()).toHaveText("Вчера");
});
