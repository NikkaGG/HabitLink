import { Client } from "pg";
import { Fault, hash } from "./auth";
import { localListener, transaction } from "./db";

type Watcher = { uid: string; update: () => void; end: () => void };
// One LISTEN connection per active process, not one per Telegram WebView.
const watchers = new Set<Watcher>();
let opening: Promise<() => Promise<void>> | undefined;
function broadcast(uid: string) {
  for (const watcher of watchers) if (watcher.uid === uid) watcher.update();
}
async function listen() {
  if (!process.env.DATABASE_URL) return localListener(broadcast);
  const client = new Client({
    connectionString:
      process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL,
    connectionTimeoutMillis: 6000,
    keepAlive: true,
  });
  let closed = false;
  const dispose = async () => {
    if (closed) return;
    closed = true;
    await client.end();
  };
  const lost = () => {
    if (closed) return;
    for (const watcher of watchers) watcher.end();
    void dispose().catch(() => {});
  };
  client.on("error", lost);
  client.on("end", lost);
  client.on("notification", ({ channel, payload }) => {
    if (channel === "habitlink_progress" && payload) broadcast(payload);
  });
  try {
    await client.connect();
    await client.query("LISTEN habitlink_progress");
    return dispose;
  } catch (err) {
    await dispose();
    throw err;
  }
}

export async function progressStream(token: string, signal: AbortSignal) {
  const [session] = await transaction((q) =>
    q<{ uid: string; expires: Date }>("select uid,expires from session where token=$1 and expires>now()", [
      hash(token),
    ]),
  );
  if (!session) throw new Fault(401);
  const encoder = new TextEncoder();
  let cancel = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let ended = false;
      const send = (data: string) => {
        if (!ended) controller.enqueue(encoder.encode(`${data}\n\n`));
      };
      const finish = (cancelled = false) => {
        if (ended) return;
        ended = true;
        clearInterval(heartbeat);
        clearTimeout(limit);
        signal.removeEventListener("abort", end);
        watchers.delete(watcher);
        if (!watchers.size && opening) {
          void opening.then((stop) => stop()).catch(() => {});
          opening = undefined;
        }
        if (!cancelled) controller.close();
      };
      const end = () => finish();
      const watcher = { uid: session.uid, update: () => send("data: read"), end };
      const heartbeat = setInterval(() => send(": ping"), 12000);
      const limit = setTimeout(end, Math.min(52000, new Date(session.expires).getTime() - Date.now()));
      cancel = () => finish(true);
      signal.addEventListener("abort", end, { once: true });
      if (signal.aborted) return end();
      watchers.add(watcher);
      opening ??= listen();
      void opening.then(() => send("data: ready"), end);
    },
    cancel() {
      cancel();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-cache, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
