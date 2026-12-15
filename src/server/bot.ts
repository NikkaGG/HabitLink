import { timingSafeEqual } from "node:crypto";
import { hash } from "./auth";
export type Result = { ok: boolean; error_code?: number; parameters?: { retry_after?: number } };
export async function sendMessage(
  chat_id: string,
  text: string,
  label: string,
  url: string,
  web = false,
): Promise<Result> {
  if (!process.env.BOT_TOKEN) throw Error("BOT_TOKEN missing");
  const button = web ? { text: label, web_app: { url } } : { text: label, url };
  const response = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(7000),
    body: JSON.stringify({ chat_id, text, reply_markup: { inline_keyboard: [[button]] } }),
  });
  return response.json();
}
export function authorized(secret: string) {
  return (
    !!process.env.WEBHOOK_SECRET &&
    timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(hash(process.env.WEBHOOK_SECRET)))
  );
}
