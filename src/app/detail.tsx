import { Clock, Picker, Confirm } from "./controls";
import { useId, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Circle, HelpCircle, Minus, Pause, Pencil, Trophy, Users } from "lucide-react";
import {
  add,
  all,
  legacyArchive,
  planned,
  rule,
  stats,
  timePattern,
  weekday,
  type Habit,
} from "../lib/model";
import { calendarDayState, weekTowardGoal, type CalendarDayState } from "../lib/habitCalendar";
import { daysOf } from "../lib/lang";
import { Avatar, Glyph, TodayGroup, type Props } from "./views";
import { telegram } from "../lib/telegram";
export function Back({ t, back }: Pick<Props, "back" | "t">) {
  return (
    <button type="button" className="back" onClick={back}>
      <ChevronLeft />
      {t("back")}
    </button>
  );
}
const calendarStatus = {
  done: "checkedToday",
  open: "notYet",
  missed: "calendarMissed",
  off: "calendarOff",
  future: "calendarFuture",
  paused: "calendarPaused",
  unknown: "calendarUnknown",
} as const;

function DayMark({ state }: { state: CalendarDayState }) {
  if (state === "done") return <Check size={12} strokeWidth={3} aria-hidden />;
  if (state === "open") return <Circle size={6} strokeWidth={2.5} aria-hidden />;
  if (state === "missed") return <span className="calendarDot" aria-hidden />;
  if (state === "paused") return <Pause size={11} aria-hidden />;
  if (state === "unknown") return <HelpCircle size={11} aria-hidden />;
  if (state === "off") return <Minus size={10} aria-hidden />;
  return null;
}

export function Detail(props: Props & { h: Habit }) {
  const { s, t, h, go, send, busy } = props;
  const [month, change] = useState(`${s.today.slice(0, 7)}-01`);
  const calendarId = useId();
  const next = `${add(month, 32).slice(0, 7)}-01`;
  const prev = `${add(month, -1).slice(0, 7)}-01`;
  const result = stats(h, s.today);
  const missingArchiveDate = legacyArchive(h);
  const end = h.finish || s.today;
  const count = h.logs.filter((d) => d >= (h.joined || h.created) && d <= end).length;
  const pending = h.versions.find((v) => v.since > s.today);
  const schedule = rule(h, s.today);
  const formatDay = new Intl.DateTimeFormat(s.me.lang, { dateStyle: "long", timeZone: "UTC" });
  const weekdays = daysOf(s.me.lang === "ru");
  const weekProgress = weekTowardGoal(h, s.today);
  const doneToday = h.logs.includes(s.today);
  const plannedToday = planned(h, s.today);
  const pendingMark = !!props.marking?.has(h.id);
  const locked = busy || pendingMark;
  const mark = (day: string) => {
    if (!locked) send({ action: "mark", id: h.id, day, value: !h.logs.includes(day) });
  };
  const showSchedule = schedule.goal
    ? `${schedule.goal} ${t("weekly")}`
    : schedule.days.length === 7
      ? t("daily")
      : schedule.days.map((i) => weekdays[i]).join(", ");
  const monthDays = Array.from({ length: Number(add(next, -1).slice(-2)) }, (_, i) => {
    const day = add(month, i);
    return { day, state: calendarDayState(h, day, s.today) };
  });
  const legend = (["done", "missed", "open", "off", "paused", "unknown", "future"] as const).filter(
    (state) => state === "done" || monthDays.some((d) => d.state === state),
  );
  return (
    <div className="stack habitDetail">
      <Back {...props} />
      <section className={`habitHero c${h.color}`}>
        <div className="habitHeadline">
          <span className="habitGlyph">
            <Glyph n={h.icon} size={24} />
          </span>
          <div>
            <h1>{h.name}</h1>
            <p>{showSchedule}</p>
          </div>
        </div>
        {h.archived || !plannedToday ? (
          <p className="habitTodayNote">
            {h.archived ? t("archived") : t("notPlannedToday")}
          </p>
        ) : (
          <button
            type="button"
            className="habitToday"
            data-done={doneToday}
            aria-label={doneToday ? t("undoToday") : undefined}
            aria-disabled={locked || undefined}
            data-mark-pending={pendingMark || undefined}
            onClick={() => mark(s.today)}
          >
            {doneToday ? <Check size={17} aria-hidden /> : <Circle size={17} aria-hidden />}
            {t(doneToday ? "doneToday" : "markToday")}
          </button>
        )}
      </section>
      {h.group && <TodayGroup s={s} h={h} t={t} />}
      <section className="calendar habitHistory" aria-labelledby={calendarId}>
        <h2 id={calendarId}>{t("history")}</h2>
        {weekProgress && (
          <p className="habitWeekly">
            {t("goalThisWeek")} <strong>{weekProgress.done}/{weekProgress.goal}</strong>
            {weekProgress.done === weekProgress.goal && <Check size={14} aria-hidden />}
          </p>
        )}
        {pending && (
          <p className="habitScheduleNote">
            {t("scheduleLater")} {formatDay.format(new Date(pending.since))}
          </p>
        )}
        <div className="calendarMonth">
          <button
            type="button"
            className="round"
            disabled={month <= `${h.created.slice(0, 7)}-01`}
            aria-label={t("previous")}
            onClick={() => change(prev)}
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
          <strong aria-live="polite">
            {new Date(month).toLocaleDateString(s.me.lang, { month: "long", year: "numeric", timeZone: "UTC" })}
          </strong>
          <button
            type="button"
            className="round"
            disabled={next > s.today}
            aria-label={t("next")}
            onClick={() => change(next)}
          >
            <ChevronRight size={20} aria-hidden />
          </button>
        </div>
        <div className="calendarGrid">
          {weekdays.map((d) => (
            <small key={d}>{d}</small>
          ))}
          {all.slice(0, weekday(month)).map((i) => (
            <span key={i} aria-hidden />
          ))}
          {monthDays.map(({ day, state }) => (
            <button
              type="button"
              key={day}
              className={day === s.today ? "current" : ""}
              aria-current={day === s.today ? "date" : undefined}
              aria-label={`${formatDay.format(new Date(day))}: ${t(calendarStatus[state])}`}
              aria-pressed={state === "done"}
              data-day={state}
              disabled={h.archived || day > s.today || !planned(h, day)}
              aria-disabled={locked || undefined}
              onClick={() => mark(day)}
            >
              <span>{+day.slice(-2)}</span>
              <span className="calendarMark" aria-hidden>
                <DayMark state={state} />
              </span>
            </button>
          ))}
        </div>
        <ul className="calendarLegend" aria-label={t("calendarLegend")}>
          {legend.map((state) => (
            <li key={state}>
              <span className="calendarKey" data-day={state} aria-hidden>
                <DayMark state={state} />
              </span>
              {t(calendarStatus[state])}
            </li>
          ))}
        </ul>
        {!h.archived && <p className="calendarHint">{t("editCalendarMark")}</p>}
      </section>
      {missingArchiveDate ? (
        <p className="calendarHint">{t("legacyArchiveUnknown")}</p>
      ) : (
        <>
          {h.archiveUnknownBefore && (
            <p className="calendarHint">
              {t("archiveStatsSince")} {formatDay.format(new Date(h.archiveUnknownBefore))}
            </p>
          )}
          <div className="metrics habitMetrics">
            {(["streak", "best", "rateAllTime"] as const).map((k, i) => (
              <div key={k}>
                <b>{[result.streak, result.best, `${result.percent}%`][i]}</b>
                {t(k)} {i !== 2 && !!schedule.goal && t("weeks")}
              </div>
            ))}
          </div>
        </>
      )}
      {h.joined && (
        <>
          <small>
            {h.finish ? `${h.finish < s.today ? t("finished") : t("finish")} · ${h.finish}` : t("team")}
          </small>
          {[{ ...s.me, name: t("you"), count }, ...h.peers].map((p) => (
            <div className="person" key={p.id}>
              <Avatar p={p} />
              <strong>{p.name}</strong>
              <span>
                {p.count} {t("checks")}
              </span>
            </div>
          ))}
          <Confirm
            t={t}
            danger={false}
            label={t(h.guest ? "leave" : "end")}
            action={() => send({ action: "leave", id: h.id })}
          />
        </>
      )}
      {h.sharedBy && (
        <button type="button" className="person" onClick={() => go("profile", h.sharedBy?.id)}>
          <Avatar p={h.sharedBy} />
          <strong>{h.sharedBy.name}</strong>
          <ChevronRight size={18} />
        </button>
      )}
      {!h.sharedBy && !h.archived && (
        <div className="habitActions">
          <button type="button" className="row" onClick={() => go("edit")}>
            <Pencil size={20} aria-hidden />
            {t("edit")}
          </button>
          {h.shared ? (
            !h.guest &&
            end >= s.today && (
              <>
                <button type="button" className="row" onClick={() => go("invite")}>
                  <Users size={20} aria-hidden />
                  {t("invite")}
                </button>
                {!h.joined && (
                  <button type="button" className="row" onClick={() => go("challenge")}>
                    <Trophy size={20} aria-hidden />
                    {t("challenge")}
                  </button>
                )}
              </>
            )
          ) : (
            <p>{t(h.teamCopy ? "detachedTeamPrivate" : "private")}</p>
          )}
        </div>
      )}
      {!h.sharedBy && h.archived && (
        <button type="button" className="row" onClick={() => send({ action: "archive", id: h.id }, "home")}>
          {t("restore")}
        </button>
      )}
      {!h.sharedBy && (
        <details className="manageDisclosure">
          <summary>
            {t("manageHabit")}
            <ChevronDown size={17} aria-hidden />
          </summary>
          <div>
            {!h.archived &&
              (h.joined ? (
                <Confirm
                  t={t}
                  danger={false}
                  label={t("archive")}
                  action={() => send({ action: "archive", id: h.id }, "home")}
                />
              ) : (
                <button
                  type="button"
                  className="row"
                  onClick={() => send({ action: "archive", id: h.id }, "home")}
                >
                  {t("archive")}
                </button>
              ))}
            <Confirm t={t} label={t("del")} action={() => send({ action: "delete", id: h.id }, "home")} />
          </div>
        </details>
      )}
    </div>
  );
}
export function Settings({ s, t, send, go, busy }: Props) {
  const [m, set] = useState(s.me),
    [denied, warn] = useState(false);
  const validTimes = timePattern.test(m.quietstart) && timePattern.test(m.quietend);
  const zones = Array.from(new Set([m.zone, "UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])]));
  const toggle = () => {
    const app = telegram();
    const update = (notify: boolean) => {
      warn(!notify && !m.notify);
      set({
        ...m,
        notify,
        quietstart: timePattern.test(m.quietstart) ? m.quietstart : s.me.quietstart,
        quietend: timePattern.test(m.quietend) ? m.quietend : s.me.quietend,
      });
    };
    if (m.notify || s.demo) return update(!m.notify);
    if (app?.isVersionAtLeast("6.9")) app.requestWriteAccess(update);
    else update(false);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (validTimes) send({ ...m, action: "settings" }, "home");
      }}
    >
      <div className="person profilePhoto">
        <Avatar p={m} />
        <h2>{m.name}</h2>
        {s.demo && <small>{t("demo")}</small>}
      </div>
      <div className="line">
        {t("language")}
        <Picker
          t={t}
          label={t("language")}
          value={m.lang}
          items={[
            ["en", "English"],
            ["ru", "Русский"],
          ]}
          onChange={(v) => set({ ...m, lang: v === "ru" ? "ru" : "en" })}
        />
      </div>
      <div className="line">
        {t("zone")}
        <Picker
          t={t}
          label={t("zone")}
          value={m.zone}
          items={zones.map((z) => [z, z.replaceAll("_", " ")])}
          onChange={(zone) => set({ ...m, zone })}
        />
      </div>
      <label>
        {t("allow")}
        <input type="checkbox" checked={m.notify} onChange={toggle} />
      </label>
      {denied && <p role="alert">{t("denied")}</p>}
      {m.notify && (
        <>
          <small>{t("quiet")}</small>
          <div className="line">
            {t("from")}
            <Clock
              t={t}
              label={t("from")}
              value={m.quietstart}
              onChange={(quietstart) => set({ ...m, quietstart })}
            />
          </div>
          <div className="line">
            {t("until")}
            <Clock
              t={t}
              label={t("until")}
              value={m.quietend}
              onChange={(quietend) => set({ ...m, quietend })}
            />
          </div>
        </>
      )}
      <button type="submit" className="primary" disabled={busy || !validTimes}>
        {t("save")}
      </button>
      <small>{t("badges")}</small>
      {!s.badges.length && <p>{t("noBadges")}</p>}
      {s.badges.map((b) => (
        <div className="person" key={b.kind}>
          <Trophy />
          {t(b.kind === "first" ? "first" : "fortnight")}
          <span>{b.earned}</span>
        </div>
      ))}
      {s.habits.some((h) => h.archived) && <small>{t("archived")}</small>}
      {s.habits
        .filter((h) => h.archived)
        .map((h) => (
          <button type="button" className="row" key={h.id} onClick={() => go("detail", h.id)}>
            {h.name}
          </button>
        ))}
      {s.blocked.map((p) => (
        <button
          type="button"
          className="row"
          key={p.id}
          onClick={() => send({ action: "unblock", id: p.id })}
        >
          {t("unblock")} · {p.name}
        </button>
      ))}
      <Confirm t={t} label={t("erase")} action={() => send({ action: "deleteAccount" })} />
    </form>
  );
}
