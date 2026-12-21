"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { ScrollStrip } from "./ScrollStrip";

type Thumb = { x: number; y: number; w: number; h: number };

export type SegmentItem = {
  key: string;
  label: string;
  active: boolean;
  /** A link (state in the URL) … */
  href?: string;
  /** … or a button (state in the component). */
  onClick?: () => void;
  /** A coloured dot before the label (e.g. a post type). */
  dot?: string;
  /** A count after the label. */
  count?: number;
};

/**
 * The one control for picking one of a few options (design "Moji / Svi", "Mesec / Nedelja", filters):
 * every filter row in the app uses it, so they all look and behave the same.
 */
export function Segmented({
  items,
  full = false,
  size = "md",
  scroll = false,
  nowrap = false,
}: {
  items: SegmentItem[];
  full?: boolean;
  size?: "sm" | "md" | "lg";
  /** One row in its own sideways-scrolling strip. */
  scroll?: boolean;
  /** One row, never shrinking (for a row of several controls that scrolls as a whole). */
  nowrap?: boolean;
}) {
  const activeKey = items.find((it) => it.active)?.key;
  // The option you just clicked lights up at once, before a link's page arrives; the real state takes over after.
  // Forgotten as soon as the real state changes (the page arrived, or Back went elsewhere).
  const [picked, setPicked] = useState<string | null>(null);
  const [seen, setSeen] = useState(activeKey);
  if (seen !== activeKey) {
    setSeen(activeKey);
    setPicked(null);
  }
  const shownKey = picked ?? activeKey;

  // The solid pill is one element that slides to the option you pick. Until it's measured (server render, first
  // paint) the active option draws its own pill, so nothing flashes.
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<Thumb | null>(null);
  const [glide, setGlide] = useState(false);
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = (resized: boolean) => {
      const on = el.querySelector<HTMLElement>("[data-seg-on]");
      // Hidden (display: none) measures as nothing: let the option draw its own pill until it shows.
      const ok = on && on.offsetWidth > 0;
      setThumb(ok ? { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight } : null);
      // A resize moves the pill at once; only a pick slides it.
      if (resized || !ok) setGlide(false);
    };
    measure(false);
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) first = false;
      else measure(true);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [shownKey, items.length]);
  useLayoutEffect(() => {
    if (!thumb || glide) return;
    const id = requestAnimationFrame(() => setGlide(true));
    return () => cancelAnimationFrame(id);
  }, [thumb, glide]);

  const pick = (key: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    setPicked(key);
  };

  // A pill track on glass with the active option as a solid pill inside it.
  const sz = `rounded-full ${size === "lg" ? "h-11 px-4 text-[15px]" : size === "sm" ? "h-[34px] px-3 text-[13px] max-lg:h-11 max-lg:px-3.5" : "h-9 px-4 text-[14px]"}`;
  // scroll: one row that slides sideways when it doesn't fit (phones), instead of wrapping onto a second line.
  const control = (
    <div
      ref={track}
      className={`glass-chip relative isolate gap-0.5 rounded-full p-[3px] ${size === "sm" ? "max-lg:p-0" : ""} ${full ? "grid p-1" : `inline-flex ${scroll || nowrap ? "flex-none flex-nowrap" : "max-w-full flex-wrap"}`}`}
      style={full ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {thumb && (
        <span
          aria-hidden
          className={`pointer-events-none absolute left-0 top-0 -z-10 rounded-full bg-seg shadow-[var(--shadow-seg)] ${
            glide ? "transition-[translate,width,height] duration-300 ease-[var(--ease-out)]" : ""
          }`}
          style={{ translate: `${thumb.x}px ${thumb.y}px`, width: thumb.w, height: thumb.h }}
        />
      )}
      {items.map((it) => {
        const on = it.key === shownKey;
        const cls = `relative flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors duration-[var(--dur-fast)] ${sz} ${
          on ? `text-seg-ink ${thumb ? "" : "bg-seg shadow-[var(--shadow-seg)]"}` : "text-ink2 hover:text-ink"
        }`;
        const body = (
          <>
            {it.dot && <span className="size-2 flex-none rounded-full" style={{ background: it.dot }} />}
            {it.label}
            {it.count !== undefined && <span className={on ? "opacity-70" : "text-ink3"}>{it.count}</span>}
          </>
        );
        return it.href !== undefined ? (
          <Link key={it.key} href={it.href} scroll={false} aria-current={it.active ? "true" : undefined} data-seg-on={on || undefined} onClick={pick(it.key)} className={cls}>
            {body}
          </Link>
        ) : (
          <button key={it.key} type="button" onClick={it.onClick} aria-pressed={it.active} data-seg-on={on || undefined} className={cls}>
            {body}
          </button>
        );
      })}
    </div>
  );
  return scroll ? <ScrollStrip activeKey={activeKey} className="no-scrollbar -mx-1 max-w-full overflow-x-auto px-1">{control}</ScrollStrip> : control;
}
