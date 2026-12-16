import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
export class Fault extends Error {
  constructor(
    public status = 400,
    message = "invalid",
  ) {
    super(message);
  }
}
export const random = () => randomBytes(24).toString("base64url");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function verify(raw: string, bot: string, now = Date.now() / 1000) {
  const data = new URLSearchParams(raw);
  const sig = data.get("hash") || "";
  if (
    !bot ||
    !/^[a-f0-9]{64}$/i.test(sig) ||
    !/^\d{1,12}$/.test(data.get("auth_date") || "") ||
    new Set(data.keys()).size !== data.size
  )
    throw new Fault(401);
  data.delete("hash");
  data.sort();
  const input = Array.from(data, ([k, v]) => `${k}=${v}`).join("\n");
  const key = createHmac("sha256", "WebAppData").update(bot).digest();
  const mac = createHmac("sha256", key).update(input).digest();
  const provided = Buffer.from(sig, "hex"),
    age = now - Number(data.get("auth_date"));
  if (
    provided.length !== mac.length ||
    !timingSafeEqual(mac, provided) ||
    !Number.isFinite(age) ||
    age > 600 ||
    age < -30
  )
    throw new Fault(401);
  let user: unknown;
  try {
    user = JSON.parse(data.get("user") || "null");
  } catch {
    throw new Fault(401);
  }
  const parsed = z
    .object({
      id: z.number().int().positive(),
      first_name: z.string(),
      last_name: z.string().optional(),
      username: z.string().optional(),
      photo_url: z.url({ protocol: /^https$/ }).optional(),
      language_code: z.string().optional(),
    })
    .safeParse(user);
  if (!parsed.success) throw new Fault(401);
  const u = parsed.data;
  return {
    telegram: String(u.id),
    name: [u.first_name, u.last_name].filter(Boolean).join(" "),
    photo: u.photo_url,
    username: u.username,
    lang: u.language_code === "ru" ? "ru" : "en",
    start: data.get("start_param"),
  };
}
