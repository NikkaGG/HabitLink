import { Clock, Picker, Confirm } from "./controls";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Trophy, Users, CircleCheck, Circle, ChevronDown } from "lucide-react";
import { add, all, planned, rule, stats, weekday, type Habit } from "../lib/model";
import { daysOf } from "../lib/lang";
import { Avatar, Card, type Props } from "./views";
import { telegram } from "../lib/telegram";
export function Back({ t, go, to = "home" }: Pick<Props, "go" | "t"> & { to?: string }) {
  return (
    <button type="button" className="back" onClick={() => go(to)}>
      <ChevronLeft />
      {t("back")}
    </button>
  );
}
function TodayGroup({ s, h, t }: Pick<Props, "s" | "t"> & { h: Habit }) {
  const [expanded, setExpanded] = useState(false);
  if (!h.group) return null;
  const members = new Map(h.participants?.map((member) => [member.id, member.done]));
  const rows = [
    { person: s.me, done: h.logs.includes(s.today) },
    ...s.friends
      .filter((friend) => members.has(friend.id))
      .map((friend) => ({ person: friend, done: members.get(friend.id) })),
  ];
  const otherCount = h.group.total - rows.length;
  const otherDone = h.group.done - rows.filter((row) => row.done).length;
  return (
    <section className="progressList" aria-label={t("today")} aria-live="polite">
      <div className="progressHead">
        <strong>{t("today")}</strong>
        <span>
          {t("together")} {h.group.done}/{h.group.total}
        </span>
      </div>
      {rows.slice(0, expanded ? rows.length : 3).map(({ person, done }) => (
        <div className="progressMember" key={person.id} data-done={!!done}>
          <Avatar p={person} />
          <strong>{person.id === s.me.id ? t("you") : person.name}</strong>
          <span>
            {done ? <CircleCheck size={17} aria-hidden /> : <Circle size={16} aria-hidden />}
            {t(done ? "checkedToday" : "notYet")}
          </span>
        </div>
      ))}
      {rows.length > 3 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {t(expanded ? "lessPeople" : "showPeople")} <ChevronDown size={16} aria-hidden />
        </button>
      )}
      {otherCount > 0 && (
        <div className="progressHead">
          <span>{t("others")}</span>
          <span>
            {otherDone}/{otherCount}
          </span>
        </div>
      )}
    </section>
  );
}
export function Detail(props: Props & { h: Habit }) {
  const { s, t, h, go, send, busy } = props;
  const [month, change] = useState(`${s.today.slice(0, 7)}-01`);
  const next = `${add(month, 32).slice(0, 7)}-01`;
  const prev = `${add(month, -1).slice(0, 7)}-01`;
  const result = stats(h, s.today);
  const end = h.finish || s.today;
  const count = h.logs.filter((d) => d >= (h.joined || h.created) && d <= end).length;
  const pending = h.versions.find((v) => v.since > s.today);
  return (
    <div className="stack">
      <Back {...props} />
      <section className="grid">
        <Card
          {...props}
          h={h}
          mark={
            h.archived
              ? undefined
              : () => send({ action: "mark", id: h.id, day: s.today, value: !h.logs.includes(s.today) })
          }
        />
      </section>
      {h.group && <TodayGroup s={s} h={h} t={t} />}
      <div className="metrics">
        {(["streak", "best", "rate"] as const).map((k, i) => (
          <div key={k}>
            <b>{[result.streak, result.best, `${result.percent}%`][i]}</b>
            {t(k)} {i !== 2 && !!rule(h, s.today).goal && t("weeks")}
          </div>
        ))}
      </div>
      {pending && (
        <small>
          {t("scheduleLater")} {pending.since}
        </small>
      )}
      <section className="calendar">
        <small>{t("history")}</small>
        <div className="line">
          <button
            type="button"
            className="round"
            disabled={month <= `${h.created.slice(0, 7)}-01`}
            aria-label={t("previous")}
            onClick={() => change(prev)}
          >
            <ChevronLeft />
          </button>
          {new Date(month).toLocaleDateString(s.me.lang, { month: "long", year: "numeric", timeZone: "UTC" })}
          <button
            type="button"
            className="round"
            disabled={next > s.today}
            aria-label={t("next")}
            onClick={() => change(next)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="week">
          {daysOf(s.me.lang === "ru").map((d) => (
            <small key={d}>{d}</small>
          ))}
          {all.slice(0, weekday(month)).map((i) => (
            <span key={i} />
          ))}
          {Array.from({ length: Number(add(next, -1).slice(-2)) }, (_, i) => add(month, i)).map((day) => (
            <button
              type="button"
              key={day}
              className={day === s.today ? "current" : ""}
              aria-label={day}
              aria-pressed={h.logs.includes(day)}
              disabled={busy || props.marking?.has(h.id) || h.archived || day > s.today || !planned(h, day)}
              onClick={() => send({ action: "mark", id: h.id, day, value: !h.logs.includes(day) })}
            >
              {+day.slice(-2)}
            </button>
          ))}
        </div>
      </section>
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
        <>
          <button type="button" className="primary" onClick={() => go("edit")}>
            {t("edit")}
          </button>
          {h.shared ? (
            !h.guest &&
            end >= s.today && (
              <>
                <button type="button" className="row" onClick={() => go("invite")}>
                  <Users />
                  {t("invite")}
                </button>
                {!h.joined && (
                  <button type="button" className="row" onClick={() => go("challenge")}>
                    <Trophy />
                    {t("challenge")}
                  </button>
                )}
              </>
            )
          ) : (
            <p>{t("private")}</p>
          )}
        </>
      )}
      {!h.sharedBy &&
        (h.joined ? (
          <Confirm
            t={t}
            danger={false}
            label={t("archive")}
            action={() => send({ action: "archive", id: h.id }, "home")}
          />
        ) : (
          <button type="button" className="row" onClick={() => send({ action: "archive", id: h.id }, "home")}>
            {t(h.archived ? "restore" : "archive")}
          </button>
        ))}
      {!h.sharedBy && (
        <Confirm t={t} label={t("del")} action={() => send({ action: "delete", id: h.id }, "home")} />
      )}
    </div>
  );
}
export function Settings({ s, t, send, go, busy }: Props) {
  const [m, set] = useState(s.me),
    [denied, warn] = useState(false);
  const zones = Array.from(new Set([m.zone, "UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])]));
  const toggle = () => {
    const app = telegram();
    const update = (notify: boolean) => {
      warn(!notify && !m.notify);
      set({ ...m, notify });
    };
    if (m.notify || s.demo) return update(!m.notify);
    if (app?.isVersionAtLeast("6.9")) app.requestWriteAccess(update);
    else update(false);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send({ ...m, action: "settings" }, "home");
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
      <button type="submit" className="primary" disabled={busy}>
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
      <button type="button" className="row" onClick={() => send({ action: "logout" })}>
        {t("logout")}
      </button>
      <Confirm t={t} label={t("erase")} action={() => send({ action: "deleteAccount" })} />
    </form>
  );
}
