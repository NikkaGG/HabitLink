import type { Query } from "./db";

// The membership clause also covers pre-migration copies that are still attached.
export const isTeamCopy = `(h.team_origin is not null or exists (
 select 1 from member membership join team roster on roster.id=membership.tid
 where membership.hid=h.id and roster.host<>h.id
))`;
export const publicHabit = `h.shared and not h.archived and not ${isTeamCopy}`;

// A teammate who is already a friend may see check-ins for the current team.
export const teamVisibleTo = `exists (
 select 1 from member copy join member viewer on viewer.tid=copy.tid
 where copy.hid=h.id and viewer.uid=$1
)`;

export async function detachHabit(q: Query, id: string) {
  await q(
    `update habit h set team_origin=coalesce(h.team_origin,t.host),shared=false
     from member m join team t on m.tid=t.id
     where h.id=m.hid and m.hid<>t.host and (m.hid=$1 or t.host=$1)`,
    [id],
  );
}

export async function detachPair(q: Query, actor: string, other: string) {
  const affectedCopies = `select m.hid,t.host from member m join team t on m.tid=t.id
   join habit host on host.id=t.host
   where m.uid<>host.owner and m.uid in ($1,$2) and host.owner in ($1,$2)`;
  await q(
    `update habit h set team_origin=coalesce(h.team_origin,copies.host),shared=false
     from (${affectedCopies}) copies where h.id=copies.hid`,
    [actor, other],
  );
  await q(`delete from member where hid in (select copies.hid from (${affectedCopies}) copies)`, [
    actor,
    other,
  ]);
}
