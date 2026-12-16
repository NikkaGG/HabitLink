// Only an explicitly selected Vercel production commit may register this webhook.
const {
  VERCEL_ENV,
  VERCEL_GIT_COMMIT_SHA,
  VERCEL_GIT_COMMIT_MESSAGE,
  CONNECT_WEBHOOK_COMMIT,
  APP_URL,
  BOT_USERNAME,
  BOT_TOKEN,
  WEBHOOK_SECRET,
} = process.env;
// Verify cross-connection delivery on an isolated channel before promoting this release.
if (VERCEL_ENV === "production" && VERCEL_GIT_COMMIT_MESSAGE?.includes("[verify-progress]")) {
  const { Client } = await import("pg");
  const { once } = await import("node:events");
  const channel = `progress_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const listener = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING,
    connectionTimeoutMillis: 8000,
  });
  const writer = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000 });
  try {
    await listener.connect();
    await writer.connect();
    await listener.query(`LISTEN ${channel}`);
    const [[notice]] = await Promise.all([
      once(listener, "notification", { signal: AbortSignal.timeout(6000) }),
      writer.query("select pg_notify($1, 'probe')", [channel]),
    ]);
    if (notice.channel !== channel || notice.payload !== "probe") throw new Error();
    console.log("HabitLink live progress verified across PostgreSQL connections");
  } catch {
    throw new Error("HabitLink progress delivery check failed");
  } finally {
    await Promise.allSettled([listener.end(), writer.end()]);
  }
}
// Apply the additive shared check-in migration before Vercel switches domains.
if (VERCEL_ENV === "production" && VERCEL_GIT_COMMIT_MESSAGE?.includes("[friend-log]")) {
  const { readFile } = await import("node:fs/promises");
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
  try {
    const sql = await readFile(new URL("../migrations/002.sql", import.meta.url), "utf8");
    await client.connect();
    await client.query(`BEGIN; SET LOCAL lock_timeout='5s'; ${sql} COMMIT;`);
    await client.query("select hid,uid,day from friend_log limit 0");
    console.log("HabitLink friend_log migration verified");
  } catch {
    throw new Error("HabitLink friend_log migration failed");
  } finally {
    await client.end();
  }
}
async function telegram(method, body = {}) {
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await response.json();
  if (!data.ok) throw new Error(method);
  return data.result;
}
async function verifyBot() {
  if (!BOT_TOKEN) throw new Error("configuration");
  const me = await telegram("getMe");
  if (me.username !== BOT_USERNAME || me.username !== "habitlink_robot") throw new Error("bot mismatch");
  console.log("HabitLink getMe verified, has_main_web_app =", Boolean(me.has_main_web_app));
  return me;
}
async function connect() {
  if (
    APP_URL !== "https://habitlink-chi.vercel.app" ||
    !BOT_TOKEN ||
    !WEBHOOK_SECRET ||
    !/^[-_A-Za-z0-9]{1,256}$/.test(WEBHOOK_SECRET)
  )
    throw new Error("configuration");
  await verifyBot();
  const url = new URL("/api/bot", APP_URL).href;
  const current = await telegram("getWebhookInfo");
  if (current.url && current.url !== url) throw new Error("another webhook");
  if (!current.url) {
    await telegram("setWebhook", { url, secret_token: WEBHOOK_SECRET, allowed_updates: ["message"] });
  }
  const checked = await telegram("getWebhookInfo");
  if (checked.url !== url) throw new Error("verification");
  console.log("HabitLink webhook verified", current.url ? "existing" : "registered");
}
// Read-only release check. Never register or modify a webhook in this mode.
if (VERCEL_ENV === "production" && VERCEL_GIT_COMMIT_MESSAGE?.includes("[verify-main-app]")) {
  try {
    const me = await verifyBot();
    if (me.has_main_web_app !== true) throw new Error("Main Mini App disabled");
  } catch {
    console.error("HabitLink could not verify the Main Mini App with Telegram");
    process.exitCode = 1;
  }
} else if (
  VERCEL_ENV === "production" &&
  CONNECT_WEBHOOK_COMMIT &&
  CONNECT_WEBHOOK_COMMIT === VERCEL_GIT_COMMIT_SHA
) {
  try {
    await connect();
  } catch (error) {
    const reason = [
      "another webhook",
      "configuration",
      "bot mismatch",
      "getMe",
      "getWebhookInfo",
      "setWebhook",
      "verification",
    ].includes(error.message)
      ? error.message
      : "network";
    console.error("HabitLink webhook failed", reason);
    process.exitCode = 1;
  }
}
