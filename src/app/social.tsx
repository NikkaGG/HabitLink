import { useEffect, useEffectEvent, useLayoutEffect, useState, useRef, useMemo } from "react";
import { ChevronDown, ChevronRight, Copy, Send, UserRoundPlus, Users, X, GraduationCap, CircleCheckBig } from "lucide-react";
import { add, type Activity, type Habit, local } from "../lib/model";
import type { Key } from "../lib/lang";
import { telegram } from "../lib/telegram";
import { Avatar, Glyph, Header, type Props } from "./views";
import { Picker, Confirm } from "./controls";
import { Back } from "./detail";
function InvitationLink({ t, enterInvite, busy }: Pick<Props, "t" | "enterInvite" | "busy">) {
  const [link, setLink] = useState("");
  const code = link
    .trim()
    .match(/^(?:https:\/\/t\.me\/[\w]+(?:\/[\w]+)?\?start(?:app)?=)?([\w-]{32})$/i)?.[1];
  return (
    <details className="pasteInvite inviteAccess">
      <summary>{t("haveInvite")}</summary>
      <input
        value={link}
        placeholder={t("pasteInvite")}
        aria-label={t("pasteInvite")}
        onChange={(e) => setLink(e.target.value)}
        autoCapitalize="none"
        spellCheck={false}
      />
      <button
        className="primary"
        type="button"
        disabled={!code || busy}
        onClick={() => {
          if (code) enterInvite?.(code);
        }}
      >
        {t("review")}
      </button>
    </details>
  );
}
export function Invite({
  s,
  t,
  back,
  send,
  busy,
  h,
  challenge,
  enterInvite,
}: Props & { h?: Habit; challenge: boolean }) {
  const open = useRef(true);
  useLayoutEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  function closeInvite() {
    open.current = false;
    back();
  }
  const [finish, set] = useState(add(s.today, 13)),
    [url, link] = useState(""),
    [copied, done] = useState(false);
  const dates = useMemo(() => {
    if (!challenge) return [];
    const format = new Intl.DateTimeFormat(s.me.lang, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    return Array.from({ length: 366 }, (_, index) => {
      const day = add(s.today, index);
      return [day, format.format(new Date(day))] as const;
    });
  }, [challenge, s.me.lang, s.today]);
  async function share() {
    if (url) {
      try {
        await navigator.clipboard.writeText(url);
        done(true);
      } catch {
        document.querySelector<HTMLInputElement>(".sharing input[readonly]")?.select();
      }
      return;
    }
    const data = (await send({ action: "invite", id: h?.id, finish: challenge ? finish : undefined }))?.link;
    if (!data || !open.current) return;
    const full = new URL(data, location.origin).href;
    link(full);
    const app = telegram();
    if (app?.initData && app.isVersionAtLeast("6.1")) {
      try {
        app.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(full)}`);
      } catch {
        /* The link and copy action remain available in unsupported clients. */
      }
    } else if (navigator.share) await navigator.share({ url: full }).catch(() => {});
    else
      try {
        await navigator.clipboard.writeText(full);
        done(true);
      } catch {
        done(false);
      }
  }
  return (
    <section className="sharing">
      <button
        type="button"
        aria-label={t("close")}
        className="cross"
        onClick={closeInvite}
      >
        <X />
      </button>
      <div className="art">
        <div className="orb">{h ? <Glyph n={h.icon} size={124} /> : <Users size={98} />}</div>
        <Avatar p={s.friends[1] || { id: "a", name: "", photo: "/woman.png" }} />
        <Avatar p={s.friends[0] || s.me} />
      </div>
      <small>{t("slogan")}</small>
      <h1>{h ? t("inviteTo") : t("invite")}</h1>
      <h2>{h?.name || process.env.NEXT_PUBLIC_NAME || "Tandem"}</h2>
      {challenge && (
        <div className="line">
          {t("finish")}
          <Picker t={t} label={t("finish")} value={finish} disabled={!!url} onChange={set} items={dates} />
        </div>
      )}
      <button type="button" className="primary" disabled={busy || (challenge && !finish)} onClick={share}>
        {url ? <Copy size={18} /> : <Send size={18} fill="currentColor" />}
        {copied ? t("copied") : url ? t("link") : t("invite")}
      </button>
      {url && (
        <>
          <input aria-label={t("link")} readOnly value={url} onFocus={(e) => e.target.select()} />
          <p>{t("noLink")}</p>
          <button
            className="row"
            type="button"
            onClick={() => {
              link("");
              done(false);
            }}
          >
            {t("newInvite")}
          </button>
        </>
      )}
      {!h && <InvitationLink t={t} busy={busy} enterInvite={enterInvite} />}
    </section>
  );
}
export function Accept({ s, t, send, back, token, busy, error }: Props & { token: string; error?: Key }) {
  const started = useRef(false);
  const [missing, set] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: one preview per invitation
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      send({ action: "preview", token }).then((d) => set(!d?.invitation));
    }
  }, []);
  const i = s.invitation;
  return (
    <section className="center">
      <Users size={80} />
      {error ? (
        <>
          <p role="alert">{t(error)}</p>
          {["offline", "retryLater", "unavailableService", "error"].includes(error) && (
            <button
              className="primary"
              type="button"
              disabled={busy}
              onClick={() => {
                set(false);
                send({ action: "preview", token }).then((d) => set(!d?.invitation));
              }}
            >
              {t("retry")}
            </button>
          )}
          <Back t={t} back={back} />
        </>
      ) : i ? (
        <>
          <small>{t("request")}</small>
          <h1>{i.name}</h1>
          {i.habit && (
            <>
              <h2>{i.habit}</h2>
              <p>{t("publicNote")}</p>
            </>
          )}
          {i.finish && (
            <p>
              {t("finish")} · {i.finish}
            </p>
          )}
          {(["accept", "decline"] as const).map((action) => (
            <button
              className="primary"
              key={action}
              type="button"
              disabled={busy}
              onClick={() => send({ action, token }, action === "accept" && !i.habit ? "friends" : "home")}
            >
              {t(action)}
            </button>
          ))}
        </>
      ) : missing ? (
        <>
          <p>{t("linkError")}</p>
          <Back t={t} back={back} />
        </>
      ) : (
        <span className="loader" />
      )}
    </section>
  );
}
// Refresh the visible social screen without interrupting navigation or form edits.
function useSocialRefresh(load: () => Promise<unknown>) {
  const latest = useEffectEvent(load);
  const pending = useRef(false);
  useEffect(() => {
    const refresh = async () => {
      if (pending.current || document.hidden) return;
      pending.current = true;
      try {
        await latest();
      } finally {
        pending.current = false;
      }
    };
    const app = telegram();
    refresh();
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    app?.onEvent("activated", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      app?.offEvent("activated", refresh);
    };
  }, []);
}
export function Friends({ s, t, go, busy, send }: Props) {
  useSocialRefresh(() => send({ action: "read" }));
  return (
    <>
      <Header s={s} t={t} title={t("friends")} />
      <button type="button" className="invite friendInvite" disabled={busy} onClick={() => go("invite", "")}>
        <UserRoundPlus size={21} aria-hidden />
        <span>{t("addFriend")}</span>
      </button>
      {!s.friends.length && <p className="friendEmpty">{t("nobody")}</p>}
      {s.friends.map((p) => (
        <button
          className="person friendRow"
          type="button"
          key={p.id}
          onClick={() => go("profile", p.id)}
          aria-label={p.name}
          aria-describedby={p.latestHabit ? p.id : undefined}
        >
          <Avatar p={p} />
          <span>
            <span>{p.name}</span>
            {p.latestHabit && (
              <span id={p.id} className="friendHabit">
                {t("visibleHabit")}: {p.latestHabit}
              </span>
            )}
          </span>
          <ChevronRight size={18} aria-hidden />
        </button>
      ))}
    </>
  );
}
export function Profile({ s, t, back, send, id, feedCache }: Props & { id: string }) {
  const p = s.friends.find((x) => x.id === id) ?? feedCache?.find((x) => x.id === id);
  const [profile, setProfile] = useState<Props["s"]["profile"]>();
  useSocialRefresh(async () => {
    const result = await send({ action: "profile", id });
    setProfile(result?.profile);
  });
  return (
    <section className="stack">
      <Back t={t} back={back} />
      {p && (
        <>
          <div className="person profilePhoto">
            <Avatar p={p} />
            <h2>{p.name}</h2>
          </div>
          {profile && !profile.length && <p>{t("noShared")}</p>}
          {profile?.map((h) => (
            <div key={h.id} className="person">
              <Glyph n={h.icon} />
              {h.name}
              <span>
                {h.percent}% · {t("streak")} {h.streak}
              </span>
            </div>
          ))}
          <details className="manageDisclosure">
            <summary>
              {t("manageFriend")}
              <ChevronDown size={17} aria-hidden />
            </summary>
            <div>
              {(["remove", "block"] as const).map((action) => (
                <Confirm t={t} key={action} label={t(action)} action={() => send({ action, id }, "friends")} />
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
export function Feed({ s, t, send, go, busy, presentation, feedCache }: Props & { presentation: boolean }) {
  const [list, set] = useState<Activity[]>(feedCache || []),
    [more, has] = useState(feedCache?.length === 20),
    fetching = useRef(false);
  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState(() => s.demo ? s.today : local(s.me.zone).day);
  const [failed, setFailed] = useState<"initial" | "more" | null>(null);
  async function load(initial = false) {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    const data = await send({ action: "feed", before: initial ? undefined : list.at(-1)?.seq });
    fetching.current = false;
    setLoading(false);
    if (data?.feed) {
      setFailed(null);
      has(data.feed.length === 20);
      set(initial ? data.feed : [...list, ...data.feed]);
    } else {
      setFailed(initial ? "initial" : "more");
    }
  }
  useSocialRefresh(async () => {
    setToday(s.demo ? s.today : local(s.me.zone).day);
    // Don't discard older pages while reading history.
    if (failed !== "more" && (list.length <= 20 || window.scrollY === 0)) await load(true);
  });
  const access = new Set(s.habits.filter((h) => !h.archived).map((h) => h.id));
  const yesterday = add(today, -1);
  const dateFormat = new Intl.DateTimeFormat(s.me.lang, { day: "numeric", month: "short", timeZone: "UTC" });
  const dateWithYear = new Intl.DateTimeFormat(s.me.lang, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <>
      <Header s={{ ...s, today }} t={t} title={t("activity")} />
      {failed && !loading && (
        <button type="button" className="row" onClick={() => load(failed === "initial")}>
          {t("retry")}
        </button>
      )}
      {!failed && !list.length && !loading && !busy && !more && (
        <div className="stack emptyFeed">
          <p>{t("none")}</p>
          {!s.friends.length && (
            <button type="button" className="row" onClick={() => go("friends")}>
              <UserRoundPlus size={19} aria-hidden />
              {t("addFriend")}
            </button>
          )}
        </div>
      )}
      {list.map((a, i) => {
        const when = local(s.me.zone, new Date(a.at));
        const head = i === 0 || local(s.me.zone, new Date(list[i - 1].at)).day !== when.day;
        const dateLabel =
          when.day === today
            ? t("today")
            : when.day === yesterday
              ? t("yesterday")
              : (when.day.slice(0, 4) === today.slice(0, 4) ? dateFormat : dateWithYear).format(new Date(when.day));
        const habitId = a.habitId && access.has(a.habitId) ? a.habitId : null;
        const habitIcon =
          a.icon === 6 && a.kind === "join" ? (
            <GraduationCap size={17} aria-hidden />
          ) : a.icon === 7 ? (
            <CircleCheckBig size={15} aria-hidden />
          ) : (
            <Glyph n={a.icon} size={16} />
          );
        return (
          <div key={a.seq}>
            {head && <small className="date">{dateLabel}</small>}
            <article className="person event eventEntry">
              <Avatar p={a} />
              <span>
                <button
                  type="button"
                  className="eventProfile"
                  aria-label={`${t("openProfile")}: ${a.name}`}
                  onClick={() => go("profile", a.id)}
                >
                  <strong>{a.name}</strong>
                </button>
                <span className={["first", "fortnight", "shared"].includes(a.kind) ? "desc long" : "desc"}>
                  {presentation && a.kind === "friend"
                    ? t("namedFriend").replace("{name}", () => s.me.name)
                    : t(a.kind as Key)}
                  {a.habit &&
                    (habitId ? (
                      <button
                        className={`activityHabit eventHabit c${a.color}`}
                        type="button"
                        aria-label={`${t("openHabit")}: ${a.habit}`}
                        onClick={() => go("detail", habitId)}
                      >
                        {habitIcon}
                        <span>{a.habit}</span>
                        <ChevronRight size={13} aria-hidden />
                      </button>
                    ) : (
                      <span className={`activityHabit c${a.color}`}>
                        {habitIcon} {a.habit}
                      </span>
                    ))}
                </span>
              </span>
              <time dateTime={new Date(a.at).toISOString()}>{when.time}</time>
            </article>
          </div>
        );
      })}
      {more && !failed && (
        <button type="button" disabled={busy || loading} className="row" onClick={() => load()}>
          {t("more")}
        </button>
      )}
    </>
  );
}
