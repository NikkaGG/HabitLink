import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Clock3, X } from "lucide-react";
import { timePattern } from "../lib/model";
import type { T } from "../lib/lang";

type Base = { label: string; t: T };
type Option = readonly [string, string];
function Options({
  items,
  value,
  select,
  label,
}: {
  items: readonly Option[];
  value: string;
  select: (value: string) => void;
  label: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const measure = useCallback(() => {
    const el = list.current,
      bar = thumb.current;
    if (!el || !bar) return;
    const height = el.clientHeight;
    const range = el.scrollHeight - height;
    bar.hidden = range <= 1;
    if (range <= 1) return;
    const len = Math.max(28, (height * height) / el.scrollHeight);
    bar.style.height = `${len}px`;
    bar.style.transform = `translateY(${Math.max(0, Math.min(1, el.scrollTop / range)) * (height - len)}px)`;
  }, []);
  useLayoutEffect(() => {
    if (!items.length) return;
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [measure, items.length]);
  return (
    <div className="optionFrame">
      <div
        ref={list}
        onScroll={measure}
        role="listbox"
        aria-label={label}
        className="options"
        onKeyDown={(e) => {
          const current = e.target as HTMLElement;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            (
              (e.key === "ArrowDown"
                ? current.nextElementSibling
                : current.previousElementSibling) as HTMLElement | null
            )?.focus();
          }
        }}
      >
        {items.map(([id, title]) => (
          <button
            key={id}
            type="button"
            role="option"
            aria-selected={value === id}
            onClick={() => select(id)}
          >
            {title}
            {value === id && <Check size={18} />}
          </button>
        ))}
      </div>
      <div
        ref={thumb}
        className="scrollHandle"
        aria-hidden="true"
        onPointerDown={(e) => {
          offset.current = e.clientY - e.currentTarget.getBoundingClientRect().top;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const el = list.current;
          if (!el || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const distance = el.clientHeight - e.currentTarget.offsetHeight;
          if (distance > 0)
            el.scrollTop =
              ((e.clientY - el.getBoundingClientRect().top - offset.current) *
                (el.scrollHeight - el.clientHeight)) /
              distance;
        }}
      />
    </div>
  );
}
export function Sheet({
  label,
  description,
  t,
  trigger,
  children,
  prepare,
  disabled,
  kind,
}: Base & {
  description?: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  prepare?: () => void;
  disabled?: boolean;
  kind: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, set] = useState(false);
  const close = () => ref.current?.close();
  function show() {
    prepare?.();
    set(true);
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      const selected = dialog.querySelectorAll<HTMLElement>("[aria-selected=true]");
      for (const item of selected) item.scrollIntoView({ block: "center" });
      if (!dialog.querySelector("input"))
        (selected[0] ?? dialog.querySelector("button"))?.focus({ preventScroll: true });
    });
  }
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={kind}
        aria-label={label}
        aria-description={description}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={show}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        className="sheet"
        aria-label={label}
        onClose={() => set(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {open && (
          <section>
            <div className="line">
              <h2>{label}</h2>
              <button type="button" className="round" aria-label={t("close")} onClick={close}>
                <X size={20} />
              </button>
            </div>
            {children(close)}
          </section>
        )}
      </dialog>
    </>
  );
}
export function Picker({
  t,
  label,
  value,
  items,
  onChange,
  disabled,
}: Base & { value: string; items: readonly Option[]; onChange: (id: string) => void; disabled?: boolean }) {
  const [filter, search] = useState("");
  const results = items.filter(([id, name]) =>
    `${id} ${name}`.toLowerCase().includes(filter.toLowerCase().trim()),
  );
  return (
    <Sheet
      kind="picker"
      label={label}
      t={t}
      disabled={disabled}
      prepare={() => search("")}
      trigger={
        <>
          <span>{items.find(([key]) => key === value)?.[1] || value}</span>
          <ChevronDown size={19} />
        </>
      }
    >
      {(close) => (
        <>
          {items.length > 12 && (
            <input
              type="text"
              placeholder={t("search")}
              aria-label={t("search")}
              value={filter}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              onChange={(e) => search(e.target.value)}
            />
          )}
          {results.length ? (
            <Options
              items={results}
              value={value}
              label={label}
              select={(id) => {
                onChange(id);
                close();
              }}
            />
          ) : (
            <p>{t("emptySearch")}</p>
          )}
        </>
      )}
    </Sheet>
  );
}
export function Clock({
  t,
  label,
  value,
  onChange,
  optional,
}: Base & { value: string; onChange: (value: string) => void; optional?: boolean }) {
  const [touched, setTouched] = useState(false);
  const errorId = useId();
  const valid = (optional && !value) || timePattern.test(value);
  const error = !valid && (touched || value.length === 5);
  return (
    <div className="clock">
      <div className="clockField">
        <Clock3 size={18} aria-hidden />
        <input
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          placeholder={t("timeFormat")}
          aria-label={label}
          aria-invalid={error}
          aria-describedby={error ? errorId : undefined}
          required={!optional}
          value={value}
          onFocus={(e) => {
            setTouched(false);
            if (value.length === 5) e.currentTarget.select();
            else e.currentTarget.setSelectionRange(value.length, value.length);
          }}
          onBlur={() => setTouched(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          onChange={(e) => {
            const input = e.currentTarget;
            const raw = input.value;
            const caret = input.selectionStart ?? raw.length;
            const before = raw.slice(0, caret).replace(/\D/g, "").length;
            const digits = raw.replace(/\D/g, "");
            if (digits.length > 4) return;
            const next = digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
            // Keep the caret beside the edited digit when the separator moves.
            if (next !== raw) {
              const position = before + Number(before > 2);
              input.value = next;
              input.setSelectionRange(position, position);
            }
            onChange(next);
          }}
        />
        {optional && value && (
          <button type="button" aria-label={t("clear")} onClick={() => onChange("")}>
            <X size={18} />
          </button>
        )}
      </div>
      {error && (
        <span id={errorId} role="alert">
          {t("invalidTime")}
        </span>
      )}
    </div>
  );
}
export function Confirm({
  t,
  label,
  action,
  danger = true,
}: Base & { action: () => void; danger?: boolean }) {
  const kind = danger ? "row danger" : "row";
  return (
    <Sheet kind={kind} label={label} t={t} trigger={label}>
      {(close) => (
        <>
          <p>{t("confirm")}</p>
          <button type="button" className="primary" onClick={close}>
            {t("cancel")}
          </button>
          <button
            type="button"
            className={kind}
            onClick={() => {
              close();
              action();
            }}
          >
            {label}
          </button>
        </>
      )}
    </Sheet>
  );
}
