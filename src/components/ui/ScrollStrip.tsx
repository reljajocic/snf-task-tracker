"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * A row that slides sideways when it doesn't fit, scrolled so the chosen item shows: a tab at the end of the row
 * (the bank's Posted, Dropped) would otherwise sit off screen on a phone. Moves only the row, never the page.
 */
export function ScrollStrip({ children, className, activeKey }: { children: ReactNode; className: string; /** Scrolls when this changes (and on mount), so a row someone slid by hand stays put. */ activeKey?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    const active = row?.querySelector<HTMLElement>('[aria-current="true"], [aria-pressed="true"]');
    if (!row || !active) return;
    const r = row.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    if (a.left < r.left || a.right > r.right) row.scrollLeft += a.left - r.left - (r.width - a.width) / 2;
  }, [activeKey]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
