"use client";
import { useState, useRef, useEffect } from "react";
import { Activity, LayoutGrid, Users, UserRound } from "lucide-react";
import { translator, type Key } from "../lib/lang";
import type { State } from "../lib/model";
import { Detail, Settings } from "./detail";
import { Accept, Invite, Feed, Friends, Profile } from "./social";
import { Home, Editor, Glyph } from "./views";
import { telegram, setup } from "../lib/telegram";
import { Presentation } from "./presentation";
import "./presentation.css";
import "./glass.css";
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
  const [poster, setPoster] = useState(false);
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
    if (i !== undefined) select(i);
    else if (["friends", "home", "activity", "settings"].includes(v)) select("");
    show(v);
    fail(undefined);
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
        key: app?.initData ? undefined : params.get("as"),
        lang: navigator.language.slice(0, 2),
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      token.current = data.token;
      set(data.state);
      if (data.state.demo) {
        setPoster(params.get("poster") === "1");
        if (params.get("screen") === "activity") go("activity");
        if (params.get("screen") === "invite" && data.state.habits.length)
          go("invite", data.state.habits[0].id);
      }
      // Only the server-verified start_param may select a production invitation.
      const start = data.state.demo ? params.get("startapp") : data.start;
      if (!start && app?.initDataUnsafe?.start_param) fail("unavailable");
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
  async function send(body: Record<string, unknown>, next?: string) {
    if (!s || lock.current) return;
    lock.current = true;
    wait(true);
    fail(undefined);
    if (body.action === "mark")
      set({
        ...s,
        habits: s.habits.map((h) =>
          h.id !== body.id
            ? h
            : {
                ...h,
                logs: body.value ? [...h.logs, String(body.day)] : h.logs.filter((d) => d !== body.day),
              },
        ),
      });
    try {
      const data: State | null = await api(body, token.current);
      if (data?.demo && ["accept", "decline"].includes(String(body.action))) {
        const url = new URL(location.href);
        url.searchParams.delete("startapp");
        history.replaceState(null, "", url);
      }
      set(data || undefined);
      if (data && next) go(next);
      if (!data) {
        token.current = "";
        fail("signedOut");
      }
      const app = telegram();
      if (body.action === "mark" && app?.isVersionAtLeast("6.1")) {
        // Haptics are optional and must never roll back a confirmed mark.
        try {
          app.HapticFeedback?.notificationOccurred("success");
        } catch {}
      }
      return data;
    } catch (e) {
      if (body.action === "mark") set(s);
      if (e === 401) {
        token.current = "";
        set(undefined);
        show("home");
        select("");
        invite("");
      }
      fail(problem(e, String(body.action)));
    } finally {
      lock.current = false;
      wait(false);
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
          ? "friends"
          : id && ["edit", "invite", "challenge"].includes(view)
            ? "detail"
            : "home",
      );
    };
    if (view === "home") app.BackButton.hide();
    else app.BackButton.show();
    app.BackButton.onClick(back);
    return () => app.BackButton.offClick(back);
  }, [view, id]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: preserve forms across background changes
  useEffect(() => {
    if (!s?.me.onboard || !["home", "friends", "detail"].includes(view)) return;
    const refresh = () => {
      if (!document.hidden) send({ action: "read" });
    };
    if (view === "friends") refresh();
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [s?.me.onboard, view, s?.me.id]);
  if (!s)
    return (
      <main className="center" lang={ru ? "ru" : "en"}>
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
          <span className="loader" />
        )}
      </main>
    );
  const props = { s, t, busy, go, send };
  const h = s.habits.find((x) => x.id === id);
  const tabs = ["home", "activity", "friends", "settings"] as const;
  return (
    <main>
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
        <Detail {...props} h={h} />
      ) : view === "settings" ? (
        <Settings {...props} />
      ) : view === "friends" ? (
        <Friends {...props} />
      ) : view === "activity" ? (
        <Feed {...props} presentation={poster && s.demo} />
      ) : view === "profile" ? (
        <Profile {...props} id={id} />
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
                disabled={busy}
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
