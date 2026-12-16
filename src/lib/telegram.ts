type App = {
  initData: string;
  initDataUnsafe?: { start_param?: string; user?: { language_code?: string } };
  colorScheme?: "light" | "dark";
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  ready(): void;
  expand(): void;
  close(): void;
  viewportHeight?: number;
  viewportStableHeight: number;
  isVersionAtLeast: (s: string) => boolean;
  onEvent: (s: string, fn: () => void) => void;
  offEvent: (s: string, fn: () => void) => void;
  setHeaderColor: (s: string) => void;
  BackButton: { show(): void; hide(): void; onClick(fn: () => void): void; offClick(fn: () => void): void };
  HapticFeedback?: { impactOccurred?: (type: "light") => void };
  openTelegramLink(url: string): void;
  requestWriteAccess(fn: (allowed: boolean) => void): void;
};
export function telegram() {
  return (window as Window & { Telegram?: { WebApp: App } }).Telegram?.WebApp;
}
export function setup() {
  const app = telegram();
  if (!app?.initData) return;
  app.ready();
  app.expand();
  const root = document.documentElement;
  const theme = () => {
    root.dataset.theme = app.colorScheme === "light" ? "light" : "dark";
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
    if (app.isVersionAtLeast("6.9")) app.setHeaderColor(bg);
    if (app.isVersionAtLeast("6.1")) app.setBackgroundColor?.(bg);
    if (app.isVersionAtLeast("7.10")) app.setBottomBarColor?.(bg);
  };
  const resize = () => {
    if (app.viewportStableHeight > 0) root.style.setProperty("--height", `${app.viewportStableHeight}px`);
    // Use the changing visible height for launch only; scrolling screens use the stable height.
    if (app.viewportHeight && app.viewportHeight > 0)
      root.style.setProperty("--launch-height", `${app.viewportHeight}px`);
    else root.style.removeProperty("--launch-height");
  };
  theme();
  resize();
  app.onEvent("themeChanged", theme);
  app.onEvent("viewportChanged", resize);
  return () => {
    app.offEvent("viewportChanged", resize);
    app.offEvent("themeChanged", theme);
  };
}
