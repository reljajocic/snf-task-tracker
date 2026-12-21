"use client";

import { IntentLink as Link } from "@/components/ui/IntentLink";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/ui/Avatar";
import type { Profile } from "@/lib/auth";
import { Glyph } from "@/components/ui/Glyph";

/**
 * Mobile header (design 1b): logo, avatar that opens the account menu (theme lives in Settings).
 * Solid, not frosted glass: on iOS 26 home-screen apps a see-through bar at the top is taken for the system
 * bar and its own logo and avatar were blurred along with the content under the status bar.
 * The menu covers the screen: the page stays behind it, heavily blurred, with big rows to tap and Sign out on its own
 * at the bottom.
 */
export function MobileTopBar({ profile, invoices }: { profile: Profile; invoices: boolean }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = trigger.current;
    const el = sheet.current;
    el?.querySelector<HTMLElement>("a, button")?.focus();
    // A dialog: Esc closes it, Tab stays inside it.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      } else if (e.key === "Tab" && el) {
        const items = [...el.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key, true);
    // The page behind doesn't scroll (on the root: the body's overflow doesn't reach the viewport here).
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    // Grown to a desktop window, the sheet isn't shown: close it so the page scrolls again.
    const wide = window.matchMedia("(min-width: 1024px)");
    const onWide = () => wide.matches && setOpen(false);
    wide.addEventListener("change", onWide);
    return () => {
      document.removeEventListener("keydown", key, true);
      wide.removeEventListener("change", onWide);
      html.style.overflow = was;
      opener?.focus();
    };
  }, [open]);

  const row = "menu-item flex min-h-14 items-center justify-between gap-3 px-4 text-[18px] font-medium text-ink";

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between bg-[var(--canvas)] px-5 pb-2.5 pt-[max(12px,calc(env(safe-area-inset-top)+8px))] lg:hidden">
      <Link href="/">
        <img src="/brand/logo-off-white.png" alt="Slate n' Frame" className="h-[22px] [filter:var(--logo-filter)]" />
      </Link>
      <button ref={trigger} type="button" aria-label={t("common.menu")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className="cursor-pointer rounded-full">
        <Avatar person={profile} size={36} />
      </button>
      {open &&
        createPortal(
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            aria-label={t("common.menu")}
            className="menu-sheet fixed inset-0 z-[70] flex flex-col px-3 pb-[max(16px,calc(env(safe-area-inset-bottom)+12px))] pt-[max(12px,calc(env(safe-area-inset-top)+8px))] lg:hidden"
          >
            <div className="flex items-center justify-between pb-6 pl-4 pr-0.5">
              <img src="/brand/logo-off-white.png" alt="" className="h-[22px] [filter:var(--logo-filter)]" />
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={() => setOpen(false)}
                className="grid size-11 cursor-pointer place-items-center rounded-full text-ink2 hover:text-ink"
              >
                <Glyph name="close" size={22} />
              </button>
            </div>
            <div className="flex items-center gap-3.5 px-4 pb-5">
              <Avatar person={profile} size={48} />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-[18px] font-semibold text-ink">{profile.full_name}</span>
                <span className="truncate text-[14px] text-ink3">{profile.email}</span>
              </span>
            </div>
            <nav className="flex flex-col gap-1">
              {invoices && (
                <Link href="/invoices" onClick={() => setOpen(false)} className={row}>
                  {t("nav.invoices")}
                  <Glyph name="right" size={18} className="text-ink3" />
                </Link>
              )}
              <Link href="/settings" onClick={() => setOpen(false)} className={row}>
                {t("nav.settings")}
                <Glyph name="right" size={18} className="text-ink3" />
              </Link>
            </nav>
            <form action="/auth/signout" method="post" className="mt-auto px-1">
              <button
                type="submit"
                className="glass flex h-14 w-full cursor-pointer items-center justify-center rounded-full text-[16px] font-semibold text-red-ink"
              >
                {t("common.signOut")}
              </button>
            </form>
          </div>,
          document.body,
        )}
    </header>
  );
}
