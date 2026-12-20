"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { buttonClass } from "@/components/ui/Button";

// Task details and the new-task form are overlays driven by the URL
// (?task=<id>, ?new=1), so they work on every screen and links are shareable.

export function useOverlayHref() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (set: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(set)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
}

/**
 * Opens an overlay by changing only the address (history.pushState): the page under it is already on screen, so
 * the server isn't asked to draw it again. A click with a modifier (new tab, new window) stays an ordinary link.
 */
export function openOverlay(e: MouseEvent<HTMLAnchorElement>) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  window.history.pushState(null, "", e.currentTarget.href);
}

export function TaskLink({
  id,
  children,
  onClick,
  ...props
}: { id: string; children: ReactNode } & Omit<ComponentProps<typeof Link>, "href">) {
  const href = useOverlayHref();
  return (
    <Link
      href={href({ task: id, new: null })}
      scroll={false}
      // Nothing to load ahead: the overlay opens over the page that's already here (see openOverlay).
      prefetch={false}
      onClick={(e) => {
        onClick?.(e);
        openOverlay(e);
      }}
      {...props}
    >
      {children}
    </Link>
  );
}

export function NewTaskButton() {
  const t = useTranslations("common");
  const href = useOverlayHref();
  return (
    <Link href={href({ new: "1", task: null })} scroll={false} prefetch={false} onClick={openOverlay} className={buttonClass({ size: "sm" })}>
      {t("newTask")}
    </Link>
  );
}
