import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Telegram signs the web_app user but not the URL of an inline keyboard button.
// Bind the handoff to the recipient and keep the invitation out of HTTP logs.
function key(bot: string) {
  return createHash("sha256").update("habitlink:invite:v1:").update(bot).digest();
}
export function botButtonUrl(text: string, recipient: string, origin: string, bot: string) {
  const token = /^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{32})\s*$/.exec(text)?.[1];
  if (!token || !bot) return origin;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(bot), iv);
  cipher.setAAD(Buffer.from(recipient));
  const encrypted = Buffer.concat([cipher.update(token), cipher.final()]);
  const url = new URL(origin);
  url.searchParams.set("entry", Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url"));
  return url.href;
}
export function openEntry(entry: unknown, recipient: string, bot: string) {
  if (typeof entry !== "string" || !bot || !/^[\w-]{80}$/.test(entry)) return null;
  try {
    const raw = Buffer.from(entry, "base64url");
    const cipher = createDecipheriv("aes-256-gcm", key(bot), raw.subarray(0, 12));
    cipher.setAAD(Buffer.from(recipient));
    cipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString();
  } catch {
    return null;
  }
}
