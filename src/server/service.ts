import { z } from "zod";
import { local, type Me, type State } from "../lib/model";
import { demo, transaction, type Query } from "./db";
import { Fault, hash, random, verify } from "./auth";
import { draft, habits, mark, owned, people, save, time, zone, leave } from "./habits";
import { toggleArchive } from "./habitHistory";
import { social } from "./social";
import { homeHabits, markFriend, notifyProgress } from "./shared";
import { openEntry } from "./entry";
import { seed } from "./fixtures";
const id = z.uuid();
const date = z.iso.date();
export function todayFor(me: Me) {
  if (demo() && process.env.E2E && me.name === "Jacob") return "2025-06-30";
  return demo() && process.env.E2E && me.name === "Fixture" ? "2019-01-30" : local(me.zone).day;
}
export async function state(q: Query, me: Me): Promise<State> {
  const today = todayFor(me);
  const own = await habits(q, me.id);
  const friends = await people(q, me.id);
  return {
    me,
    today,
    demo: demo(),
    habits: friends.length ? await homeHabits(q, me, today, own) : own,
    friends,
    blocked: await people(q, me.id, true),
    badges: await q("select kind,earned from badge where uid=$1", [me.id]),
  };
}
const columns = "id,name,photo,zone,lang,onboard,notify,quietstart,quietend";
export async function login(input: Record<string, unknown>) {
  const tz = zone.parse(input.zone);
  const key = z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,48}$/)
    .parse(input.key || "preview");
  const fixture = demo() && ["preview", "social", "custom", "gym", "feed"].includes(key);
  const user = demo()
    ? {
        telegram: (fixture ? "sample-avatars-" : "dev-") + key,
        name: key === "feed" ? "Jacob" : fixture ? (process.env.E2E ? "Fixture" : "Alex") : key,
        photo: "/man.png",
        username: null,
        lang: input.lang === "ru" && !fixture ? "ru" : "en",
        start: null,
      }
    : verify(typeof input.raw === "string" ? input.raw : "", process.env.BOT_TOKEN || "");
  return transaction(async (q) => {
    const [me] = await q<Me & { fresh: boolean }>(
      `insert into person(telegram,name,photo,username,zone,lang,onboard) values($1,$2,$3,$4,$5,$6,$7) on conflict(telegram) do update set name=excluded.name,photo=excluded.photo,username=excluded.username returning ${columns},(xmax=0) fresh`,
      [user.telegram, user.name, user.photo, user.username, tz, user.lang, fixture],
    );
    if (fixture && me.fresh) await seed(q, me.id, key, todayFor(me));
    const token = random();
    await q("delete from session where expires<=now()");
    await q("insert into session values($1,$2,now()+interval '24 hours')", [hash(token), me.id]);
    return {
      token,
      start:
        user.start || (!demo() ? openEntry(input.entry, user.telegram, process.env.BOT_TOKEN || "") : null),
      state: await state(q, me),
    };
  });
}
// Feed and profile reads must not lock the user or rebuild all habits and badges.
export async function socialPage(token: string, input: Record<string, unknown>) {
  if (input.action !== "feed" && input.action !== "profile") throw new Fault(400);
  return transaction(async (q) => {
    const [me] = await q<Me>(
      `select ${columns} from person join session on uid=id where token=$1 and expires>now()`,
      [hash(token)],
    );
    if (!me) throw new Fault(401);
    return social(q, me, todayFor(me), input);
  });
}
export async function act(token: string, input: Record<string, unknown>) {
  return transaction(async (q) => {
    const [me] = await q<Me>(
      `select ${columns} from person join session on uid=id where token=$1 and expires>now() for update of person`,
      [hash(token)],
    );
    if (!me) throw new Fault(401);
    const today = todayFor(me);
    switch (input.action) {
      case "read":
        break;
      case "welcome":
        await q("update person set onboard=true where id=$1", [me.id]);
        me.onboard = true;
        break;
      case "settings": {
        const fields = z
          .object({ zone, lang: z.enum(["ru", "en"]), notify: z.boolean(), quietstart: time, quietend: time })
          .parse(input);
        Object.assign(me, fields);
        await q("update person set zone=$2,lang=$3,notify=$4,quietstart=$5,quietend=$6 where id=$1", [
          me.id,
          me.zone,
          me.lang,
          me.notify,
          me.quietstart,
          me.quietend,
        ]);
        break;
      }
      case "deleteAccount":
        await q("delete from person where id=$1", [me.id]);
        return null;
      case "logout":
        await q("delete from session where token=$1", [hash(token)]);
        return null;
      case "create":
      case "edit":
        await save(q, me, today, id.parse(input.id), draft.parse(input), input.action === "create");
        break;
      case "markFriend":
      case "mark": {
        const write = input.action === "markFriend" ? markFriend : mark;
        const hid = id.parse(input.id);
        await write(q, me, today, hid, date.parse(input.day), z.boolean().parse(input.value));
        await notifyProgress(q, hid, me.id);
        break;
      }
      case "archive":
      case "delete":
      case "leave": {
        const hid = id.parse(input.id);
        const habit = await owned(q, me.id, hid);
        if (input.action !== "archive" || !habit.archived) await leave(q, hid);
        if (input.action === "delete") await q("delete from habit where id=$1", [hid]);
        if (input.action === "archive") await toggleArchive(q, habit, today);
        break;
      }
      default: {
        const extra = await social(q, me, today, input);
        return { ...(await state(q, me)), ...extra };
      }
    }
    return state(q, me);
  });
}
