"use client";

import { IntentLink as Link } from "@/components/ui/IntentLink";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import type { Profile } from "@/lib/auth";
import { SIDEBAR_COOKIE } from "@/lib/theme";
import { NAV_ICONS } from "./icons";
import { contentHref, useRememberedClient } from "@/lib/client-memory";
import { ADMIN_ONLY_NAV, CONTENT_NAV, INVOICES_NAV, SIDEBAR_NAV, SETTINGS_NAV, isActive, type NavItem } from "./nav";

// Opening and closing the panel: its width eases, labels fade, and the header and your pill move into place.
const MOVE = "duration-300 ease-[var(--ease-out)]";
const FADE = "transition-opacity duration-200 ease-[var(--ease-standard)]";

function NavLink({ item, active, label, collapsed, href, prefetch }: { item: NavItem; active: boolean; label: string; collapsed: boolean; href?: string; prefetch?: boolean }) {
  return (
    <Link
      href={href ?? item.href}
      prefetch={prefetch}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={`flex h-11 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full pl-4 pr-3.5 text-[15px] font-medium transition-colors duration-[var(--dur-fast)] ${
        active ? "glass-chip text-ink" : "menu-item text-ink2 hover:text-ink"
      }`}
    >
      {/* The page you're on: a glass pill, its icon in rust. The icon sits at the same spot open or closed, so
          only the label moves: it fades as the panel narrows. */}
      <span className={`flex-none ${active ? "text-accent" : ""}`}>{NAV_ICONS[item.icon]}</span>
      <span className={`min-w-0 truncate ${FADE} ${collapsed ? "opacity-0" : "opacity-100 delay-75"}`}>{label}</span>
    </Link>
  );
}

/**
 * Desktop sidebar: a floating glass panel inset from the window's edges, like the menus. 240px, or a 72px icon rail
 * when collapsed (remembered in a cookie). Pages are pills; the one you're on is lit, its icon in rust. You (avatar,
 * name, sign out) sit at the bottom in a pill of your own.
 */
export function Sidebar({ profile, initialCollapsed, invoices }: { profile: Profile; initialCollapsed: boolean; invoices: boolean }) {
  const t = useTranslations();
  const pathname = usePathname();
  const client = useRememberedClient();
  const onContent = pathname.startsWith("/content");
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };

  const toggleLabel = collapsed ? t("nav.expand") : t("nav.collapse");

  return (
    <aside
      className={`sticky top-3 my-3 ml-3 hidden h-[calc(100svh-24px)] flex-none flex-col gap-7 overflow-x-clip rounded-[var(--radius-menu)] bg-side px-2.5 pb-3 pt-6 shadow-[inset_0_1px_0_var(--glass-shine),inset_0_0_0_1px_var(--glass-edge),var(--shadow-glass)] transition-[width] ${MOVE} lg:flex ${
        collapsed ? "w-[72px]" : "w-60"
      }`}
    >
      {/* Open: logo, label and the toggle in one row. Closed: a small logo over the toggle. Each piece slides to
          its spot instead of jumping. */}
      <div className={`relative flex-none transition-[height] ${MOVE} ${collapsed ? "h-[63px]" : "h-8"}`}>
        <Link href="/" className={`absolute transition-[left,top] ${MOVE} ${collapsed ? "left-1 top-0" : "left-2.5 top-[3px]"}`}>
          <img
            src="/brand/logo-off-white.png"
            alt="Slate n' Frame"
            className={`[filter:var(--logo-filter)] transition-[height] ${MOVE} ${collapsed ? "h-[15px]" : "h-[26px]"}`}
          />
        </Link>
        <span
          aria-hidden={collapsed}
          className={`absolute left-[98px] top-1/2 -translate-y-1/2 whitespace-nowrap text-[11px] font-medium uppercase leading-tight tracking-[0.14em] text-ink3 ${FADE} ${
            collapsed ? "opacity-0" : "opacity-100 delay-100"
          }`}
        >
          {t("common.appSection")}
        </span>
        <button
          type="button"
          onClick={toggle}
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-expanded={!collapsed}
          className={`menu-item absolute grid size-8 cursor-pointer place-items-center rounded-full text-ink3 transition-[left,top] hover:text-ink ${MOVE} ${
            collapsed ? "left-2.5 top-[31px]" : "left-[calc(100%-42px)] top-0"
          }`}
        >
          {collapsed ? NAV_ICONS.expand : NAV_ICONS.collapse}
        </button>
      </div>

      {/* The admin login only oversees: no tasks or content, just the overview and what it runs. */}
      <nav className="flex flex-col gap-0.5">
        {(profile.role === "admin" ? [...ADMIN_ONLY_NAV, ...(invoices ? [INVOICES_NAV] : [])] : [...SIDEBAR_NAV, ...(invoices ? [INVOICES_NAV] : [])]).map((item) => (
          <NavLink key={item.href} item={item} active={isActive(pathname, item)} label={t(`nav.${item.key}`)} collapsed={collapsed} />
        ))}
        {profile.role !== "admin" && (
          // The group's name when open, a short rule when closed; the same height either way so nothing jumps.
          <div className="relative h-[41px]">
            <div aria-hidden={collapsed} className={`eyebrow absolute bottom-1.5 left-4 whitespace-nowrap ${FADE} ${collapsed ? "opacity-0" : "opacity-100 delay-100"}`}>
              {t("nav.contentGroup")}
            </div>
            <div aria-hidden className={`absolute inset-x-3 top-1/2 border-t border-line ${FADE} ${collapsed ? "opacity-100 delay-100" : "opacity-0"}`} />
          </div>
        )}
        {profile.role !== "admin" &&
          CONTENT_NAV.map((item) => (
            // For the remembered client; while on a content page the other two load ahead, so switching is instant.
            <NavLink
              key={item.href}
              item={item}
              href={contentHref(item.href, client)}
              prefetch={onContent ? true : undefined}
              active={isActive(pathname, item)}
              label={t(`nav.${item.key}`)}
              collapsed={collapsed}
            />
          ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2">
        <NavLink item={SETTINGS_NAV} active={isActive(pathname, SETTINGS_NAV)} label={t("nav.settings")} collapsed={collapsed} />
        {/* You: a glass pill with your name when open; avatar over sign out when closed. */}
        <div className={`relative transition-[height] ${MOVE} ${collapsed ? "h-[76px]" : "h-11"}`}>
          <div aria-hidden className={`glass-chip absolute inset-0 rounded-full ${FADE} ${collapsed ? "opacity-0" : "opacity-100"}`} />
          <Link
            href="/settings"
            title={t("nav.settings")}
            aria-label={profile.full_name}
            className={`absolute flex items-center gap-2.5 rounded-full transition-[left,top] ${MOVE} ${collapsed ? "left-2.5 top-0" : "left-1.5 top-1.5"}`}
          >
            <Avatar person={profile} size={32} />
          </Link>
          {/* The name opens settings too, like the avatar; one tab stop is enough. */}
          <Link
            href="/settings"
            tabIndex={-1}
            aria-hidden
            className={`absolute left-[48px] right-11 top-1/2 -translate-y-1/2 truncate text-[14px] font-medium text-ink ${FADE} ${
              collapsed ? "pointer-events-none opacity-0" : "opacity-100 delay-100"
            }`}
          >
            {profile.full_name}
          </Link>
          <form action="/auth/signout" method="post" className={`absolute transition-[left,top] ${MOVE} ${collapsed ? "left-2 top-10" : "left-[calc(100%-40px)] top-1"}`}>
            <button
              type="submit"
              title={t("common.signOut")}
              aria-label={t("common.signOut")}
              className="menu-item grid size-9 cursor-pointer place-items-center rounded-full text-ink3 hover:text-ink"
            >
              {NAV_ICONS.signOut}
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
