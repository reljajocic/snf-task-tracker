"use client";

import { useState, type ReactNode } from "react";
import { chipClass } from "./bits";

export function Pill({
  selected,
  onClick,
  children,
  size = "md",
  disabled,
}: {
  selected: boolean;
  onClick?: () => void;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
}) {
  const sz = size === "sm" ? "h-[30px] px-2.5 text-[12px]" : size === "lg" ? "h-[38px] px-3.5 text-[14px]" : "h-[34px] px-3 text-[13px]";
  // A short pop when you pick it: the count remounts the inner span, so every pick plays it again.
  const [pop, setPop] = useState(0);
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => {
        setPop((n) => n + 1);
        onClick?.();
      }}
      className={chipClass(selected, sz)}
    >
      <span key={pop} className={`inline-flex items-center gap-2 ${pop ? "snf-pop" : ""}`}>
        {children}
      </span>
    </button>
  );
}
