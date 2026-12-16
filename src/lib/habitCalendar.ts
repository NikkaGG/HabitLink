import { monday, planned, rule, type Habit } from "./model";

type CalendarHabit = Pick<Habit, "created" | "versions" | "logs">;
export type CalendarDayState = "done" | "open" | "missed" | "off" | "future";

export function calendarDayState(habit: CalendarHabit, day: string, today: string): CalendarDayState {
  if (habit.logs.includes(day)) return "done";
  if (!planned(habit, day)) return "off";
  if (day > today) return "future";
  // A weekly goal does not make any one day compulsory.
  return day === today || rule(habit, day).goal ? "open" : "missed";
}

export function weekTowardGoal(habit: CalendarHabit, today: string) {
  const { goal } = rule(habit, today);
  if (!goal) return null;
  const start = monday(today);
  const count = new Set(habit.logs.filter((day) => day >= start && day <= today && day >= habit.created)).size;
  return { done: Math.min(goal, count), goal };
}
