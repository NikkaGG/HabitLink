"use client";
import { useState, useRef, useEffect } from "react";
import { Activity, LayoutGrid, Users, UserRound } from "lucide-react";
import { translator, type Key } from "../lib/lang";
import type { State } from "../lib/model";
import { Detail, Settings } from "./detail";
import { Accept, Invite, Feed, Friends, Profile } from "./social";
import { Home, Editor, Glyph } from "./views";
import { telegram, setup } from "../lib/telegram";
import { watchProgress } from "../lib/live";
import { Presentation } from "./presentation";
import "./presentation.css";
import "./glass.css";
import "./refinements.css";
import "./interactions.css";
async function api(body: Record<string, unknown>, token = "") {
  const res = await fetch("/api", {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw res.status;
  return res.json();
}
export default function Page() {
  const [s, set] = useState<State>(),
    [view, show] = useState("home"),
    [id, select] = useState(""),
    [error, fail] = useState<Key>(),
    [busy, wait] = useState(false);
  const [pending, invite] = useState("");
  const [pendingMarks, updateMarks] = useState(new Map<string, { day: string; value: boolean }>());
  const marks = useRef(new Set<string>());
  const writes = useRef(Promise.resolve());
  const revision = useRef(0);
  const navigation = useRef(0);
  const main = useRef<HTMLElement>(null);
  const latestRead = useRef(0);
  const feedCache = useRef<State["feed"]>(undefined);
  const prefetch = useRef<Promise<Pick<State, "feed">> | undefined>(undefined);
  const [poster, setPoster] = useState(false);
  const [detailBack, setDetailBack] = useState("home");
  const [profileBack, setProfileBack] = useState("friends");
  const lock = useRef(false),
    token = useRef(""),
    started = useRef(false);
  const [ru, setRu] = useState(false);
  const t = translator(s ? s.me.lang === "ru" : ru);
  function problem(e: unknown, action: string): Key {
    if (e === 401) return "expired";
    if (e === 429) return "retryLater";
    if (e === 422) return "ownLink";
    if (e === 409 && action === "accept") return "existing";
    if (e === 404) return ["preview", "accept", "decline"].includes(action) ? "unavailable" : "revoked";
    if (typeof e !== "number") return "offline";
    return e >= 500 ? "unavailableService" : "error";
  }
  function go(v: string, i?: string) {
    navigation.current++;
    if (v === "detail" && i !== undefined) setDetailBack(view === "activity" ? "activity" : "home");
    if (v === "profile") setProfileBack(view === "activity" ? "activity" : "friends");
    if (i !== undefined) select(i);
    else if (["friends", "home", "activity", "settings"].includes(v)) select("");
    show(v);
    fail(undefined);
    main.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  async function start() {
    fail(undefined);
    const app = telegram();
    setRu((app?.initDataUnsafe?.user?.language_code || navigator.language).startsWith("ru"));
    if (process.env.NODE_ENV === "production" && !app?.initData) {
      fail("openTelegram");
      return;
    }
    const params = new URLSearchParams(location.search);
    if (params.has("startapp") && !params.has("as") && !telegram()?.initData)
      params.set("as", `guest-${crypto.randomUUID().slice(0, 6)}`);
    try {
      const data = await api({
        action: "login",
        raw: telegram()?.initData,
        entry: params.get("entry"),
        key: app?.initData ? undefined : params.get("as"),
        lang: navigator.language.slice(0, 2),
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      feedCache.current = undefined;
      token.current = data.token;
      set(data.state);
      if (data.state.demo) {
        setPoster(params.get("poster") === "1");
        if (params.get("screen") === "activity") go("activity");
        if (params.get("screen") === "invite" && data.state.habits.length)
          go("invite", data.state.habits[0].id);
      }
      // The server verifies signed start parameters and recipient-bound bot buttons.
      const start = data.state.demo ? params.get("startapp") : data.start;
      if (!start && (app?.initDataUnsafe?.start_param || params.has("entry"))) fail("unavailable");
      if (start?.startsWith("h_") && data.state.habits.some((h: { id: string }) => h.id === start.slice(2)))
        go("detail", start.slice(2));
      else if (start && /^[A-Za-z0-9_-]{32}$/.test(start)) {
        invite(start);
        go("accept");
        if (data.state.demo) history.replaceState(null, "", `${location.pathname}?${params}`);
      } else if (start) fail("unavailable");
    } catch (e) {
      fail(problem(e, "login"));
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: single login per WebView
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      start();
    }
    return setup();
  }, []);
  useEffect(() => {
    document.documentElement.lang = s?.me.lang || "en";
  }, [s?.me.lang]);
  // Warm the first activity page in the background for returning users.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed to authenticated identity
  useEffect(() => {
    if (!s?.me.onboard || view !== "home" || feedCache.current) return;
    const session = token.current,
      version = revision.current;
    const task = api({ action: "feed", compact: true }, session);
    prefetch.current = task;
    task
      .then((data) => {
        if (token.current === session && revision.current === version) feedCache.current = data.feed;
      })
      .catch(() => {})
      .finally(() => {
        if (prefetch.current === task) prefetch.current = undefined;
      });
  }, [s?.me.id]);
  function expire() {
    prefetch.current = undefined;
    token.current = "";
    feedCache.current = undefined;
    updateMarks(new Map());
    set(undefined);
    show("home");
    select("");
    invite("");
    fail("expired");
  }
  // A separate overlay per ID survives full snapshots returned by earlier writes.
  async function mark(body: Record<string, unknown>) {
    const id = String(body.id),
      session = token.current;
    if (lock.current || marks.current.has(id)) return;
    marks.current.add(id);
    revision.current++;
    fail(undefined);
    updateMarks((prev) => new Map(prev).set(id, { day: String(body.day), value: Boolean(body.value) }));
    // A touch tick acknowledges the tap, not server success. Errors still roll back the overlay.
    try {
      const app = telegram();
      if (app?.isVersionAtLeast("6.1")) app.HapticFeedback?.impactOccurred?.("light");
    } catch {}
    const job = writes.current.then(async () => {
      if (!session || session !== token.current) return;
      try {
        const shared = s?.habits.some((h) => h.id === id && h.sharedBy);
        const result: State = await api(shared ? { ...body, action: "markFriend" } : body, session);
        if (session !== token.current) return;
        set(result);
      } catch (e) {
        if (session === token.current) {
          if (e === 401) expire();
          else fail(problem(e, "mark"));
        }
      }
    });
    writes.current = job;
    await job;
    marks.current.delete(id);
    updateMarks((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }
  async function send(body: Record<string, unknown>, next?: string): Promise<State | null | undefined> {
    if (!s) return;
    if (body.action === "mark") {
      await mark(body);
      return;
    }
    const session = token.current,
      screen = navigation.current;
    const action = String(body.action);
    const compact = action === "feed" || action === "profile";
    const reading = compact || action === "read";
    if (!reading && lock.current) return;
    if (action === "read" && (lock.current || marks.current.size)) return;
    const version = revision.current;
    const readId = action === "read" ? ++latestRead.current : 0;
    if (!reading) {
      revision.current++;
      lock.current = true;
      wait(true);
      fail(undefined);
    }
    try {
      if (!reading) await writes.current;
      if (session !== token.current) return;
      const pendingFeed = action === "feed" && !body.before ? prefetch.current : undefined;
      const data = (await (pendingFeed ||
        api(compact ? { ...body, compact: true } : body, session))) as State | null;
      if (session !== token.current) return;
      if (compact) {
        if (data?.feed && !body.before && version === revision.current) feedCache.current = data.feed;
        return data ? { ...s, ...data } : undefined;
      }
      if (
        reading &&
        (version !== revision.current || readId !== latestRead.current || screen !== navigation.current)
      )
        return;
      if (data && ["accept", "decline"].includes(action)) {
        const url = new URL(location.href);
        url.searchParams.delete("entry");
        url.searchParams.delete("startapp");
        history.replaceState(null, "", url);
      }
      if (action === "read" && data && feedCache.current) {
        const allowed = new Set(data.friends.map((friend) => friend.id));
        feedCache.current = feedCache.current.filter((event) => allowed.has(event.id));
      }
      if (["remove", "block", "accept", "logout", "deleteAccount"].includes(action)) {
        prefetch.current = undefined;
        feedCache.current = undefined;
      }
      if (action === "read" && view === "detail" && !data?.habits.some((h) => h.id === id)) go("home");
      set(data || undefined);
      if (data && next && screen === navigation.current) go(next);
      if (!data) {
        token.current = "";
        fail("signedOut");
      }
      return data;
    } catch (e) {
      if (session !== token.current) return;
      if (e === 401) expire();
      else if (screen === navigation.current && (!reading || version === revision.current))
        fail(problem(e, action));
    } finally {
      if (!reading) {
        lock.current = false;
        wait(false);
      }
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: screen-specific native navigation
  useEffect(() => {
    const app = telegram();
    if (!app?.initData || !app.isVersionAtLeast("6.1")) return;
    const back = () => {
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (dialog) {
        dialog.close();
        return;
      }
      go(
        view === "profile"
          ? profileBack
          : view === "detail"
            ? detailBack
            : id && ["edit", "invite", "challenge"].includes(view)
              ? "detail"
              : "home",
      );
    };
    if (view === "home") app.BackButton.hide();
    else app.BackButton.show();
    app.BackButton.onClick(back);
    return () => app.BackButton.offClick(back);
  }, [view, id, detailBack, profileBack]);
  const hasGroups = s?.habits.some((h) => h.group);
  // biome-ignore lint/correctness/useExhaustiveDependencies: preserve forms across background changes
  useEffect(() => {
    if (!s?.me.onboard || !["home", "detail"].includes(view)) return;
    const app = telegram();
    let pending = false,
      dirty = false,
      stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      if (stopped || document.hidden) return;
      dirty = true;
      if (pending) return;
      clearTimeout(retry);
      if (lock.current || marks.current.size) {
        retry = setTimeout(refresh, 100);
        return;
      }
      dirty = false;
      pending = true;
      const version = revision.current;
      await send({ action: "read" });
      pending = false;
      if (!stopped && (dirty || revision.current !== version)) retry = setTimeout(refresh, 50);
    };
    const stopWatching = hasGroups ? watchProgress(token.current, refresh, expire) : undefined;
    if (view === "home" && navigation.current > 0) refresh();
    app?.onEvent("activated", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 15000);
    return () => {
      stopped = true;
      stopWatching?.();
      clearTimeout(retry);
      clearInterval(timer);
      app?.offEvent("activated", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [s?.me.onboard, view, s?.me.id, id, hasGroups]);
  if (!s)
    return (
      <main className="center launchScreen" lang={ru ? "ru" : "en"}>
        {error ? (
          <>
            <p role="alert">{t(error)}</p>
            {(error === "expired" || error === "signedOut") && telegram()?.initData ? (
              <button type="button" className="primary" onClick={() => telegram()?.close()}>
                {t("close")}
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  show("home");
                  select("");
                  invite("");
                  start();
                }}
              >
                {t("retry")}
              </button>
            )}
          </>
        ) : (
          <span className="loader" role="status" aria-label={t("loading")} />
        )}
      </main>
    );
  const habits = pendingMarks.size
    ? s.habits.map((h) => {
        const pending = pendingMarks.get(h.id);
        if (!pending) return h;
        const logs = h.logs.filter((d) => d !== pending.day);
        if (pending.value) logs.push(pending.day);
        const delta = pending.day === s.today ? Number(pending.value) - Number(h.logs.includes(s.today)) : 0;
        return { ...h, logs, group: h.group && { ...h.group, done: h.group.done + delta } };
      })
    : s.habits;
  const props = {
    s: { ...s, habits },
    t,
    busy,
    go,
    send,
    marking: new Set(pendingMarks.keys()),
    feedCache: feedCache.current,
    enterInvite: (value: string) => {
      invite(value);
      go("accept");
    },
  };
  const h = habits.find((x) => x.id === id);
  const tabs = ["home", "activity", "friends", "settings"] as const;
  return (
    <main ref={main}>
      {poster && s.demo && s.me.onboard && (
        <Presentation view={view} friends={s.friends} label={t("close")} dismiss={() => setPoster(false)} />
      )}
      {!s.me.onboard ? (
        <section className="center">
          <Glyph n={0} size={80} />
          <h1>{process.env.NEXT_PUBLIC_NAME || "Tandem"}</h1>
          <p>{t("slogan")}</p>
          <button
            className="primary"
            type="button"
            disabled={busy}
            onClick={() => send({ action: "welcome" })}
          >
            {t("start")}
          </button>
        </section>
      ) : view === "home" ? (
        <Home {...props} />
      ) : view === "add" || view === "edit" ? (
        <Editor {...props} h={view === "edit" ? h : undefined} />
      ) : view === "detail" && h ? (
        <Detail {...props} h={h} backTo={detailBack} />
      ) : view === "settings" ? (
        <Settings {...props} />
      ) : view === "friends" ? (
        <Friends {...props} />
      ) : view === "activity" ? (
        <Feed {...props} presentation={poster && s.demo} />
      ) : view === "profile" ? (
        <Profile key={id} {...props} id={id} backTo={profileBack} />
      ) : view === "accept" ? (
        <Accept {...props} token={pending} error={error} />
      ) : view === "invite" || view === "challenge" ? (
        <Invite {...props} h={h} challenge={view === "challenge"} />
      ) : (
        <Home {...props} />
      )}
      {s.me.onboard && tabs.some((k) => view === k) && (
        <nav>
          {tabs.map((k, i) => {
            const Icon = [LayoutGrid, Activity, Users, UserRound][i];
            return (
              <button
                type="button"
                key={k}
                aria-label={t(k)}
                aria-current={view === k ? "page" : undefined}
                onClick={() => go(k)}
              >
                <Icon size={23} />
              </button>
            );
          })}
        </nav>
      )}
      {error && (view !== "accept" || !s.me.onboard) && (
        <button type="button" className="error" onClick={() => fail(undefined)}>
          {t(error)}
        </button>
      )}
    </main>
  );
}
