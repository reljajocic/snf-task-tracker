"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link that loads the whole page (its data too) as soon as the pointer comes over it. That's usually 100–300 ms
 * before the click, so the page is often there by the time you click. Until then it prefetches what a plain Link
 * does (the page's frame). Not on touch or keyboard focus: the link mounts again when you show intent (Next reads
 * `prefetch` only on mount), and doing that mid-tap or on focus would lose the tap or the focus.
 */
export function IntentLink({ prefetch, onPointerEnter, ...props }: ComponentProps<typeof Link>) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      key={intent ? "intent" : "idle"}
      {...props}
      // prefetch={false} stays off (links that open a window over the page have nothing to load ahead).
      prefetch={prefetch === false ? false : intent ? true : prefetch}
      onPointerEnter={(e) => {
        // A real mouse only (a tap sends pointer events too), and never while the link has focus.
        if (e.pointerType === "mouse" && document.activeElement !== e.currentTarget) setIntent(true);
        onPointerEnter?.(e);
      }}
    />
  );
}
