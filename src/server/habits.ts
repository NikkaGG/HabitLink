import { z } from "zod";
import {
  add,
  local,
  monday,
  planned,
  rule,
  stats,
  timePattern,
  type Me,
  type Habit,
  type Person,
  type Peer,
  type Draft,
} from "../lib/model";
import type { Query } from "./db";
import { Fault } from "./auth";
import { historyFields } from "./habitHistory";
import { detachHabit, publicHabit } from "./teamCopies";
export const time = z.string().regex(timePattern);
export const zone = z
  .string()
  .max(64)
  .refine((s) => {
    try {
      local(s);
      return true;
    } catch {
      return false;
    }
  });
export const draft = z
  .object({
    name: z.string().trim().min(1).max(60),
    icon: z.int().min(0).max(11),
    color: z.int().min(0).max(4),
    shared: z.boolean(),
    reminder: time.nullable(),
    goal: z.int().min(0).max(7),
    days: z.array(z.int().min(0).max(6)).max(7),
  })
  .refine((x) => x.goal || x.days.length);
export async function create(
  q: Query,
  uid: string,
  d: Draft,
  today: string,
  id = crypto.randomUUID() as string,
  teamOrigin: string | null = null,
) {
  await q(
    "insert into habit(id,owner,name,icon,color,shared,reminder,created,team_origin) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [id, uid, d.name, d.icon, d.color, d.shared, d.reminder, today, teamOrigin],
  );
  await q("insert into schedule values($1,$2,$3,$4)", [id, today, d.days, d.goal]);
  return id;
}
export async function habits(q: Query, uid: string, sharedOnly = false) {
  const rows = await q<Habit>(
    `select h.id,name,icon,color,shared,created,archived,
 ${historyFields}, (h.team_origin is not null or coalesce(t.host<>h.id,false)) "teamCopy",
 case when $2 then null else reminder end as reminder,
 array(select day from log where hid=h.id order by day) logs,
 (select json_agg(s order by since) from schedule s where hid=h.id) versions,
 t.finish,m.joined,coalesce(t.host<>h.id,false) guest
 from habit h left join member m on m.hid=h.id left join team t on t.id=m.tid
 where owner=$1 and (not $2 or (${publicHabit})) order by ord`,
    [uid, sharedOnly],
  );
  if (!sharedOnly) {
    const peers = await q<Peer & { mine: string }>(
      `select m.hid mine,p.id,p.name,p.photo,
 (select count(*)::int from log where hid=h.id and day>=m2.joined and (t.finish is null or day<=t.finish)) count
 from member m join team t on t.id=m.tid join member m2 on m2.tid=t.id
 join habit h on h.id=m2.hid join person p on p.id=m2.uid
 join relation r on r.a=least(m.uid,p.id) and r.b=greatest(m.uid,p.id)
 where m.uid=$1 and h.shared and not h.archived order by h.ord`,
      [uid],
    );
    for (const h of rows) h.peers = peers.filter((p) => p.mine === h.id);
  }
  return rows;
}
export async function owned(q: Query, uid: string, id: string) {
  if (!(await q("select id from habit where id=$1 and owner=$2 for update", [id, uid])).length)
    throw new Fault(404);
  return (await habits(q, uid)).find((h) => h.id === id) as Habit;
}
export async function leave(q: Query, id: string) {
  await detachHabit(q, id);
  await q("delete from team where host=$1", [id]);
  await q("delete from member where hid=$1", [id]);
}
export async function save(q: Query, me: Me, today: string, id: string, d: Draft, isNew: boolean) {
  let newlyShared = d.shared;
  if (isNew) {
    if ((await q("select 1 from habit where id=$1 and owner=$2", [id, me.id])).length) return;
    await create(q, me.id, d, today, id);
  } else {
    const h = await owned(q, me.id, id);
    const shared = d.shared && (!h.teamCopy || h.guest);
    newlyShared = shared && !h.teamCopy && !h.shared && !h.archived;
    const prev = rule(h, today);
    const since = prev.goal || d.goal ? add(monday(today), 7) : add(today, 1);
    if (h.finish && (prev.goal !== d.goal || prev.days.join() !== d.days.join())) throw new Fault(409);
    await q("update habit set name=$2,icon=$3,color=$4,shared=$5,reminder=$6 where id=$1", [
      id,
      d.name,
      d.icon,
      d.color,
      shared,
      d.reminder,
    ]);
    if (!shared && (h.shared || h.joined)) {
      await leave(q, id);
      if (h.shared) await q("delete from event where hid=$1 and kind='shared'", [id]);
    }
    await q("delete from schedule where hid=$1 and since>$2", [id, today]);
    if (prev.goal !== d.goal || prev.days.join() !== d.days.join())
      await q("insert into schedule values($1,$2,$3,$4)", [id, since, d.days, d.goal]);
  }
  // Keep day NULL so undoing a check-in never removes the sharing event.
  if (newlyShared) await q("insert into event(actor,hid,kind) values($1,$2,'shared')", [me.id, id]);
}
export async function mark(q: Query, me: Me, today: string, id: string, day: string, value: boolean) {
  const h = await owned(q, me.id, id);
  if (h.archived || day > today || !planned(h, day)) throw new Fault(400);
  if (value) {
    const added = await q("insert into log(hid,day) values($1,$2) on conflict do nothing returning day", [
      id,
      day,
    ]);
    if (!added.length) return;
    h.logs.push(day);
    const streak = stats(h, today).streak;
    const fortnight =
      streak === 14 && Array.from({ length: 14 }, (_, i) => add(today, -i)).every((d) => h.logs.includes(d));
    const kind = h.logs.length === 1 ? "first" : fortnight ? "fortnight" : "done";
    await q("insert into event(actor,kind,hid,day) values($1,$2,$3,$4)", [me.id, kind, id, day]);
    if (kind !== "done")
      await q("insert into badge values($1,$2,$3) on conflict do nothing", [me.id, kind, today]);
  } else {
    await q("delete from log where hid=$1 and day=$2", [id, day]);
    await q("delete from event where hid=$1 and day=$2", [id, day]);
    await q("update event set kind='done' where hid=$1 and kind='fortnight' and day between $2 and $3", [
      id,
      day,
      add(day, 13),
    ]);
  }
}
export async function people(q: Query, uid: string, blocks = false) {
  return q<Person>(
    blocks
      ? "select id,name,photo from person join blocked on target=id where actor=$1"
      : `select p.id,p.name,p.photo,
 (select h.name from habit h where h.owner=p.id and ${publicHabit}
  order by h.ord desc limit 1) as "latestHabit"
 from person p join relation r on p.id in(r.a,r.b)
 where $1 in(r.a,r.b) and p.id<>$1 order by r.at`,
    [uid],
  );
}
