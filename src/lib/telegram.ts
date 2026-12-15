type App = {
  initData: string;
  ready(): void;
  expand(): void;
  viewportStableHeight: number;
  isVersionAtLeast: (s: string) => boolean;
  onEvent: (s: string, fn: () => void) => void;
  offEvent: (s: string, fn: () => void) => void;
  setHeaderColor: (s: string) => void;
  BackButton: { show(): void; hide(): void; onClick(fn: () => void): void; offClick(fn: () => void): void };
  HapticFeedback: { notificationOccurred: (type: string) => void };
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
  if (app.isVersionAtLeast("6.9")) app.setHeaderColor("#141414");
  const resize = () =>
    document.documentElement.style.setProperty("--height", `${app.viewportStableHeight}px`);
  resize();
  app.onEvent("viewportChanged", resize);
  return () => app.offEvent("viewportChanged", resize);
}
