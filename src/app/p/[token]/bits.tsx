"use client";

import { useTranslations } from "next-intl";
import { PORTAL_STATUS_COLOR, type PortalStatus } from "@/lib/portal-status";

export function PortalStatusLabel({ status }: { status: PortalStatus }) {
  const t = useTranslations("portal.status");
  return (
    <span className={`flex items-center gap-2 whitespace-nowrap text-[13px] font-medium ${status === "awaiting" ? "text-rust-ink" : "text-ink2"}`}>
      <span className="size-2 flex-none rounded-full" style={{ background: PORTAL_STATUS_COLOR[status] }} />
      {t(status)}
    </span>
  );
}

/** Vertical 9:16 poster placeholder with a play glyph (design 7a). */
export function Poster({ className = "" }: { className?: string }) {
  return (
    <div className={`grid flex-none place-items-center rounded-sm border border-line bg-[linear-gradient(160deg,var(--poster-top),color-mix(in_oklab,var(--poster-top),var(--color-ink-black)_16%)_25%,color-mix(in_oklab,var(--poster-top),var(--color-ink-black)_50%),color-mix(in_oklab,var(--poster-top),var(--color-ink-black)_84%)_75%,var(--color-ink-black))] text-[18px] text-offwhite ${className}`}>
      ▶
    </div>
  );
}
