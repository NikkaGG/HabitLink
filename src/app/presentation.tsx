import { Avatar } from "./views";
import type { Person } from "../lib/model";

// The marketing illustrations are opt-in for local previews only.
// Each is dismissible so it cannot permanently cover actions or timestamps.
export function Presentation({
  view,
  friends,
  dismiss,
  label,
}: {
  view: string;
  friends: Person[];
  dismiss: () => void;
  label: string;
}) {
  if (view === "activity")
    return (
      <button type="button" className="medallion" aria-label={label} onClick={dismiss}>
        <svg width="78" height="61" aria-hidden="true" viewBox="-33 -26 66 52" fill="currentColor">
          <ellipse cx="-13" cy="-8" rx="7.3" ry="8.2" />
          <ellipse cx="11" cy="-9" rx="8.2" ry="9.1" />
          <path d="M-28 16C-28 7-15 0-5 6Q-10 11-10 19H-25Q-28 19-28 16Z" />
          <path d="M-6 16C-6 9 3 4 11 4S28 10 28 16Q28 19 25 19H-3Q-6 19-6 16Z" />
        </svg>
      </button>
    );
  if (view !== "home" || friends.length < 2) return null;
  return (
    <button type="button" className="portraitPair" aria-label={label} onClick={dismiss}>
      <Avatar p={friends[0]} />
      <Avatar p={friends[1]} />
    </button>
  );
}
