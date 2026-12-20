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

function NavLink({ item, active, label, collapsed, href, prefetch }: { item: NavItem; active: boolean; label: string; collapsed: boolean; href?: string; prefetch?: boolean }) {
  return (
    <Link
      href={href ?? item.href}
      prefetch={prefetch}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={`flex h-11 items-center gap-3 whitespace-nowrap rounded-full text-[15px] font-medium transition-colors duration-[var(--dur-fast)] ${
        collapsed ? "justify-center px-0" : "px-3.5"
      } ${active ? "glass-chip text-ink" : "menu-item text-ink2 hover:text-ink"}`}
    >
      {/* The page you're on: a glass pill, its icon in rust. */}
      <span className={`flex-none ${active ? "text-accent" : ""}`}>{NAV_ICONS[item.icon]}</span>
      {!collapsed && <span className="truncate">{label}</span>}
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
      className={`sticky top-3 my-3 ml-3 hidden h-[calc(100svh-24px)] flex-none flex-col gap-7 rounded-[var(--radius-menu)] bg-side pb-3 pt-6 shadow-[inset_0_1px_0_var(--glass-shine),inset_0_0_0_1px_var(--glass-edge),var(--shadow-glass)] lg:flex ${
        collapsed ? "w-[72px] px-2.5" : "w-60 px-3"
      }`}
    >
      <div className={`flex items-center ${collapsed ? "flex-col gap-4" : "gap-3 px-2.5"}`}>
        <Link href="/" className="flex-none">
          <img
            src="/brand/logo-off-white.png"
            alt="Slate n' Frame"
            className={`[filter:var(--logo-filter)] ${collapsed ? "h-[15px]" : "h-[26px]"}`}
          />
        </Link>
        {!collapsed && (
          <span className="text-[11px] font-medium uppercase leading-tight tracking-[0.14em] text-ink3">{t("common.appSection")}</span>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-expanded={!collapsed}
          className={`menu-item grid size-8 flex-none cursor-pointer place-items-center rounded-full text-ink3 hover:text-ink ${collapsed ? "" : "ml-auto"}`}
        >
          {collapsed ? NAV_ICONS.expand : NAV_ICONS.collapse}
        </button>
      </div>

      {/* The admin login only oversees: no tasks or content, just the overview and what it runs. */}
      <nav className="flex flex-col gap-0.5">
        {(profile.role === "admin" ? [...ADMIN_ONLY_NAV, ...(invoices ? [INVOICES_NAV] : [])] : [...SIDEBAR_NAV, ...(invoices ? [INVOICES_NAV] : [])]).map((item) => (
          <NavLink key={item.href} item={item} active={isActive(pathname, item)} label={t(`nav.${item.key}`)} collapsed={collapsed} />
        ))}
        {profile.role !== "admin" && (collapsed ? <div aria-hidden className="mx-3 my-3 border-t border-line" /> : <div className="eyebrow px-3.5 pb-1.5 pt-5">{t("nav.contentGroup")}</div>)}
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
        <div className={`flex items-center gap-1 ${collapsed ? "flex-col gap-2" : "glass-chip rounded-full p-1.5 pr-1"}`}>
          <Link
            href="/settings"
            title={t("nav.settings")}
            className={`flex min-w-0 items-center gap-2.5 rounded-full ${collapsed ? "" : "flex-1"}`}
          >
            <Avatar person={profile} size={32} />
            {!collapsed && <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{profile.full_name}</span>}
          </Link>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              title={t("common.signOut")}
              aria-label={t("common.signOut")}
              className="menu-item grid size-9 flex-none cursor-pointer place-items-center rounded-full text-ink3 hover:text-ink"
            >
              {NAV_ICONS.signOut}
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
