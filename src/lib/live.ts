// A POST keeps the bearer token out of URLs, history and access logs.
export function watchProgress(token: string, refresh: () => void, expired: () => void) {
  let stopped = false;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | undefined;
  let delay = 500;
  let connected = false;
  const fallback = setInterval(() => {
    if (!connected && !stopped && !document.hidden) refresh();
  }, 3000);

  async function open() {
    if (stopped || document.hidden || active) return;
    const controller = new AbortController();
    active = controller;
    let watchdog = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "watch" }),
      });
      if (response.status === 401 && active === controller) {
        stopped = true;
        expired();
        return;
      }
      if (
        !response.ok ||
        !response.body ||
        !response.headers.get("content-type")?.startsWith("text/event-stream")
      )
        return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done || active !== controller) break;
        clearTimeout(watchdog);
        watchdog = setTimeout(() => controller.abort(), 25000);
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        // Reconcile on every handshake to cover writes during a disconnect.
        if (frames.some((frame) => frame === "data: ready" || frame === "data: read")) {
          connected = true;
          delay = 500;
          refresh();
        }
      }
    } catch {
      // A failed stream leaves the normal state refresh available.
    } finally {
      clearTimeout(watchdog);
      if (active === controller) {
        connected = false;
        active = undefined;
        if (!stopped && !document.hidden) {
          reconnect = setTimeout(open, delay);
          delay = Math.min(15000, delay * 2);
        }
      }
    }
  }
  function disconnect() {
    connected = false;
    clearTimeout(reconnect);
    active?.abort();
    active = undefined;
  }
  function visibility() {
    if (document.hidden) disconnect();
    else void open();
  }
  document.addEventListener("visibilitychange", visibility);
  void open();
  return () => {
    stopped = true;
    clearInterval(fallback);
    disconnect();
    document.removeEventListener("visibilitychange", visibility);
  };
}
