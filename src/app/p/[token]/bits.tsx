"use client";

import { useState } from "react";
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

/** Which of the six stand-in posters a video gets: the same one every time, from its id. */
function variant(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) % 6;
}

/**
 * Vertical 9:16 poster: the video's own frame when its link gives one, else one of six stand-ins picked by `seed`
 * (the video's id), with a play glyph.
 */
export function Poster({ src, seed, className = "", large = false, disc = true }: { src?: string | null; seed?: string; className?: string; large?: boolean; disc?: boolean }) {
  const [failed, setFailed] = useState(false);
  const still = src && !failed;
  return (
    <div
      data-v={seed ? variant(seed) : 0}
      className={`poster-fill relative grid flex-none place-items-center overflow-hidden rounded-sm border border-line text-offwhite ${className}`}
    >
      {still && (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
      )}
      <span
        aria-hidden
        className={`relative grid place-items-center rounded-full pl-[2px] ${disc ? "bg-[var(--poster-disc)] backdrop-blur-sm" : ""} ${large ? "size-14 text-[20px]" : "size-6 text-[10px]"}`}
      >
        {"\u25B6\uFE0E"}
      </span>
    </div>
  );
}
