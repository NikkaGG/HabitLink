import { planned, type Habit, type Me, type Person } from "../lib/model";
import { Fault } from "./auth";
import type { Query } from "./db";
import { historyFields } from "./habitHistory";
import { publicHabit } from "./teamCopies";

const friendship = `r.a=least(h.owner,$1::uuid) and r.b=greatest(h.owner,$1::uuid)`;

export async function homeHabits(q: Query, me: Me, today: string, own: Habit[]) {
  const visible = await q<
    Pick<
      Habit,
      "id" | "name" | "color" | "icon" | "versions" | "logs" | "created" | "pauses" | "archiveUnknownBefore"
    > & {
      author: Person;
      copy: string | null;
      teaming: boolean;
      done: number;
      total: number;
      ownerDone: boolean;
      members: NonNullable<Habit["participants"]> | null;
    }
  >(
    `with authors as (
       select $1::uuid as uid, null::timestamptz as at
       union all select case when a=$1 then b else a end, at from relation where $1 in(a,b)
     )
     select h.id,h.name,h.icon,h.color,coalesce(mine.hid,personal.id) as copy,
     mine.hid is not null as teaming,
     ${historyFields},
     json_build_object('id',p.id,'name',p.name,'photo',p.photo) author,
     greatest(least(h.created,$2),to_char(r.at at time zone $3,'YYYY-MM-DD')) created,
     case when mine.hid is null and h.owner<>$1 then
       (select json_agg(s order by since) from schedule s where s.hid=h.id) end versions,
     array(select day from friend_log where hid=h.id and uid=$1 order by day) logs,
     totals.n+1 as total, totals.hits as done, totals.members,
     exists(select 1 from log where hid=h.id and day=$2) as "ownerDone"
     from authors r join habit h on h.owner=r.uid join person p on p.id=h.owner
     left join team t on t.host=h.id
     left join member mine on mine.tid=t.id and mine.uid=$1
     left join habit personal on personal.owner=$1 and personal.team_origin=h.id
     cross join lateral (
       select count(*)::int n, count(coalesce(l.day,f.day))::int hits,
          json_agg(json_build_object('id',u.uid,'done',coalesce(l.day,f.day) is not null) order by pair.at,u.uid)
            filter (where u.uid=$1 or exists (select 1 from relation known
              where known.a=least(u.uid,$1::uuid) and known.b=greatest(u.uid,$1::uuid))) members
       from relation pair
       cross join lateral (select case when pair.a=h.owner then pair.b else pair.a end uid) u
       left join member m on m.tid=t.id and m.uid=u.uid
       left join log l on l.hid=m.hid and l.day=$2
       left join friend_log f on m.hid is null and f.hid=h.id and f.day=$2
         and f.uid=u.uid
       where h.owner in(pair.a,pair.b)
     ) totals
     where ${publicHabit} order by h.ord`,
    [me.id, today, me.zone],
  );
  const byId = new Map(own.map((h) => [h.id, h]));
  for (const { author, copy, teaming, ownerDone, members, done, total, ...card } of visible) {
    const group = { done: done + Number(ownerDone), total };
    const participants = [{ id: author.id, done: ownerDone }, ...(members ?? [])];
    const existing = byId.get(copy ?? card.id);
    if (existing) {
      if ((!copy || teaming) && total > 1) Object.assign(existing, { group, participants });
    } else if (!copy && author.id !== me.id) {
      own.push({
        ...card,
        sharedBy: author,
        group,
        participants,
        shared: true,
        reminder: null,
        archived: false,
        peers: [],
        guest: false,
        joined: null,
        finish: null,
      });
    }
  }
  return own;
}

// PostgreSQL delivers these invalidations only after the write commits.
// A team copy counts against the original author's group.
export async function notifyProgress(q: Query, id: string, actor: string) {
  await q(
    `with author as (
       select h.owner from habit marked
       left join member m on m.hid=marked.id left join team t on t.id=m.tid
       join habit h on h.id=coalesce(t.host,marked.id)
       where marked.id=$1 and ${publicHabit}
     ), viewers as (
       select owner as uid from author
       union all select case when a=owner then b else a end
       from author join relation on owner in(a,b)
     )
     select pg_notify('habitlink_progress',uid::text) from viewers where uid<>$2`,
    [id, actor],
  );
}

export async function markFriend(q: Query, me: Me, today: string, id: string, day: string, value: boolean) {
  const [h] = await q<Pick<Habit, "created" | "versions" | "pauses" | "archiveUnknownBefore">>(
    `select greatest(least(h.created,$3),to_char(r.at at time zone $4,'YYYY-MM-DD')) created,
      (select json_agg(s order by since) from schedule s where s.hid=h.id) versions,
      ${historyFields}
     from habit h join relation r on ${friendship}
     where h.id=$2 and ${publicHabit}
       and not exists (select 1 from habit copy where copy.owner=$1 and copy.team_origin=h.id)
       and not exists (select 1 from member m join team t on t.id=m.tid where t.host=h.id and m.uid=$1)
     for share of h,r`,
    [me.id, id, today, me.zone],
  );
  if (!h) throw new Fault(404);
  if (day > today || !planned(h, day)) throw new Fault(400);
  await q(
    value
      ? "insert into friend_log(hid,uid,day) values($1,$2,$3) on conflict do nothing"
      : "delete from friend_log where hid=$1 and uid=$2 and day=$3",
    [id, me.id, day],
  );
}
