import { botButtonUrl } from "../../../server/entry";
import { authorized, sendMessage } from "../../../server/bot";
import { transaction } from "../../../server/db";
export async function POST(req: Request) {
  if (!authorized(req.headers.get("x-telegram-bot-api-secret-token") || ""))
    return new Response(null, { status: 403 });
  if (Number(req.headers.get("content-length")) > 65536) return new Response(null, { status: 413 });
  try {
    const { message: m, update_id: id } = await req.json();
    if (m?.chat?.type === "private" && /^\/start(?:@\w+)?(?: |$)/.test(m.text) && Number.isSafeInteger(id)) {
      if (
        !m.from ||
        m.chat.id !== m.from.id ||
        !Number.isSafeInteger(m.date) ||
        Date.now() / 1000 - m.date > 600
      )
        return new Response(null);
      const ru = m.from.language_code === "ru";
      const name = process.env.NEXT_PUBLIC_NAME || "HabitLink";
      await transaction(async (q) => {
        const row = await q(
          "insert into throttle values($1,1,now()+interval '1 day') on conflict do nothing returning hits",
          [`bot${id}`],
        );
        if (!row.length) return;
        const result = await sendMessage(
          String(m.chat.id),
          name + (ru ? " · Развивайте привычки вместе" : " · Build habits together"),
          ru ? "Открыть" : "Open",
          botButtonUrl(m.text, String(m.chat.id), process.env.APP_URL || "", process.env.BOT_TOKEN || ""),
          true,
        );
        if (!result.ok && result.error_code !== 403) throw Error("Retry");
      });
    }
    return new Response(null);
  } catch {
    return new Response(null, { status: 503 });
  }
}
