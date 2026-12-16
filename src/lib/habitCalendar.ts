import {
  pausedDay,
  planned,
  rule,
  unknownArchiveDay,
  weeklyProgress,
  type Habit,
  type HabitHistory,
} from "./model";

type CalendarHabit = Pick<Habit, "created" | "versions" | "logs"> & HabitHistory;
export type CalendarDayState = "done" | "open" | "missed" | "off" | "future" | "paused" | "unknown";

export function calendarDayState(habit: CalendarHabit, day: string, today: string): CalendarDayState {
  if (habit.logs.includes(day)) return "done";
  if (day < habit.created) return "off";
  if (pausedDay(habit, day)) return "paused";
  if (day <= today && unknownArchiveDay(habit, day)) return "unknown";
  if (!planned(habit, day)) return "off";
  if (day > today) return "future";
  // A weekly goal does not make any one day compulsory.
  return day === today || rule(habit, day).goal ? "open" : "missed";
}

export function weekTowardGoal(habit: CalendarHabit, today: string) {
  return weeklyProgress(habit, today);
}
