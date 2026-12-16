import { expect, test } from "@playwright/test";

const key = () => crypto.randomUUID().slice(0, 8);
const gate = () => {
  let open = () => {};
  const closed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { closed, open };
};

test("loading is centered in Telegram's visible safe rectangle as the viewport expands", async ({ page }) => {
  const login = gate();
  await page.addInitScript(() => {
    const app = {
      initData: "local-test",
      colorScheme: "dark",
      ready: () => {},
      expand: () => {},
      isVersionAtLeast: () => false,
      viewportStableHeight: 844,
      viewportHeight: 524,
      onEvent: (name: string, callback: () => void) => window.addEventListener(name, callback),
      offEvent: (name: string, callback: () => void) => window.removeEventListener(name, callback),
    };
    Object.assign(window, { Telegram: { WebApp: app } });
    window.addEventListener("test-expand", () => {
      app.viewportHeight = 620;
      window.dispatchEvent(new Event("viewportChanged"));
    });
  });
  await page.route("**/api", async (route) => {
    await login.closed;
    await route.fulfill({ status: 503, json: { error: 503 } });
  });
  try {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto("/");
    const spinner = page.getByRole("status", { name: "Loading" });
    await expect(spinner).toBeVisible();
    const launch = page.locator("main");
    await expect(launch).toHaveCSS("min-height", "524px");
    let bounds = await spinner.boundingBox();
    expect(bounds).not.toBeNull();
    if (!bounds) throw Error("Missing launch spinner");
    expect(bounds.x + bounds.width / 2).toBeCloseTo(160);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(262);

    await page.evaluate(() => {
      const root = document.documentElement;
      root.style.setProperty("--tg-content-safe-area-inset-top", "46px");
      root.style.setProperty("--tg-safe-area-inset-bottom", "18px");
      root.style.setProperty("--tg-safe-area-inset-left", "26px");
      root.style.setProperty("--tg-safe-area-inset-right", "6px");
      window.dispatchEvent(new Event("test-expand"));
    });
    await page.setViewportSize({ width: 390, height: 710 });
    await expect(launch).toHaveCSS("min-height", "620px");
    bounds = await spinner.boundingBox();
    if (!bounds) throw Error("Missing launch spinner after expansion");
    expect(bounds.x + bounds.width / 2).toBeCloseTo(205);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(324);
    await expect(spinner).toHaveCSS("animation-name", "none");
  } finally {
    login.open();
  }
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("check-in paints and keeps focus before the network resolves, then rolls back failures", async ({ page }) => {
  await page.goto(`/?as=${key()}`);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Get started").click();
  await button("Add your first habit").click();
  const name = page.getByRole("textbox", { name: "Habit name" });
  await name.fill("Walk");
  await expect(name).toHaveCSS("user-select", "auto");
  await button("Create habit").click();

  let calls = 0;
  const first = gate();
  const second = gate();
  await page.route("**/api", async (route) => {
    if (route.request().postDataJSON().action !== "mark") return route.continue();
    calls++;
    const failing = calls === 1;
    await (failing ? first : second).closed;
    if (failing) return route.abort();
    return route.continue();
  });
  const tick = button("Check in Walk");
  const nav = button("My habits");
  await expect(nav).toHaveCSS("-webkit-tap-highlight-color", "rgba(0, 0, 0, 0)");
  try {
    await tick.focus();
    await page.keyboard.press("Enter");
    await expect(tick).toHaveAttribute("aria-pressed", "true");
    await expect(tick).toHaveAttribute("data-mark-pending", "true");
    await expect(tick).toHaveCSS("opacity", "1");
    await expect(tick).toBeFocused();
    await expect(tick).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expect.poll(() => calls).toBe(1);
    first.open();
    await expect(tick).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("Couldn’t connect. Check your connection.")).toBeVisible();

    await tick.click();
    await expect.poll(() => calls).toBe(2);
    await expect(tick).toHaveAttribute("aria-pressed", "true");
    await expect(tick).toHaveCSS("opacity", "1");
    second.open();
    await expect(tick).toBeEnabled();
    await expect(tick).toHaveAttribute("aria-pressed", "true");
  } finally {
    first.open();
    second.open();
  }
});
