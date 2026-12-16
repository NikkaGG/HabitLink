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
export type HabitPause = { since: string; until: string | null };
export type HabitHistory = {
  archived?: boolean;
  pauses?: HabitPause[];
  archiveUnknownBefore?: string | null;
};
export type Habit = HabitHistory &
  Omit<Draft, "days" | "goal"> & {
    id: string;
    created: string;
    archived: boolean;
    logs: string[];
    versions: Schedule[];
    peers: Peer[];
    finish: string | null;
    joined: string | null;
    guest: boolean;
    teamCopy?: boolean;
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
export function legacyArchive(h: HabitHistory) {
  return !!h.archived && !h.pauses?.some((pause) => !pause.until);
}
export function unknownArchiveDay(h: HabitHistory, day: string) {
  return legacyArchive(h) || !!(h.archiveUnknownBefore && day < h.archiveUnknownBefore);
}
export function pausedDay(h: HabitHistory, day: string) {
  return !!h.pauses?.some(({ since, until }) => since <= day && (!until || day < until));
}
type HabitSchedule = Pick<Habit, "created" | "versions"> & HabitHistory;
type LoggedHabit = HabitSchedule & Pick<Habit, "logs">;
function inSchedule(h: HabitSchedule, day: string) {
  const s = rule(h, day);
  return day >= h.created && (s.goal > 0 || s.days.includes(weekday(day)));
}
export function planned(h: HabitSchedule, day: string) {
  return inSchedule(h, day) && !unknownArchiveDay(h, day) && !pausedDay(h, day);
}
// A check already recorded on the archive day is still a real active day.
function countedDay(h: HabitSchedule, day: string, logs: ReadonlySet<string>) {
  return inSchedule(h, day) && !unknownArchiveDay(h, day) && (!pausedDay(h, day) || logs.has(day));
}
function period(
  h: HabitSchedule,
  start: string,
  end: string,
  today: string,
  target: number,
  logs: ReadonlySet<string>,
) {
  let active = 0,
    elapsed = 0,
    hits = 0;
  for (let day = start; day <= end; day = add(day, 1)) {
    if (!countedDay(h, day, logs)) continue;
    active++;
    if (day <= today) {
      elapsed++;
      hits += Number(logs.has(day));
    }
  }
  const goal = Math.min(target, active);
  return { goal, done: Math.min(hits, goal), expected: Math.min(elapsed, goal) };
}
export function weeklyProgress(h: LoggedHabit, today: string) {
  const { goal } = rule(h, today);
  if (!goal) return null;
  const start = monday(today);
  const result = period(h, start, add(start, 6), today, goal, new Set(h.logs));
  return result.goal ? { done: result.done, goal: result.goal } : null;
}
export function stats(h: LoggedHabit, today: string) {
  let streak = 0,
    best = 0,
    done = 0,
    total = 0;
  const logs = new Set(h.logs);
  const start =
    h.archiveUnknownBefore && h.archiveUnknownBefore > h.created ? h.archiveUnknownBefore : h.created;
  if (legacyArchive(h)) return { streak: 0, best: 0, percent: 0 };
  for (let d = start; d <= today; ) {
    const s = rule(h, d);
    const end = s.goal ? add(monday(d), 6) : d;
    const result = period(h, d, end, today, s.goal || 1, logs);
    d = add(end, 1);
    if (!result.goal) continue;
    total += result.expected;
    done += result.done;
    if (result.done >= result.goal) {
      streak++;
      best = Math.max(best, streak);
    } else if (end < today) streak = 0;
  }
  return { streak, best, percent: total ? Math.round((done / total) * 100) : 0 };
}
