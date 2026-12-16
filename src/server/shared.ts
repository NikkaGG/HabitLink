import { planned, type Habit, type Me, type Person } from "../lib/model";
import { Fault } from "./auth";
import type { Query } from "./db";

// A guest's team copy must never propagate to another circle of friends.
const originals = `h.shared and not h.archived and not exists (
  select 1 from member m join team t on t.id=m.tid where m.hid=h.id and t.host<>h.id
)`;
const friendship = `r.a=least(h.owner,$1::uuid) and r.b=greatest(h.owner,$1::uuid)`;

export async function homeHabits(q: Query, me: Me, today: string, own: Habit[]) {
  const visible = await q<
    Pick<Habit, "id" | "name" | "color" | "icon" | "versions" | "logs" | "created"> & {
      author: Person;
      copy: string | null;
      done: number;
      total: number;
    }
  >(
    `with authors as (
       select $1::uuid as uid, null::timestamptz as at
       union all select case when a=$1 then b else a end, at from relation where $1 in(a,b)
     )
     select h.id,h.name,h.icon,h.color,mine.hid as copy,
     json_build_object('id',p.id,'name',p.name,'photo',p.photo) author,
     greatest(least(h.created,$2),to_char(r.at at time zone $3,'YYYY-MM-DD')) created,
     case when mine.hid is null and h.owner<>$1 then
       (select json_agg(s order by since) from schedule s where s.hid=h.id) end versions,
     array(select day from friend_log where hid=h.id and uid=$1 order by day) logs,
     totals.n+1 as total, totals.hits+(exists(select 1 from log where hid=h.id and day=$2))::int as done
     from authors r join habit h on h.owner=r.uid join person p on p.id=h.owner
     left join team t on t.host=h.id
     left join member mine on mine.tid=t.id and mine.uid=$1
     cross join lateral (
       select count(*)::int n, count(coalesce(l.day,f.day))::int hits
       from relation pair
       left join member m on m.tid=t.id and m.uid=case when pair.a=h.owner then pair.b else pair.a end
       left join log l on l.hid=m.hid and l.day=$2
       left join friend_log f on m.hid is null and f.hid=h.id and f.day=$2
         and f.uid=case when pair.a=h.owner then pair.b else pair.a end
       where h.owner in(pair.a,pair.b)
     ) totals
     where ${originals} order by h.ord`,
    [me.id, today, me.zone],
  );
  const byId = new Map(own.map((h) => [h.id, h]));
  for (const { author, copy, done, total, ...card } of visible) {
    const existing = byId.get(copy ?? card.id);
    if (existing) {
      if (total > 1) existing.group = { done, total };
    } else if (!copy && author.id !== me.id) {
      own.push({
        ...card,
        sharedBy: author,
        group: { done, total },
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

export async function markFriend(q: Query, me: Me, today: string, id: string, day: string, value: boolean) {
  const [h] = await q<Pick<Habit, "created" | "versions">>(
    `select greatest(least(h.created,$3),to_char(r.at at time zone $4,'YYYY-MM-DD')) created,
      (select json_agg(s order by since) from schedule s where s.hid=h.id) versions
     from habit h join relation r on ${friendship}
     where h.id=$2 and ${originals}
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
