import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Fault, hash } from "../../server/auth";
import { transaction } from "../../server/db";
import { act, login, socialPage } from "../../server/service";
import { progressStream } from "../../server/live";
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const origin = req.headers.get("origin");
    if (
      !origin ||
      origin !==
        (process.env.APP_URL ||
          (process.env.NODE_ENV !== "production" ? `http://${req.headers.get("host")}` : "")) ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      throw new Fault(403);
    if (Number(req.headers.get("content-length")) > 16384) throw new Fault(413);
    const raw = await req.text();
    if (raw.length > 16384) throw new Fault(413);
    const body = JSON.parse(raw);
    if (!body || typeof body.action !== "string") throw new Fault();
    const token = req.headers.get("authorization")?.slice(7) || "";
    const auth = body.action === "login";
    const key = hash(
      auth
        ? `login${req.headers.get("x-real-ip") || "local"}`
        : token + (body.action === "invite" ? "invite" : "api"),
    );
    const [limit] = await transaction((q) =>
      q(
        `insert into throttle values($1,1,now()+interval '1 minute') on conflict(key) do update set hits=case when throttle.until_at<=now() then 1 else throttle.hits+1 end,until_at=case when throttle.until_at<=now() then now()+interval '1 minute' else throttle.until_at end returning hits`,
        [key],
      ),
    );
    if (Number(limit.hits) > (auth ? 50 : body.action === "invite" ? 12 : 180)) throw new Fault(429);
    if (body.action === "watch") return await progressStream(token, req.signal);
    return NextResponse.json(
      auth
        ? await login(body)
        : body.compact === true
          ? await socialPage(token, body)
          : await act(token, body),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (e) {
    const status =
      e instanceof Fault ? e.status : e instanceof ZodError || e instanceof SyntaxError ? 400 : 500;
    if (status === 500)
      console.error(
        "Request failed",
        (e as { code?: string }).code || "internal",
        process.env.NODE_ENV === "development" ? (e as Error).message : "",
      );
    return NextResponse.json({ error: status }, { status });
  }
}
