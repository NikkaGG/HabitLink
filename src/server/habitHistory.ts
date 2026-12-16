import type { Habit } from "../lib/model";
import type { Query } from "./db";

// Callers hold the habit's row lock. Dates use the owner's profile time zone.
export async function toggleArchive(q: Query, habit: Habit, today: string) {
  if (habit.archived) {
    const closed = await q(
      "update habit_pause set until=greatest(since,$2) where hid=$1 and until is null returning since",
      [habit.id, today],
    );
    if (!closed.length) await q("update habit set archive_unknown_before=$2 where id=$1", [habit.id, today]);
  } else {
    await q(
      `insert into habit_pause(hid,since) select $1,greatest($2,max(until)) from habit_pause where hid=$1
       on conflict(hid,since) do update set until=null`,
      [habit.id, today],
    );
  }
  await q("update habit set archived=$2 where id=$1", [habit.id, !habit.archived]);
}

// Keep archive rules consistent wherever a visible owner habit is materialized.
export const historyFields = `h.archive_unknown_before "archiveUnknownBefore",
 coalesce((select json_agg(json_build_object('since',p.since,'until',p.until) order by p.since)
           from habit_pause p where p.hid=h.id and p.since is distinct from p.until),'[]'::json) pauses`;
