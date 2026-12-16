import { z } from "zod";
import { add, local, rule, stats, type Me, type State } from "../lib/model";
import { Fault, hash, random } from "./auth";
import { demo, type Query } from "./db";
import { create, habits, owned } from "./habits";
import { toggleArchive } from "./habitHistory";
import { detachPair, publicHabit, teamVisibleTo } from "./teamCopies";

export function link(start: string) {
  if (demo()) return `/?startapp=${start}`;
  const bot = process.env.BOT_USERNAME?.trim().replace(/^@/, "");
  if (!bot || !/^[a-zA-Z0-9_]{5,32}$/.test(bot)) throw new Fault(503);
  return `https://t.me/${bot}?startapp=${encodeURIComponent(start)}`;
}
const uid = z.uuid();
export async function social(
  q: Query,
  me: Me,
  today: string,
  input: Record<string, unknown>,
): Promise<Partial<State>> {
  const actor = me.id;
  switch (input.action) {
    case "invite": {
      let tid: string | null = null;
      if (input.id) {
        const h = await owned(q, actor, uid.parse(input.id));
        if (!h.shared || h.archived || h.teamCopy || (h.finish && h.finish < today)) throw new Fault(403);
        const finish = input.finish ? z.iso.date().parse(input.finish) : null;
        if (finish && (finish < today || finish > add(today, 365) || h.joined)) throw new Fault(400);
        if (!h.joined) {
          const [team] = await q("insert into team(host,finish) values($1,$2) returning id", [h.id, finish]);
          tid = team.id;
          await q("insert into member values($1,$2,$3,$4)", [tid, actor, h.id, today]);
        } else tid = (await q("select id from team where host=$1", [h.id]))[0].id;
      }
      const token = random();
      await q("delete from invite where expires<=now()");
      await q("insert into invite values($1,$2,$3,now()+interval '48 hours')", [hash(token), actor, tid]);
      return { link: link(token) };
    }
    case "preview":
    case "accept":
    case "decline": {
      const key = hash(
        z
          .string()
          .regex(/^[A-Za-z0-9_-]{32}$/)
          .parse(input.token),
      );
      const [i] = await q(
        `select i.sender,i.tid,t.host,t.finish,p.name,p.zone,h.name habit from invite i join person p on p.id=sender
 left join team t on t.id=i.tid left join habit h on h.id=t.host
 where token=$1 and expires>now() and (i.tid is null or h.shared and not h.archived)
 and not exists(select 1 from blocked where (actor=sender and target=$2) or (target=sender and actor=$2)) for update of i`,
        [key, actor],
      );
      if (!i || (i.finish && (i.finish < today || i.finish < local(i.zone).day))) throw new Fault(404);
      if (i.sender === actor) throw new Fault(422);
      if (input.action === "preview")
        return { invitation: { name: i.name, habit: i.habit, finish: i.finish } };
      await q("delete from invite where token=$1", [key]);
      if (input.action === "decline") return {};
      const [made] = await q(
        "insert into relation(a,b) values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid)) on conflict do nothing returning a",
        [actor, i.sender],
      );
      if (made)
        await q("insert into event(actor,kind,recipient) values($1,'friend',$2),($2,'friend',$1)", [
          actor,
          i.sender,
        ]);
      if (!made && !i.tid) throw new Fault(409);
      if (i.tid) {
        const h = await owned(q, i.sender, i.host);
        if (
          !h.shared ||
          h.archived ||
          !h.joined ||
          (await q("select 1 from member where tid=$1 and uid=$2", [i.tid, actor])).length
        )
          throw new Fault(409);
        const d = rule(h, local(i.zone).day);
        const [prior] = await q<{ id: string; archived: boolean }>(
          "select id,archived from habit where owner=$1 and team_origin=$2 for update",
          [actor, h.id],
        );
        let hid: string;
        if (prior) {
          hid = prior.id;
          if (prior.archived) await toggleArchive(q, await owned(q, actor, hid), today);
          await q("update habit set shared=true where id=$1", [hid]);
        } else {
          const [history] = await q<{ first: string | null }>(
            "select min(day) first from friend_log where hid=$1 and uid=$2 and day<=$3",
            [h.id, actor, today],
          );
          const first = history.first ?? today;
          hid = await create(q, actor, { ...h, ...rule(h, first), reminder: null }, first, undefined, h.id);
          // Carry over only this person's check-ins and the rules that governed those dates.
          await q(
            "insert into schedule(hid,since,days,goal) select $1,since,days,goal from schedule where hid=$2 and since>$3 and since<$4",
            [hid, h.id, first, today],
          );
          await q(
            "insert into schedule(hid,since,days,goal) values($1,$2,$3,$4) on conflict(hid,since) do update set days=excluded.days,goal=excluded.goal",
            [hid, today, d.days, d.goal],
          );
          await q(
            "insert into log(hid,day) select $1,day from friend_log where hid=$2 and uid=$3 and day<=$4 on conflict do nothing",
            [hid, h.id, actor, today],
          );
          await q(
            `insert into habit_pause(hid,since,until)
             select $1,greatest(since,$3),least(coalesce(until,$4),$4) from habit_pause
             where hid=$2 and since<$4 and coalesce(until,$4)>greatest(since,$3)`,
            [hid, h.id, first, today],
          );
          if (h.archiveUnknownBefore && h.archiveUnknownBefore > first)
            await q("update habit set archive_unknown_before=$2 where id=$1", [
              hid,
              h.archiveUnknownBefore <= today ? h.archiveUnknownBefore : today,
            ]);
        }
        await q("insert into member values($1,$2,$3,$4)", [i.tid, actor, hid, today]);
        await q("insert into event(actor,hid,kind) values($1,$2,'join')", [actor, hid]);
      }
      return {};
    }
    case "block":
    case "remove":
    case "unblock":
    case "profile": {
      const other = uid.parse(input.id);
      if (input.action === "unblock") {
        await q("delete from blocked where actor=$1 and target=$2", [actor, other]);
        return {};
      }
      if (input.action === "profile") {
        const [friend] = await q(
          `select p.zone from person p join relation r
           on r.a=least(p.id,$1::uuid) and r.b=greatest(p.id,$1::uuid)
           where p.id=$2 for share of r`,
          [actor, other],
        );
        if (!friend) throw new Fault(404);
        const day = local(friend.zone).day;
        return {
          profile: (await habits(q, other, true)).map((h) => ({
            id: h.id,
            name: h.name,
            icon: h.icon,
            ...stats(h, day),
          })),
        };
      }
      const removed = await q(
        "delete from relation where a=least($1::uuid,$2::uuid) and b=greatest($1::uuid,$2::uuid) returning a",
        [actor, other],
      );
      if (!removed.length) throw new Fault(404);
      await q("delete from event where kind='friend' and actor in ($1,$2) and recipient in ($1,$2)", [
        actor,
        other,
      ]);
      await detachPair(q, actor, other);
      if (input.action === "block")
        await q("insert into blocked values($1,$2) on conflict do nothing", [actor, other]);
      return {};
    }
    case "feed": {
      const before = z
        .string()
        .regex(/^\d{1,18}$/)
        .nullable()
        .parse(input.before ?? null);
      return {
        feed: await q(
          `select p.id,p.name,p.photo,e.id::text seq,e.kind,h.color,h.name habit,h.id "habitId",h.icon,e.at from event e
 join person p on e.actor=p.id join relation r on r.a=least(p.id,$1::uuid) and r.b=greatest(p.id,$1::uuid)
 left join habit h on h.id=e.hid and h.owner=p.id
 where ($2::bigint is null or e.id<$2) and (
   (${publicHabit}) or (h.shared and not h.archived and ${teamVisibleTo})
   or e.kind='friend' and e.recipient=$1
 )
 and (e.kind<>'shared' or e.at>=r.at)
 order by e.id desc limit 20`,
          [actor, before],
        ),
      };
    }
    default:
      throw new Fault();
  }
}
