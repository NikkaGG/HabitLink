import { add, all } from "../lib/model";
import { create } from "./habits";
import type { Query } from "./db";
export async function seed(q: Query, uid: string, key: string, today: string) {
  const social = key === "social" || key === "gym";
  const homeReference = key === "social" || key === "custom";
  const names = ["Michael Johnson", "Jessica Brown", "Jacob Smith", "Nicholas Kingston", "Sarah Miller"];
  const ids: string[] = [];
  for (const [i, name] of names.slice(0, homeReference ? 2 : names.length).entries()) {
    const [friend] = await q(
      "insert into person(telegram,name,zone,photo,onboard) values($1,$2,$3,$4,true) returning id",
      [uid + i, name, "UTC", `/${["boy", "woman", "man", "boy", "girl"][i]}.png`],
    );
    ids.push(friend.id);
    await q(
      "insert into relation(a,b,at) values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid),clock_timestamp())",
      [uid, friend.id],
    );
  }
  // The home references contain only the three/five configured habits.
  const activity = key === "feed" || key === "preview";
  for (const i of activity ? [4, 3, 2, 1, 0] : []) {
    const id = await create(
      q,
      ids[i],
      {
        name: ["Gym", "Learn French", "Daily Journaling", "Run", "Prepare for Harvard exam"][i],
        color: [4, 3, 0, 1, 2][i],
        icon: [0, 6, 7, 8, 6][i],
        days: all,
        shared: true,
        goal: 0,
        reminder: null,
      },
      add(today, -20),
    );
    await q("insert into event(actor,hid,kind,at,recipient) values($1,$2,$3,$4,$5)", [
      ids[i],
      i === 3 ? null : id,
      ["done", "join", "fortnight", "friend", "first"][i],
      `${today}T${["19:59", "14:42", "12:30", "11:15", "10:00"][i]}:00Z`,
      i === 3 ? uid : null,
    ]);
  }
  const titles = social
    ? [key === "gym" ? "Go to the gym" : "Team workout", "Wake up early", "Eat healthy"]
    : ["Eat healthy", "Digital detox", "Lock in", "Meditate", "No smoking"];
  for (const [i, name] of titles.entries()) {
    const people = (social ? [2, 1, 0] : [2, 1, 0, 0, 1])[i];
    const d = {
      name,
      icon: (social ? [0, 1, 2] : [2, 3, 4, 5, 9])[i],
      color: social ? (i ? 0 : 1) : i,
      days: !social && i === 3 ? [0, 2, 4, 6] : all,
      goal: (social ? [0, 0, 3] : [6, 0, 3, 0, 0])[i],
      shared: !homeReference || people > 0,
      reminder: null,
    };
    const id = await create(q, uid, d, add(today, -35));
    const n = (social ? [4, 4, 3] : [3, 2, 1, 3, 1])[i];
    let count = 0;
    for (let k = 1; count < n; k++) {
      const day = add(today, -k);
      if (!d.days.includes((new Date(day).getUTCDay() + 6) % 7)) continue;
      await q("insert into log(hid,day) values($1,$2)", [id, day]);
      count++;
    }
    if (key === "preview") {
      await q("insert into friend_log(hid,uid,day) values($1,$2,$3)", [id, ids[3], today]);
    }
    if (!people) continue;
    const [team] = await q("insert into team(host) values($1) returning id", [id]);
    await q("insert into member values($1,$2,$3,$4)", [team.id, uid, id, add(today, -14)]);
    for (let j = 0; j < people; j++) {
      const peer = ids[(i + j) % ids.length];
      const copy = await create(q, peer, d, today);
      await q("insert into member values($1,$2,$3,$4)", [team.id, peer, copy, today]);
      // A two-person team in the reference is hosted by the single visible friend.
      if (homeReference && people === 1) await q("update team set host=$1 where id=$2", [copy, team.id]);
      if (key === "preview" && j === 0) await q("insert into log(hid,day) values($1,$2)", [copy, today]);
    }
  }
}
