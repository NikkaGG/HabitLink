import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { act, login, socialPage } from "../src/server/service";
import { close, transaction } from "../src/server/db";
import { POST as webhook } from "../src/app/api/bot/route";
import { verify } from "../src/server/auth";
import { progressStream } from "../src/server/live";
import { all, local, add, stats, planned, monday, type State } from "../src/lib/model";
import { quiet, tick } from "../worker/reminders";
import { calendarDayState, weekTowardGoal } from "../src/lib/habitCalendar";
beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("BOT_TOKEN", "");
  vi.stubEnv("E2E", "");
});
afterAll(async () => {
  await close();
  vi.unstubAllEnvs();
});
function sign(at: number, id = 45000000000001, first_name = "Test", start = "xyz") {
  const p = new URLSearchParams({
    auth_date: String(at),
    start_param: start,
    user: JSON.stringify({ id, first_name }),
  });
  const key = createHmac("sha256", "WebAppData").update("secret").digest();
  const check = Array.from(p, ([k, v]) => `${k}=${v}`).join("\n");
  p.set("hash", createHmac("sha256", key).update(check).digest("hex"));
  return p.toString();
}
it("signed Telegram session and expiry", async () => {
  const at = Math.floor(Date.now() / 1000);
  const raw = sign(at);
  expect(verify(raw, "secret").telegram).toBe("45000000000001");
  for (const bad of [
    sign(at - 700),
    raw.replace("Test", "Forged"),
    `${raw}&user=none`,
    raw.slice(1),
    sign(at + 50),
  ])
    expect(() => verify(bad, "secret")).toThrow();
  vi.stubEnv("BOT_TOKEN", "secret");
  try {
    const a = await login({ zone: "UTC", raw });
    expect(a.start).toBe("xyz");
    await act(a.token, { action: "logout" });
    await expect(act(a.token, { action: "read" })).rejects.toMatchObject({ status: 401 });
  } finally {
    vi.stubEnv("BOT_TOKEN", "");
  }
}, 20000);
it("signed bot handoff invitation, profile update, single use and session expiry", async () => {
  vi.stubEnv("BOT_TOKEN", "secret");
  vi.stubEnv("BOT_USERNAME", " @habitlink_robot ");
  vi.stubEnv("APP_SHORT_NAME", "HabitLink");
  try {
    const now = Math.floor(Date.now() / 1000);
    const as = (id: number, name: string, start = "") =>
      login({ zone: "UTC", raw: sign(now, id, name, start) });
    const a = await as(311, "Before");
    await act(a.token, { action: "welcome" });
    const next = await as(311, "Alice");
    expect(next.state.me).toMatchObject({ id: a.state.me.id, name: "Alice", onboard: true });
    const url = (await act(next.token, { action: "invite" }))?.link || "";
    expect(url).toMatch(/^https:\/\/t\.me\/habitlink_robot\?startapp=[a-zA-Z0-9_-]{32}$/);
    const token = new URL(url).searchParams.get("startapp") || "";
    await expect(act(a.token, { action: "preview", token })).rejects.toMatchObject({ status: 422 });
    vi.stubEnv("APP_URL", "https://example.test");
    vi.stubEnv("WEBHOOK_SECRET", "test-hook");
    const mock = vi.fn(async (_url: unknown, _init?: RequestInit) => Response.json({ ok: true }));
    vi.stubGlobal("fetch", mock);
    const incoming = () =>
      new Request("https://example.test/api/bot", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "test-hook" },
        body: JSON.stringify({
          update_id: 212,
          message: {
            date: Math.floor(Date.now() / 1000),
            from: { id: 312 },
            chat: { type: "private", id: 312 },
            text: `/start ${token}`,
          },
        }),
      });
    expect((await webhook(incoming())).status).toBe(200);
    await webhook(incoming());
    expect(mock).toHaveBeenCalledTimes(1);
    const message = JSON.parse(String(mock.mock.calls[0][1]?.body));
    const entry = new URL(message.reply_markup.inline_keyboard[0][0].web_app.url).searchParams.get("entry");
    expect(entry).toHaveLength(80);
    const handoff = (id: number, payload: string | null) =>
      login({ raw: sign(now, id, "Bob", ""), zone: "UTC", entry: payload });
    expect((await handoff(313, entry)).start).toBeNull();
    expect((await handoff(312, entry?.slice(1) || "")).start).toBeNull();
    const b = await handoff(312, entry);
    expect(b.start).toBe(token);
    expect((await act(b.token, { action: "preview", token: b.start }))?.invitation?.name).toBe("Alice");
    const accepted = await act(b.token, { action: "accept", token: b.start });
    expect(accepted?.friends.map((f) => f.name)).toEqual(["Alice"]);
    expect((await act(a.token, { action: "read" }))?.friends.map((f) => f.name)).toEqual(["Bob"]);
    await expect(act(b.token, { action: "accept", token })).rejects.toMatchObject({ status: 404 });
    await transaction((q) =>
      q("update session set expires=now()-interval '1 second' where uid=$1", [b.state.me.id]),
    );
    await expect(act(b.token, { action: "read" })).rejects.toMatchObject({ status: 401 });
    await expect(
      login({ zone: "UTC", raw: sign(now, 312, "Bob", token).replace(token, "forged") }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(login({ zone: "UTC" })).rejects.toMatchObject({ status: 401 });
  } finally {
    vi.stubEnv("BOT_TOKEN", "");
    vi.unstubAllGlobals();
    vi.stubEnv("WEBHOOK_SECRET", "");
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("BOT_USERNAME", "");
    vi.stubEnv("APP_SHORT_NAME", "");
  }
});
it("IANA dates, DST, ISO week and history", () => {
  expect(local("America/New_York", new Date("2024-03-10T07:01Z"))).toEqual({
    day: "2024-03-10",
    time: "03:01",
  });
  expect(local("Asia/Almaty", new Date("2025-12-31T19:00Z")).day).toBe("2026-01-01");
  expect(monday("2025-01-01")).toBe("2024-12-30");
  const created = "2025-01-06";
  const h = {
    created,
    logs: [created, add(created, 2)],
    versions: [{ since: created, days: [0, 2, 4], goal: 0 }],
  };
  expect(planned(h, add(created, 1))).toBe(false);
  expect(stats(h, add(created, 4))).toEqual({ streak: 2, best: 2, percent: 67 });
  expect(stats(h, add(created, 5)).streak).toBe(0);
  h.versions[0].goal = 2;
  expect(stats(h, add(created, 10))).toEqual({ streak: 1, best: 1, percent: 50 });
  expect(stats(h, add(created, 14)).streak).toBe(0);
});
const user = (key: string) => login({ key, zone: "UTC" });
const habit = () => ({
  action: "create",
  id: randomUUID(),
  name: "Walk",
  days: all,
  goal: 0,
  reminder: null,
  shared: false,
  color: 1,
  icon: 0,
});
const invite = async (token: string, options = {}) =>
  (await act(token, { action: "invite", ...options }))?.link?.split("=")[1];
it("ownership, concurrent check-ins, undo, backdating and versions", async () => {
  const a = await user("one"),
    b = await user("two");
  const h = habit(),
    day = a.state.today;
  await act(a.token, h);
  await act(a.token, h);
  const mark = { action: "mark", id: h.id, value: true, day };
  await expect(act(b.token, mark)).rejects.toMatchObject({ status: 404 });
  for (const d of [add(day, -1), add(day, 1)])
    await expect(act(a.token, { ...mark, day: d })).rejects.toThrow();
  await Promise.all([act(a.token, mark), act(a.token, mark)]);
  const edited = await act(a.token, { ...h, action: "edit", days: [2] });
  expect(edited?.habits).toHaveLength(1);
  expect(edited?.habits[0].versions[1].since).toBe(add(day, 1));
  expect(edited?.habits[0].logs).toEqual([day]);
  expect(edited?.badges).toHaveLength(1);
  expect((await act(a.token, { ...mark, value: false }))?.habits[0].logs).toEqual([]);
  await expect(invite(a.token, { id: h.id })).rejects.toThrow();
  await act(a.token, { action: "deleteAccount" });
  await expect(act(a.token, { action: "read" })).rejects.toThrow();
});
it("shared habits appear before check-in and disappear on revocation", async () => {
  const a = await user("owner"),
    b = await user("reader"),
    outsider = await user("outsider");
  const profile = { action: "profile", id: a.state.me.id };
  const read = () => act(b.token, { action: "read" });
  const visible = async () => (await socialPage(b.token, profile)).profile?.map((h) => h.name);
  const feed = async (token = b.token) =>
    (await socialPage(token, { action: "feed" })).feed?.filter((e) => e.habit);
  await act(b.token, { action: "accept", token: await invite(a.token) });
  const h = { ...habit(), shared: true, reminder: "08:00" };
  await act(a.token, h);
  await act(a.token, h);
  await act(a.token, { ...habit(), name: "Private" });
  expect(await visible()).toEqual(["Walk"]);
  expect(await feed()).toMatchObject([{ kind: "shared", habit: "Walk" }]);
  expect((await read())?.friends[0].latestHabit).toBe("Walk");
  expect((await read())?.habits).toMatchObject([
    { id: h.id, sharedBy: { id: a.state.me.id }, logs: [], reminder: null, group: { done: 0, total: 2 } },
  ]);
  const check = { action: "markFriend", id: h.id, day: b.state.today, value: true };
  await expect(act(outsider.token, check)).rejects.toMatchObject({ status: 404 });
  await expect(act(b.token, { ...check, action: "mark" })).rejects.toMatchObject({ status: 404 });
  await expect(act(b.token, { ...check, action: "delete" })).rejects.toMatchObject({ status: 404 });
  await expect(act(b.token, { ...check, day: add(b.state.today, 1) })).rejects.toMatchObject({ status: 400 });
  await Promise.all([act(b.token, check), act(a.token, { ...check, action: "mark" })]);
  const owner = async () => (await act(a.token, { action: "read" }))?.habits[0];
  expect(await owner()).toMatchObject({ logs: [a.state.today], group: { done: 2, total: 2 } });
  expect((await act(b.token, check))?.habits[0]).toMatchObject({
    logs: [b.state.today],
    group: { done: 2, total: 2 },
  });
  await act(b.token, { ...check, value: false });
  expect(await owner()).toMatchObject({ logs: [a.state.today], group: { done: 1, total: 2 } });
  expect((await read())?.habits[0]).toMatchObject({ logs: [], group: { done: 1, total: 2 } });
  await act(a.token, { ...check, action: "mark", value: false });
  expect(await feed(outsider.token)).toEqual([]);
  await expect(socialPage(outsider.token, profile)).rejects.toMatchObject({ status: 404 });
  const edit = { ...h, action: "edit", name: "Run" };
  await act(a.token, edit);
  expect(await feed()).toMatchObject([{ kind: "shared", habit: "Run" }]);
  await act(a.token, { action: "mark", id: h.id, day: a.state.today, value: true });
  await act(a.token, { action: "mark", id: h.id, day: a.state.today, value: false });
  expect(await feed()).toHaveLength(1);
  await act(a.token, { ...edit, shared: false });
  expect((await read())?.habits).toEqual([]);
  await expect(act(b.token, check)).rejects.toMatchObject({ status: 404 });
  expect(await visible()).toEqual([]);
  expect(await feed()).toEqual([]);
  expect((await read())?.friends[0].latestHabit).toBeNull();
  await act(a.token, edit);
  expect(await feed()).toMatchObject([{ kind: "shared", habit: "Run" }]);
  await act(a.token, { action: "archive", id: h.id });
  expect((await read())?.habits).toEqual([]);
  await expect(act(b.token, check)).rejects.toMatchObject({ status: 404 });
  expect(await visible()).toEqual([]);
  expect(await feed()).toEqual([]);
  expect((await read())?.friends[0].latestHabit).toBeNull();
  await act(a.token, { action: "archive", id: h.id });
  await act(b.token, { ...profile, action: "block" });
  await expect(act(b.token, check)).rejects.toMatchObject({ status: 404 });
  await expect(visible()).rejects.toMatchObject({ status: 404 });
  expect(await feed()).toEqual([]);
  expect((await read())?.friends).toEqual([]);
});
it("friendship shows existing cards, team invites keep one card and a third friend cannot reshare", async () => {
  const a = await user("host"),
    b = await user("partner"),
    c = await user("third");
  const h = { ...habit(), shared: true };
  await act(a.token, h);
  await act(c.token, { action: "accept", token: await invite(b.token) });
  const accepted = await act(b.token, { action: "accept", token: await invite(a.token) });
  expect(accepted?.habits).toMatchObject([{ id: h.id, sharedBy: { id: a.state.me.id } }]);
  const mark = { action: "markFriend", id: h.id, day: b.state.today, value: true };
  await act(b.token, mark);
  expect((await act(c.token, { action: "read" }))?.habits).toEqual([]);
  const joined = await act(b.token, { action: "accept", token: await invite(a.token, { id: h.id }) });
  expect(joined?.habits).toMatchObject([
    { guest: true, logs: [b.state.today], group: { done: 1, total: 2 } },
  ]);
  expect((await act(a.token, { action: "read" }))?.habits).toMatchObject([
    { id: h.id, group: { done: 1, total: 2 } },
  ]);
  expect((await act(c.token, { action: "read" }))?.habits).toEqual([]);
  await expect(act(b.token, mark)).rejects.toMatchObject({ status: 404 });
});
it("group totals count current direct friends once without exposing the other friend's identity", async () => {
  const a = await user("countOwner"),
    b = await user("countB"),
    c = await user("countC");
  for (const friend of [b, c]) await act(friend.token, { action: "accept", token: await invite(a.token) });
  const h = { ...habit(), shared: true };
  await act(a.token, h);
  await act(a.token, { ...habit(), shared: true });
  for (const friend of [b, c])
    await act(friend.token, { action: "markFriend", id: h.id, day: friend.state.today, value: true });
  const read = () => act(b.token, { action: "read" });
  const result = await read();
  expect(result?.habits).toMatchObject([
    { id: h.id, group: { done: 2, total: 3 }, logs: [b.state.today] },
    { group: { done: 0, total: 3 }, logs: [] },
  ]);
  expect(JSON.stringify(result)).not.toContain(c.state.me.id);
  const ownerView = (await act(a.token, { action: "read" }))?.habits[0].participants;
  expect(ownerView).toEqual(
    expect.arrayContaining([
      { id: a.state.me.id, done: false },
      { id: b.state.me.id, done: true },
      { id: c.state.me.id, done: true },
    ]),
  );
  expect(result?.habits[0].participants).toHaveLength(2);
  await act(a.token, { action: "remove", id: c.state.me.id });
  expect((await read())?.habits[0].group).toEqual({ done: 1, total: 2 });
  expect((await act(c.token, { action: "read" }))?.habits).toEqual([]);
  await act(a.token, { action: "delete", id: h.id });
  expect((await read())?.habits).toHaveLength(1);
});
it("live subscriptions authenticate, isolate recipients, expire and carry no profile data", async () => {
  const a = await user("liveOwner"),
    b = await user("liveFriend"),
    c = await user("liveOther");
  const abort = new AbortController();
  await expect(progressStream("missing", abort.signal)).rejects.toMatchObject({ status: 401 });
  await act(b.token, { action: "accept", token: await invite(a.token) });
  const h = { ...habit(), shared: true };
  await act(a.token, h);
  const listen = async (token: string) => {
    const response = await progressStream(token, abort.signal);
    const reader = response.body?.getReader();
    const next = async () => new TextDecoder().decode((await reader?.read())?.value);
    expect(await next()).toBe("data: ready\n\n");
    return next;
  };
  try {
    const aNext = await listen(a.token),
      cNext = await listen(c.token);
    const action = { action: "markFriend", id: h.id, day: b.state.today, value: true };
    await act(b.token, action);
    expect(await aNext()).toBe("data: read\n\n");
    await act(b.token, { ...action, value: false });
    expect(await aNext()).toBe("data: read\n\n");
    abort.abort();
    expect(await cNext()).toBe("");
    expect(await aNext()).toBe("");
    await act(a.token, { action: "logout" });
    await expect(progressStream(a.token, new AbortController().signal)).rejects.toMatchObject({
      status: 401,
    });
  } finally {
    abort.abort();
  }
});
it("consent, private data, challenges, feed revocation and block", async () => {
  const a = await user("alice"),
    b = await user("bob");
  const rejected = await invite(a.token);
  await act(b.token, { action: "decline", token: rejected });
  await expect(act(b.token, { action: "accept", token: rejected })).rejects.toThrow();
  const h = { ...habit(), shared: true },
    day = a.state.today;
  await act(a.token, habit());
  await act(a.token, h);
  const token = await invite(a.token, { id: h.id, finish: add(day, 1) });
  const accept = { action: "accept", token };
  await expect(act(a.token, accept)).rejects.toThrow();
  await act(b.token, accept);
  await expect(act(b.token, accept)).rejects.toThrow();
  const check = { action: "mark", day, value: true, id: h.id };
  await act(a.token, check);
  await act(a.token, check);
  expect((await act(b.token, { action: "read" }))?.habits[0].peers[0].count).toBe(1);
  const profile = { action: "profile", id: a.state.me.id };
  expect((await act(b.token, profile))?.profile).toHaveLength(1);
  const feed = async () => (await act(b.token, { action: "feed" }))?.feed?.filter((e) => e.habit);
  expect(await feed()).toHaveLength(1);
  await act(a.token, { ...check, value: false });
  expect(await feed()).toHaveLength(0);
  await act(a.token, check);
  await act(a.token, { ...h, action: "edit", shared: false });
  expect(await feed()).toHaveLength(0);
  await act(b.token, { ...profile, action: "remove" });
  await expect(act(b.token, profile)).rejects.toThrow();
  await act(b.token, { ...accept, token: await invite(a.token) });
  await act(b.token, { ...profile, action: "block" });
  await expect(act(b.token, { ...accept, token: await invite(a.token) })).rejects.toThrow();
  await expect(act(b.token, profile)).rejects.toThrow();
});
it("quiet hours, retry, deduplication, cancellation, permission denial", async () => {
  expect(quiet("00:05", "23:00", "08:00")).toBe(true);
  const a = await user("worker");
  await act(a.token, { ...a.state.me, action: "settings", notify: true });
  const h = { ...habit(), reminder: "08:00" };
  await act(a.token, h);
  const now = new Date(`${a.state.today}T09:00Z`);
  const send = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, error_code: 429, parameters: { retry_after: 120 } })
    .mockResolvedValue({ ok: true });
  await tick(send, now);
  await tick(send, now);
  expect(send).toHaveBeenCalledTimes(1);
  await transaction((q) => q("update job set due=now() where state='pending'"));
  await tick(send, now);
  await tick(send, now);
  expect(send).toHaveBeenCalledTimes(2);
  const id = randomUUID();
  await act(a.token, { ...h, id });
  await act(a.token, { action: "mark", value: true, id, day: a.state.today });
  await tick(send, now);
  expect(send).toHaveBeenCalledTimes(2);
  await act(a.token, { ...h, id: randomUUID() });
  send.mockResolvedValueOnce({ ok: false, error_code: 403 });
  await tick(send, now);
  expect((await act(a.token, { action: "read" }))?.me.notify).toBe(false);
});
it("history after schedule changes, badge uniqueness and challenge expiry", async () => {
  const a = await user("history"),
    b = await user("guest");
  const h = { ...habit(), shared: true };
  await act(a.token, h);
  const today = a.state.today;
  await transaction((q) => q("update habit set created=$1 where id=$2", [add(today, -13), h.id]));
  for (let n = 13; n >= 0; n--)
    await act(a.token, { action: "mark", id: h.id, day: add(today, -n), value: true });
  const snapshot = await act(a.token, { action: "read" });
  expect(snapshot?.badges.map((x) => x.kind).sort()).toEqual(["first", "fortnight"]);
  await act(a.token, { action: "mark", id: h.id, day: today, value: false });
  expect((await act(a.token, { action: "mark", id: h.id, day: today, value: true }))?.badges).toHaveLength(2);
  await expect(invite(a.token, { id: h.id, finish: add(today, -1) })).rejects.toThrow();
  const token = await invite(a.token, { id: h.id, finish: today });
  await transaction((q) => q("update team set finish=$1 where host=$2", [add(today, -1), h.id]));
  await expect(act(b.token, { action: "accept", token })).rejects.toMatchObject({ status: 404 });
  const expired = await invite(a.token);
  await transaction((q) =>
    q("update invite set expires=now()-interval '1 minute' where sender=$1", [a.state.me.id]),
  );
  await expect(act(b.token, { action: "accept", token: expired })).rejects.toMatchObject({ status: 404 });
});

it("distinguishes scheduled dates and never treats an open weekly day as missed", () => {
  const today = "2026-12-16";
  const habit = {
    created: "2026-12-01",
    versions: [{ since: "2026-12-01", days: [0, 2, 4], goal: 0 }],
    logs: ["2026-12-14"],
  };
  expect(calendarDayState(habit, "2026-12-11", today)).toBe("missed");
  expect(calendarDayState(habit, "2026-12-14", today)).toBe("done");
  expect(calendarDayState(habit, "2026-12-15", today)).toBe("off");
  expect(calendarDayState(habit, today, today)).toBe("open");
  expect(calendarDayState(habit, "2026-12-18", today)).toBe("future");
  expect(calendarDayState(habit, "2026-11-30", today)).toBe("off");
  expect(weekTowardGoal(habit, today)).toBeNull();
  const flexible = {
    ...habit,
    versions: [...habit.versions, { since: "2026-12-14", days: all, goal: 3 }],
    logs: [...habit.logs, "2026-12-11", today],
  };
  expect(calendarDayState(flexible, "2026-12-15", today)).toBe("open");
  expect(calendarDayState(flexible, "2026-12-09", today)).toBe("missed");
  expect(weekTowardGoal(flexible, today)).toEqual({ done: 2, goal: 3 });
});

function onlyHabit(state: State | null) {
  if (state?.habits.length !== 1) throw Error("Expected exactly one habit");
  return state.habits[0];
}

it("several departures and rejoins preserve one team copy and all of its check-ins", async () => {
  const a = await user("lifecycleHost"),
    b = await user("lifecycleMember"),
    c = await user("lifecycleContact");
  const shared = { ...habit(), name: "Together", shared: true };
  await act(b.token, { action: "accept", token: await invite(a.token) });
  await act(c.token, { action: "accept", token: await invite(b.token) });
  await act(a.token, shared);
  const day = b.state.today;
  await act(b.token, { action: "markFriend", id: shared.id, day, value: true });
  const join = () =>
    invite(a.token, { id: shared.id }).then((token) => act(b.token, { action: "accept", token }));
  const initialCopy = onlyHabit(await join());
  expect(initialCopy).toMatchObject({ guest: true, teamCopy: true, logs: [day] });
  // Only an actual teammate and friend should see the member's join event.
  expect((await socialPage(a.token, { action: "feed" })).feed).toEqual(
    expect.arrayContaining([expect.objectContaining({ habitId: initialCopy.id, kind: "join" })]),
  );
  const invisibleToContact = async () => {
    const other = await act(c.token, { action: "read" });
    expect(other?.habits).toEqual([]);
    expect(other?.friends[0].latestHabit).toBeNull();
    expect((await socialPage(c.token, { action: "profile", id: b.state.me.id })).profile).toEqual([]);
    expect((await socialPage(c.token, { action: "feed" })).feed).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ habit: shared.name })]),
    );
  };
  await invisibleToContact();
  // Simulate an already-attached guest row from before the additive migration.
  await transaction((q) => q("update habit set team_origin=null where id=$1", [initialCopy.id]));
  await act(a.token, { action: "leave", id: shared.id });
  const memberRead = () => act(b.token, { action: "read" });
  expect((await memberRead())?.habits).toHaveLength(1);
  expect((await memberRead())?.habits[0]).toMatchObject({
    id: initialCopy.id,
    shared: false,
    guest: false,
    teamCopy: true,
    logs: [day],
    joined: null,
  });
  expect((await act(a.token, { action: "read" }))?.habits).toHaveLength(1);
  await invisibleToContact();
  await act(b.token, { ...shared, action: "edit", id: initialCopy.id, shared: true });
  await invisibleToContact();

  expect((await join())?.habits).toMatchObject([{ id: initialCopy.id, guest: true, logs: [day] }]);
  await act(b.token, { action: "leave", id: initialCopy.id });
  expect((await memberRead())?.habits).toMatchObject([{ id: initialCopy.id, shared: false, guest: false }]);
  expect((await join())?.habits).toMatchObject([{ id: initialCopy.id, guest: true, logs: [day] }]);
  await act(a.token, { action: "remove", id: b.state.me.id });
  expect((await memberRead())?.habits).toMatchObject([{ id: initialCopy.id, shared: false, guest: false }]);
  expect((await join())?.habits).toMatchObject([{ id: initialCopy.id, guest: true, logs: [day] }]);
  await act(a.token, { action: "archive", id: shared.id });
  expect((await memberRead())?.habits).toMatchObject([{ id: initialCopy.id, shared: false, guest: false }]);
  await act(a.token, { action: "archive", id: shared.id });
  expect((await join())?.habits).toMatchObject([{ id: initialCopy.id, guest: true, logs: [day] }]);
  await act(a.token, { action: "delete", id: shared.id });
  expect((await memberRead())?.habits).toMatchObject([
    { id: initialCopy.id, shared: false, guest: false, logs: [day] },
  ]);
  await invisibleToContact();
});

it("first join retains the member's past direct check-ins, not the host's", async () => {
  const a = await user("teamHistoryHost"),
    b = await user("teamHistoryMember");
  const shared = { ...habit(), shared: true };
  await act(a.token, shared);
  await act(b.token, { action: "accept", token: await invite(a.token) });
  const day = b.state.today;
  const before = add(day, -3);
  await transaction(async (q) => {
    await q("update habit set created=$2 where id=$1", [shared.id, before]);
    await q("update schedule set since=$2 where hid=$1", [shared.id, before]);
    await q("update relation set at=$3::timestamptz where $1::uuid in (a,b) and $2::uuid in (a,b)", [
      a.state.me.id,
      b.state.me.id,
      `${before}T00:00:00Z`,
    ]);
  });
  await act(b.token, { action: "markFriend", id: shared.id, value: true, day: before });
  await act(a.token, { action: "mark", id: shared.id, value: true, day });
  const joined = await act(b.token, { action: "accept", token: await invite(a.token, { id: shared.id }) });
  expect(joined?.habits).toMatchObject([{ created: before, logs: [before], joined: day }]);
  // The historical entry and new logs remain independently owned.
  await act(a.token, { action: "leave", id: shared.id });
  expect((await act(b.token, { action: "read" }))?.habits).toMatchObject([{ logs: [before] }]);
});

it("archive time holds statistics and resumes them without counting paused days as misses", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const on = async (day: string) => {
      vi.setSystemTime(new Date(`${day}T12:00:00Z`));
      return user("timedArchive");
    };
    let a = await on("2026-12-10");
    const h = habit();
    const archive = { action: "archive", id: h.id };
    const check = (day: string) => ({ action: "mark", id: h.id, day, value: true });
    await act(a.token, h);
    // A same-day pause and restore must leave today available.
    await act(a.token, archive);
    await act(a.token, archive);
    await act(a.token, check(a.state.today));
    for (const d of ["2026-12-11", "2026-12-12"]) {
      a = await on(d);
      await act(a.token, check(d));
    }
    await act(a.token, archive);
    a = await on("2026-12-16");
    const [archived] = a.state.habits;
    expect(archived.pauses).toEqual([{ since: "2026-12-12", until: null }]);
    expect(stats(archived, a.state.today)).toEqual({ streak: 3, best: 3, percent: 100 });
    expect(calendarDayState(archived, "2026-12-12", a.state.today)).toBe("done");
    expect(calendarDayState(archived, "2026-12-14", a.state.today)).toBe("paused");
    const restored = await act(a.token, archive);
    expect(restored?.habits[0].pauses).toEqual([{ since: "2026-12-12", until: "2026-12-16" }]);
    expect(calendarDayState(onlyHabit(restored), "2026-12-16", a.state.today)).toBe("open");
    await expect(act(a.token, check("2026-12-14"))).rejects.toMatchObject({ status: 400 });
    const checked = await act(a.token, check(a.state.today));
    expect(stats(onlyHabit(checked), a.state.today)).toEqual({ streak: 4, best: 4, percent: 100 });
  } finally {
    vi.useRealTimers();
  }
});

it("a legacy archived habit has unknown historical days and exact statistics only after restoration", async () => {
  const a = await user("legacyArchive");
  const old = habit();
  await act(a.token, old);
  const day = a.state.today;
  const before = add(day, -12);
  await transaction(async (q) => {
    await q("update habit set created=$2,archived=true where id=$1", [old.id, before]);
    await q("update schedule set since=$2 where hid=$1", [old.id, before]);
    await q("insert into log(hid,day) values($1,$2)", [old.id, before]);
  });
  const archived = onlyHabit(await act(a.token, { action: "read" }));
  expect(calendarDayState(archived, before, day)).toBe("done");
  expect(calendarDayState(archived, add(before, 1), day)).toBe("unknown");
  expect(archived.archiveUnknownBefore).toBeNull();
  expect(archived.pauses).toEqual([]);
  const restored = await act(a.token, { action: "archive", id: old.id });
  expect(restored?.habits[0]).toMatchObject({ archiveUnknownBefore: day, pauses: [], logs: [before] });
  expect(calendarDayState(onlyHabit(restored), add(day, -1), day)).toBe("unknown");
  const marked = await act(a.token, { action: "mark", id: old.id, day, value: true });
  expect(stats(onlyHabit(marked), day)).toEqual({ streak: 1, best: 1, percent: 100 });
});

it("uses active weekdays and excludes a fully paused week from weekly streaks", () => {
  const created = "2026-12-07";
  const days = {
    created,
    logs: [created, "2026-12-09", "2026-12-18"],
    versions: [{ since: created, days: [0, 2, 4], goal: 0 }],
    pauses: [{ since: "2026-12-10", until: "2026-12-18" }],
  };
  expect(stats(days, "2026-12-18")).toEqual({ streak: 3, best: 3, percent: 100 });
  const target = {
    ...days,
    logs: [created, "2026-12-08", "2026-12-21", "2026-12-22", "2026-12-23"],
    versions: [{ since: created, days: all, goal: 3 }],
    pauses: [{ since: "2026-12-09", until: "2026-12-21" }],
  };
  expect(weekTowardGoal(target, "2026-12-11")).toEqual({ done: 2, goal: 2 });
  expect(weekTowardGoal(target, "2026-12-17")).toBeNull();
  expect(stats(target, "2026-12-23")).toEqual({ streak: 2, best: 2, percent: 100 });
});
