export const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
export type Person = { id: string; name: string; photo: string | null };
export type Me = Person & {
  zone: string;
  lang: "ru" | "en";
  onboard: boolean;
  notify: boolean;
  quietstart: string;
  quietend: string;
};
export type Schedule = { since: string; days: number[]; goal: number };
export type Draft = {
  name: string;
  icon: number;
  color: number;
  shared: boolean;
  reminder: string | null;
  days: number[];
  goal: number;
};
export type Peer = Person & { count: number };
export type Habit = Omit<Draft, "days" | "goal"> & {
  id: string;
  created: string;
  archived: boolean;
  logs: string[];
  versions: Schedule[];
  peers: Peer[];
  finish: string | null;
  joined: string | null;
  guest: boolean;
  sharedBy?: Person;
  group?: { done: number; total: number };
  // Only participants whose identity is visible to the signed-in user.
  participants?: { id: string; done: boolean }[];
};
export type Activity = Person & {
  seq: string;
  color: number;
  kind: string;
  habit: string | null;
  habitId?: string | null;
  icon: number;
  at: string;
};
export type State = {
  me: Me;
  today: string;
  habits: Habit[];
  friends: (Person & { latestHabit?: string | null })[];
  blocked: Person[];
  badges: { kind: string; earned: string }[];
  demo: boolean;
  link?: string;
  invitation?: { name: string; habit: string | null; finish: string | null };
  feed?: Activity[];
  profile?: { id: string; name: string; icon: number; streak: number; percent: number }[];
};
export const all = [0, 1, 2, 3, 4, 5, 6];
export function local(zone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return { day: [get("year"), get("month"), get("day")].join("-"), time: `${get("hour")}:${get("minute")}` };
}
export function add(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}
export const weekday = (day: string) => (new Date(day).getUTCDay() + 6) % 7;
export const monday = (day: string) => add(day, -weekday(day));
export function rule(h: Pick<Habit, "versions">, day: string) {
  return h.versions.findLast((v) => v.since <= day) ?? h.versions[0];
}
export function planned(h: Pick<Habit, "created" | "versions">, day: string) {
  const s = rule(h, day);
  return day >= h.created && (s.goal > 0 || s.days.includes(weekday(day)));
}
export function stats(h: Pick<Habit, "created" | "logs" | "versions">, today: string) {
  let streak = 0,
    best = 0,
    done = 0,
    total = 0;
  const logs = new Set(h.logs);
  for (let d = h.created; d <= today; ) {
    const s = rule(h, d);
    if (!planned(h, d)) {
      d = add(d, 1);
      continue;
    }
    const end = s.goal ? add(monday(d), 6) : d;
    let hits = 0,
      slots = 0;
    while (d <= end) {
      if (d <= today && logs.has(d)) hits++;
      slots++;
      d = add(d, 1);
    }
    const need = Math.min(s.goal || 1, slots);
    const future = Math.max(0, (Date.parse(end) - Date.parse(today)) / 86400000);
    total += Math.min(need, slots - future);
    done += Math.min(hits, need);
    if (hits >= need) {
      streak++;
      best = Math.max(best, streak);
    } else if (end < today) streak = 0;
  }
  return { streak, best, percent: total ? Math.round((done / total) * 100) : 0 };
}
