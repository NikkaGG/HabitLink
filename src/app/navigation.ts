import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export const tabs = ["home", "activity", "friends", "settings"] as const;
type Route = { view: string; id: string };
type Position = { page: number; main: number; focus?: string };
type Frame = Route & { position: Position };

const home: Route = { view: "home", id: "" };
const navigationControl = "button, a[href], summary";
const focusKey = (el: HTMLElement) => el.getAttribute("aria-label") || el.textContent?.trim();

export function useNavigation(main: RefObject<HTMLElement | null>) {
  const [route, setRoute] = useState<Route & { position?: Position }>(home);
  const current = useRef(route);
  const trail = useRef<Frame[]>([]);
  const navigation = useRef(0);

  useLayoutEffect(() => {
    const { position } = route;
    main.current?.scrollTo(0, position?.main ?? 0);
    window.scrollTo(0, position?.page ?? 0);
    if (!position?.focus || !main.current) return;
    const matches = Array.from(main.current.querySelectorAll<HTMLElement>(navigationControl)).filter(
      (el) => el.getClientRects().length && focusKey(el) === position.focus,
    );
    (matches.length === 1 ? matches[0] : main.current).focus({ preventScroll: true });
  }, [route, main]);

  function move(next: Route, position?: Position) {
    navigation.current++;
    current.current = next;
    setRoute({ ...next, position });
  }
  function changeRoute(view: string, id?: string) {
    const from = current.current;
    const tab = tabs.some((name) => name === view);
    const next = { view, id: id ?? (tab ? "" : from.id) };
    const parent = trail.current.at(-1);
    if (tab) {
      trail.current = [];
      move(next);
    } else if (parent?.view === next.view && parent.id === next.id) {
      trail.current.pop();
      move(next, parent.position);
    } else {
      if (next.view !== from.view || next.id !== from.id) {
        const active = document.activeElement;
        const focus =
          active instanceof HTMLElement && active.matches(navigationControl) && active.matches(":focus-visible")
            ? focusKey(active)
            : undefined;
        trail.current.push({
          ...from,
          position: { page: window.scrollY, main: main.current?.scrollTop ?? 0, focus },
        });
      }
      move(next);
    }
  }
  function returnRoute() {
    const parent = trail.current.pop();
    if (parent) move({ view: parent.view, id: parent.id }, parent.position);
    else move(home);
  }
  return { ...route, navigation, changeRoute, returnRoute };
}
