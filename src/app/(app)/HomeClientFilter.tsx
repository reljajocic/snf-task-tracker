"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { setClientHiddenOnHome } from "./home-actions";

/**
 * Which clients' work Home shows: a button beside "All / Mine" that opens a panel of your clients with a switch
 * each. Saved per person (on every device); the work still shows everywhere else.
 */
export function HomeClientFilter({ clients, hidden }: { clients: { id: string; name: string }[]; hidden: string[] }) {
  const t = useTranslations("home");
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [shownHidden, setHidden] = useOptimistic(hidden, (cur: string[], { id, hide }: { id: string; hide: boolean }) =>
    hide ? [...cur, id] : cur.filter((x) => x !== id),
  );
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (c: { id: string; name: string }, hide: boolean) =>
    startTransition(async () => {
      setHidden({ id: c.id, hide });
      setError(null);
      const res = await setClientHiddenOnHome(c.id, hide);
      if (res.error) setError(t(hide ? "clientsHideError" : "clientsShowError", { name: c.name }));
    });

  const n = shownHidden.filter((id) => clients.some((c) => c.id === id)).length;

  return (
    <div ref={ref} className="lg:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border px-3.5 text-[13px] font-medium max-lg:h-11 ${
          n ? "border-ink3 text-ink" : "border-line2 text-ink2 hover:border-ink3 hover:text-ink"
        }`}
      >
        {n ? t("clientsHidden", { count: n }) : t("clientsAll")}
        <span aria-hidden className="text-[11px] text-ink3">▾</span>
      </button>
      {open && (
        <div
          ref={panel}
          id={panelId}
          role="group"
          aria-label={t("clientsAll")}
          onBlur={(e) => !ref.current?.contains(e.relatedTarget as Node | null) && e.relatedTarget && setOpen(false)}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-40 flex max-h-[min(420px,70svh)] flex-col overflow-y-auto rounded-lg border border-line2 bg-pop p-1.5 shadow-[var(--shadow-overlay)] lg:left-auto lg:right-0 lg:w-64"
        >
          <p className="px-3 pb-1.5 pt-2 text-[13px] leading-snug text-ink3">{t("clientsHint")}</p>
          {clients.map((c) => {
            const on = !shownHidden.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => toggle(c, on)}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-3 text-left text-[15px] hover:bg-hover"
              >
                <span className={`truncate ${on ? "text-ink" : "text-ink3"}`}>{c.name}</span>
                <span aria-hidden className={`relative h-5 w-9 flex-none rounded-full transition-colors ${on ? "bg-accent" : "bg-line2"}`}>
                  <span className={`absolute top-0.5 size-4 rounded-full bg-offwhite left-0.5 transition-transform ${on ? "translate-x-4" : ""}`} />
                </span>
              </button>
            );
          })}
          {error && <p role="alert" className="px-3 py-2 text-[13px] text-red-ink">{error}</p>}
        </div>
      )}
    </div>
  );
}
