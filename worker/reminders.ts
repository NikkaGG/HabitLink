import { local, planned, monday, type Schedule } from "../src/lib/model";
import { transaction } from "../src/server/db";
import { link } from "../src/server/social";
import { sendMessage } from "../src/server/bot";
export function quiet(time: string, start: string, end: string) {
  return start <= end ? time >= start && time < end : time >= start || time < end;
}
type Candidate = {
  id: string;
  zone: string;
  reminder: string;
  quietstart: string;
  quietend: string;
  name: string;
  lang: string;
  telegram: string;
  owner: string;
  created: string;
  notify: boolean;
  archived: boolean;
  versions: Schedule[];
};
const select = `select h.id,h.created,h.owner,h.reminder,h.name,h.archived,p.zone,p.lang,p.notify,p.telegram,p.quietstart,p.quietend,
 (select json_agg(s order by since) from schedule s where hid=h.id) versions
 from habit h join person p on p.id=h.owner`;
function eligible(h: Candidate, now: Date) {
  const { day, time } = local(h.zone, now);
  return h.reminder &&
    h.notify &&
    !h.archived &&
    time >= h.reminder &&
    planned(h, day) &&
    !quiet(time, h.quietstart, h.quietend)
    ? day
    : null;
}
export async function tick(send = sendMessage, now = new Date()) {
  await transaction(async (q) => {
    await q("delete from throttle where until_at<now()");
    const list = await q<Candidate>(`${select} where p.notify and not h.archived and h.reminder is not null`);
    for (const h of list) {
      const day = eligible(h, now);
      if (day) await q("insert into job(hid,day) values($1,$2) on conflict do nothing", [h.id, day]);
    }
  });
  for (let n = 0; n < 60; n++) {
    const found = await transaction(async (q) => {
      const [job] = await q<{ hid: string; day: string; tries: number }>(
        "select hid,day,tries from job where state='pending' and due<=now() order by due limit 1 for update skip locked",
      );
      if (!job) return false;
      const [h] = await q<Candidate>(`${select} where h.id=$1 for update of h,p`, [job.hid]);
      const { day, hid, tries } = job;
      let state = "cancelled",
        delay = 0;
      if (h && eligible(h, now) === day) {
        const schedule = h.versions.findLast((s) => s.since <= day);
        const [logs] = await q<{ count: number; done: boolean }>(
          "select count(*)::int count, bool_or(day=$2) done from log where hid=$1 and day between $3 and $2",
          [hid, day, monday(day)],
        );
        if (!logs.done && (!schedule?.goal || logs.count < schedule.goal)) {
          const ru = h.lang === "ru";
          const result = await send(
            h.telegram,
            (ru ? "Напоминание · " : "Reminder · ") + h.name,
            ru ? "Открыть" : "Open",
            link(`h_${hid}`),
          ).catch(() => ({ ok: false, error_code: 500, parameters: undefined }));
          if (result.ok) state = "sent";
          else if ([400, 403].includes(result.error_code || 0)) {
            state = "denied";
            await q("update person set notify=false where id=$1", [h.owner]);
          } else {
            state = tries >= 3 ? "failed" : "pending";
            delay = Math.max(result.parameters?.retry_after || 0, 60 * 2 ** tries);
          }
        }
      }
      await q(
        "update job set state=$3,tries=tries+1,due=now()+$4::int*interval '1 second' where hid=$1 and day=$2",
        [hid, day, state, delay],
      );
      return true;
    });
    if (!found) break;
  }
}
