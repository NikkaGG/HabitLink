import {
  Ban,
  BookOpen,
  Carrot,
  Check,
  CircleCheck,
  Circle,
  ChevronDown,
  Droplets,
  Dumbbell,
  Flame,
  Flower2,
  Footprints,
  LockKeyhole,
  Moon,
  NotebookPen,
  Plus,
  Sunrise,
  Heart,
  Users,
  UserRoundPlus,
  X,
} from "lucide-react";
import { Clock, Picker, Sheet } from "./controls";
import Image from "next/image";
import { useMemo, useState } from "react";
import {
  all,
  add,
  rule,
  planned,
  stats,
  timePattern,
  type Person,
  type Habit,
  type State,
} from "../lib/model";
import { daysOf, type T } from "../lib/lang";
export const icons = [
  Dumbbell,
  Sunrise,
  Carrot,
  Moon,
  LockKeyhole,
  Flower2,
  BookOpen,
  NotebookPen,
  Footprints,
  Ban,
  Droplets,
  Heart,
];
// Filled silhouettes stay legible at both card and activity-row sizes.
const silhouettes: Record<number, string> = {
  1: "M1 18h22a1 1 0 0 1 0 2H1a1 1 0 0 1 0-2ZM6 16a6 6 0 0 1 12 0ZM11 5a1 1 0 0 1 2 0v2h-2ZM4 8a1 1 0 0 1 1.4-1.4L7 8.2 5.6 9.6ZM17 8.2l1.6-1.6A1 1 0 0 1 20 8l-1.6 1.6ZM1 14a1 1 0 0 1 1-1h2v2H2a1 1 0 0 1-1-1Zm19-1h2a1 1 0 0 1 0 2h-2Z",
  2: "M13 6q1-1 2 0-2-4 0-4 1-.5 2 3 2-5 4-3 1 1-2 4 5-1 3 1-1 1-4 1 2 3-1 5l-3 2-2-2-.8.7 1.7 2-9 5.8q-2.4 1-1.4-1.5l4-7 2 1.7.8-.9L7 11.6l2-3 2.5 2.2.8-.9L10 7.6Z",
  4: "M7 10V7a5 5 0 0 1 10 0v3q2 0 2 2v8q0 2-2 2H7q-2 0-2-2v-8q0-2 2-2Zm2 0h6V7a3 3 0 0 0-6 0Z",
  5: "M9.5 5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0ZM9 9q3-2 6 0l3 3 3-3a1.2 1.2 0 0 1 1.7 1.7l-4 4q-.7.6-1.7 0l-2-2v3l4 1q2 1 0 2l-6 2H11l-6-2q-2-1 0-2l4-1v-3l-2 2q-1 .6-1.7 0l-4-4A1.2 1.2 0 0 1 3 9l3 3Z",
  6: "M2 4q5-2 9 1v15q-4-3-9-1ZM22 4q-5-2-9 1v15q4-3 9-1Z",
};
export function Glyph({ n, size = 26 }: { n: number; size?: number }) {
  if (silhouettes[n])
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
        <path d={silhouettes[n]} fillRule="evenodd" />
      </svg>
    );
  if (n === 0)
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 104 104" fill="currentColor">
        <rect x="0" y="31" width="12" height="42" rx="6" />
        <rect x="16" y="22" width="19" height="60" rx="9.5" />
        <rect x="40" y="44" width="24" height="16" />
        <rect x="69" y="22" width="19" height="60" rx="9.5" />
        <rect x="92" y="31" width="12" height="42" rx="6" />
      </svg>
    );
  const Icon = icons[n];
  return (
    <Icon aria-hidden size={size} fill={[3, 11].includes(n) ? "currentColor" : "none"} strokeWidth={2} />
  );
}
export function Avatar({ p }: { p: Person }) {
  const kind = !p.photo ? "avatarInitial" : p.photo.startsWith("/") ? "avatarSticker" : "avatarPhoto";
  return (
    <span className={`avatar ${kind}`} aria-hidden>
      {p.photo ? (
        <Image unoptimized width={80} height={80} alt="" src={p.photo} referrerPolicy="no-referrer" />
      ) : (
        p.name.slice(0, 1)
      )}
    </span>
  );
}
export function Faces({ people }: { people: Person[] }) {
  return (
    <span className="faces">
      {people.slice(0, 2).map((p) => (
        <Avatar key={p.id} p={p} />
      ))}
    </span>
  );
}
export type Props = {
  s: State;
  t: T;
  go: (view: string, id?: string) => void;
  back: () => void;
  send: (body: Record<string, unknown>, next?: string) => Promise<State | null | undefined>;
  busy: boolean;
  marking?: ReadonlySet<string>;
  feedCache?: State["feed"];
  enterInvite?: (token: string) => void;
};
export function Header({ s, t, title, plus }: { s: State; t: T; title: string; plus?: () => void }) {
  return (
    <header>
      <small>
        {new Date(s.today).toLocaleDateString(s.me.lang, {
          weekday: "short",
          month: "long",
          day: "numeric",
          timeZone: "UTC",
        })}
      </small>
      <h1>{title}</h1>
      {plus && (
        <button type="button" aria-label={t("add")} className="round" onClick={plus}>
          <Plus size={18} />
        </button>
      )}
    </header>
  );
}
type GroupProps = Pick<Props, "s" | "t"> & { h: Habit };
function visibleFriends(s: State, h: Habit) {
  const friends = new Map(s.friends.map((friend) => [friend.id, friend]));
  return (h.participants ?? []).flatMap(({ id, done }) => {
    const person = friends.get(id);
    return person ? [{ person, done }] : [];
  });
}

function CardFaces({ s, h, t, limit }: GroupProps & { limit: number }) {
  const friends = visibleFriends(s, h);
  if (!friends.length) return null;
  // Keep avatars in place unless some of the group would be hidden behind the counter.
  if (friends.length > limit) friends.sort((a, b) => Number(b.done) - Number(a.done));
  const shown = friends.slice(0, limit);
  const status = ({ person, done }: (typeof friends)[number]) =>
    `${person.name} — ${t(done ? "checkedToday" : "notYet")}`;
  return (
    <Sheet
      kind="faceStatus"
      t={t}
      label={`${t("team")} · ${h.name}`}
      description={shown.map(status).join(", ")}
      trigger={
        <>
          {shown.map((row) => (
            <span key={row.person.id} className="faceBadge" data-done={row.done} title={status(row)}>
              <Avatar p={row.person} />
              <span aria-hidden className="faceMark">
                {row.done && <Check size={11} strokeWidth={3.5} />}
              </span>
            </span>
          ))}
          {friends.length > limit && (
            <span className="faceMore">
              <span className="faceMoreRegular">+{friends.length - limit}</span>
              <span className="faceMoreSmall">+{friends.length - limit + 1}</span>
            </span>
          )}
        </>
      }
    >
      {() => <TodayGroup s={s} h={h} t={t} full />}
    </Sheet>
  );
}

export function TodayGroup({ s, h, t, full = false }: GroupProps & { full?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  if (!h.group) return null;
  const rows = [{ person: s.me, done: h.logs.includes(s.today) }, ...visibleFriends(s, h)];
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
      {rows.slice(0, full || expanded ? rows.length : 3).map(({ person, done }) => (
        <div className="progressMember" key={person.id} data-done={!!done}>
          <Avatar p={person} />
          <strong>{person.id === s.me.id ? t("you") : person.name}</strong>
          <span>
            {done ? <CircleCheck size={17} aria-hidden /> : <Circle size={16} aria-hidden />}
            {t(done ? "checkedToday" : "notYet")}
          </span>
        </div>
      ))}
      {!full && rows.length > 3 && (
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
export function Card({
  h,
  open,
  wide,
  mark,
  marking,
  s,
  t,
  busy,
}: { h: Habit; open?: () => void; wide?: boolean; mark?: () => void } & Pick<
  Props,
  "s" | "t" | "busy" | "marking"
>) {
  const r = rule(h, s.today),
    ok = h.logs.includes(s.today),
    count = h.logs.filter((x) => x >= add(s.today, -6) && x <= s.today).length;
  const { created, logs, versions, archived, pauses, archiveUnknownBefore } = h;
  const { today } = s;
  const { streak } = useMemo(
    () => stats({ created, logs, versions, archived, pauses, archiveUnknownBefore }, today),
    [created, logs, versions, archived, pauses, archiveUnknownBefore, today],
  );
  const pending = !!marking?.has(h.id);
  const progress = `${t("lastSeven")}: ${count}/7`;
  return (
    <article className={`card c${h.color}${h.group ? " groupCard" : ""}`}>
      <button type="button" className="cardMain" disabled={!open} onClick={open}>
        <Glyph n={h.icon} />
        <span className="space">
          {h.group && (
            <span className="groupLine">
              <Users size={14} aria-hidden />
              <span>
                <span className="groupTitle">{t("together")} </span>
                {h.group.done}/{h.group.total}
              </span>
            </span>
          )}
        </span>
        {h.sharedBy && <span className="sourceName">{h.sharedBy.name}</span>}
        <strong>{h.name}</strong>
        <span className="sub">
          {r.goal
            ? `${r.goal} ${t("weekly")}`
            : r.days.length === 7
              ? t("daily")
              : r.days.map((i) => daysOf(s.me.lang === "ru")[i]).join(", ")}
        </span>
        <span className="meter" role="img" aria-label={progress} title={progress}>
          {all.map((i) => (
            <i key={i} className={i < count ? "lit" : ""} />
          ))}
        </span>
      </button>
      {open && h.group ? (
        <CardFaces s={s} h={h} t={t} limit={wide ? 5 : 2} />
      ) : (
        <Faces people={h.sharedBy ? [h.sharedBy] : h.peers} />
      )}
      <button
        type="button"
        className="tick"
        aria-label={`${t("check")} ${h.name}`}
        disabled={!mark || !planned(h, s.today)}
        aria-disabled={busy || pending || undefined}
        aria-pressed={ok}
        data-mark-pending={pending || undefined}
        onClick={() => {
          if (!busy && !pending) mark?.();
        }}
      >
        <Check size={17} strokeWidth={2.5} aria-hidden />
      </button>
      {streak > 0 && (
        <span className="flame">
          <Flame size={14} />
          {streak}
        </span>
      )}
    </article>
  );
}
export function Home(props: Props) {
  const { s, t, send, go } = props;
  const active = s.habits.filter((h) => !h.archived);
  return (
    <>
      <Header s={s} t={t} title={t("home")} plus={() => go("add")} />
      <section className="grid">
        {active.map((h, index) => (
          <Card
            {...props}
            wide={index === 0}
            h={h}
            key={h.id}
            open={() => go("detail", h.id)}
            mark={() => send({ action: "mark", id: h.id, day: s.today, value: !h.logs.includes(s.today) })}
          />
        ))}
      </section>
      {!active.length && (
        <button type="button" className="primary" onClick={() => go("add")}>
          <Plus />
          {t("empty")}
        </button>
      )}
      <button type="button" className="invite" aria-label={t("invite")} onClick={() => go("invite", "")}>
        <UserRoundPlus size={22} aria-hidden />
        <span>{t("invite")}</span>
        <Faces people={s.friends} />
      </button>
    </>
  );
}
export function Editor({ h, s, t, send, back, busy }: Props & { h?: Habit }) {
  const [id] = useState(() => h?.id || crypto.randomUUID());
  const [name, setName] = useState(h?.name || ""),
    [color, setColor] = useState(h?.color ?? 1),
    [icon, setIcon] = useState(h?.icon ?? 0);
  const current = h?.versions.at(-1);
  const [mode, setMode] = useState<"daily" | "days" | "goal">(
    current?.goal ? "goal" : current && current.days.length !== all.length ? "days" : "daily",
  );
  const [goal, setGoal] = useState(current?.goal || 3);
  const [customDays, setDays] = useState(mode === "days" && current ? current.days : all.slice(0, 5));
  const days = mode === "days" ? customDays : all;
  const [shared, setShared] = useState(h?.shared || false),
    [time, setTime] = useState(h?.reminder || "");
  const validTime = !time || timePattern.test(time);
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !name.trim() || !days.length || !validTime) return;
        send(
          {
            action: h ? "edit" : "create",
            id,
            name,
            icon,
            color,
            days,
            goal: mode === "goal" ? goal : 0,
            shared,
            reminder: time || null,
          },
          h ? "detail" : "home",
        );
      }}
    >
      <div className="line">
        <h2>{t(h ? "edit" : "add")}</h2>
        <button
          type="button"
          className="round"
          aria-label={t("close")}
          onClick={back}
        >
          <X />
        </button>
      </div>
      <input
        required
        maxLength={60}
        aria-label={t("name")}
        placeholder={t("name")}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <fieldset disabled={!!h?.finish}>
        <legend>{t("schedule")}</legend>
        <Picker
          t={t}
          label={t("schedule")}
          value={mode}
          items={[
            ["daily", t("daily")],
            ["days", t("days")],
            ["goal", t("target")],
          ]}
          onChange={(v) => {
            if (v === "daily" || v === "days" || v === "goal") setMode(v);
          }}
        />
        {mode === "goal" && (
          <Picker
            t={t}
            label={t("target")}
            value={String(goal)}
            items={all.map((i) => [String(i + 1), `${i + 1} ${t("weekly")}`])}
            onChange={(v) => setGoal(Number(v))}
          />
        )}
        {mode === "days" && (
          <div className="week">
            {daysOf(s.me.lang === "ru").map((d, i) => (
              <button
                type="button"
                key={d}
                aria-pressed={days.includes(i)}
                onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort())}
              >
                {d}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      {h && <p>{t("change")}</p>}
      <details className="editorAppearance">
        <summary>
          <span>{t("appearance")}</span>
          <span className={`editorSwatch c${color}`} aria-hidden>
            <Glyph n={icon} size={17} />
          </span>
          <ChevronDown size={17} aria-hidden />
        </summary>
        <div className="editorAppearanceFields">
          <fieldset>
            <legend>{t("icon")}</legend>
            <div className={`icons c${color}`}>
              {icons.map((Icon, i) => (
                <button
                  type="button"
                  key={Icon.displayName || String(i)}
                  aria-label={`${t("icon")} ${i + 1}`}
                  aria-pressed={icon === i}
                  onClick={() => setIcon(i)}
                >
                  <Glyph n={i} />
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t("color")}</legend>
            <div className="colors">
              {[0, 1, 2, 3, 4].map((i) => (
                <button
                  type="button"
                  key={i}
                  aria-label={`${t("color")} ${i + 1}`}
                  className={`c${i}`}
                  aria-pressed={color === i}
                  onClick={() => setColor(i)}
                >
                  {color === i && <Check />}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </details>
      {(!h?.teamCopy || h.guest) && (
        <label>
          {t(h?.guest ? "teamParticipation" : "share")}
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
        </label>
      )}
      <div className="line">
        {t("remind")}
        <Clock t={t} label={t("remind")} optional value={time} onChange={setTime} />
      </div>
      {time && validTime && !s.me.notify && <p>{t("enable")}</p>}
      <button className="primary" type="submit" disabled={busy || !name.trim() || !days.length || !validTime}>
        {t(h ? "save" : "createHabit")}
      </button>
    </form>
  );
}
