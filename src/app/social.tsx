import { useEffect, useEffectEvent, useState, useRef, useMemo } from "react";
import { ChevronRight, Copy, Send, Users, X, GraduationCap, CircleCheckBig } from "lucide-react";
import { add, type Activity, type Habit, local } from "../lib/model";
import type { Key } from "../lib/lang";
import { telegram } from "../lib/telegram";
import { Avatar, Glyph, Header, type Props } from "./views";
import { Picker, Confirm } from "./controls";
import { Back } from "./detail";
export function Invite({ s, t, go, send, busy, h, challenge }: Props & { h?: Habit; challenge: boolean }) {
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
    if (!data) return;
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
        onClick={() => go(h ? "detail" : "home")}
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
    </section>
  );
}
export function Accept({ s, t, send, go, token, busy, error }: Props & { token: string; error?: Key }) {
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
          <Back t={t} go={go} />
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
          <Back t={t} go={go} />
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
export function Friends({ s, t, go, enterInvite, busy, send }: Props) {
  useSocialRefresh(() => send({ action: "read" }));
  const [link, setLink] = useState("");
  const code = link
    .trim()
    .match(/^(?:https:\/\/t\.me\/[\w]+(?:\/[\w]+)?\?start(?:app)?=)?([\w-]{32})$/i)?.[1];
  return (
    <>
      <Header s={s} t={t} title={t("friends")} />
      {!s.friends.length && <p>{t("nobody")}</p>}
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
                {p.latestHabit}
              </span>
            )}
          </span>
          <ChevronRight size={18} aria-hidden />
        </button>
      ))}
      <button type="button" className="invite" disabled={busy} onClick={() => go("invite", "")}>
        {t("invite")}
      </button>
      <details className="pasteInvite">
        <summary>{t("joinLink")}</summary>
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
    </>
  );
}
export function Profile({ s, t, go, send, id, feedCache }: Props & { id: string }) {
  const p = s.friends.find((x) => x.id === id) ?? feedCache?.find((x) => x.id === id);
  const [profile, setProfile] = useState<Props["s"]["profile"]>();
  useSocialRefresh(async () => {
    const result = await send({ action: "profile", id });
    setProfile(result?.profile);
  });
  return (
    <section className="stack">
      <Back t={t} go={go} to="friends" />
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
          {(["remove", "block"] as const).map((action) => (
            <Confirm t={t} key={action} label={t(action)} action={() => send({ action, id }, "friends")} />
          ))}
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
  const [failed, setFailed] = useState(false);
  async function load(initial = false) {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    const data = await send({ action: "feed", before: initial ? undefined : list.at(-1)?.seq });
    fetching.current = false;
    setLoading(false);
    setFailed(!data?.feed);
    if (data?.feed) {
      has(data.feed.length === 20);
      set(initial ? data.feed : [...list, ...data.feed]);
    } else if (initial) set([]);
  }
  useSocialRefresh(async () => {
    // Don't discard older pages while reading history.
    if (list.length <= 20 || window.scrollY === 0) await load(true);
  });
  return (
    <>
      <Header s={s} t={t} title={t("activity")} />
      {failed && !loading && (
        <button type="button" className="row" onClick={() => load(list.length === 0)}>
          {t("retry")}
        </button>
      )}
      {!failed && !list.length && !loading && !busy && !more && <p>{t("none")}</p>}
      {list.map((a, i) => {
        const when = local(s.me.zone, new Date(a.at));
        const head = i === 0 || local(s.me.zone, new Date(list[i - 1].at)).day !== when.day;
        return (
          <div key={a.seq}>
            {head && <small className="date">{when.day === s.today ? t("today") : when.day}</small>}
            <button type="button" className="person event" onClick={() => go("profile", a.id)}>
              <Avatar p={a} />
              <span>
                <strong>{a.name}</strong>
                <span className={["first", "fortnight", "shared"].includes(a.kind) ? "desc long" : "desc"}>
                  {presentation && a.kind === "friend"
                    ? t("namedFriend").replace("{name}", () => s.me.name)
                    : t(a.kind as Key)}{" "}
                  {a.habit && (
                    <span className={`activityHabit c${a.color}`}>
                      {a.icon === 6 && a.kind === "join" ? (
                        <GraduationCap size={17} aria-hidden />
                      ) : a.icon === 7 ? (
                        <CircleCheckBig size={15} aria-hidden />
                      ) : (
                        <Glyph n={a.icon} size={16} />
                      )}{" "}
                      {a.habit}
                    </span>
                  )}
                </span>
              </span>
              <time>{when.time}</time>
            </button>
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
