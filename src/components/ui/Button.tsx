import Link from "next/link";
import type { ComponentProps } from "react";

// Port of the design system's <Button>: uppercase DM Sans 500, tracked label, pill shaped.
// Rust primary with a lit top edge that lifts a touch on hover (see globals.css); secondary is glass like the
// menus and chips. No scale on press.
type Variant = "primary" | "secondary" | "ghost";
// xs: inline, next to a 36px field inside a panel. touch: the main action on a phone screen (56px).
type Size = "xs" | "sm" | "md" | "lg" | "touch";

const base =
  "inline-flex items-center justify-center gap-2.5 whitespace-nowrap rounded-full border font-medium uppercase tracking-[0.14em] transition-[color,background-color,border-color,filter] duration-[var(--dur-fast)] ease-[var(--ease-standard)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent border-transparent text-charcoal shadow-[var(--shadow-accent)] active:brightness-95",
  secondary:
    "glass-chip border-transparent text-ink",
  ghost: "bg-transparent border-transparent text-ink2 hover:text-ink",
};

const sizes: Record<Size, string> = {
  xs: "h-9 px-3.5 text-[12px]",
  sm: "h-10 px-[1.1rem] text-[13px]",
  md: "h-12 px-7 text-[15px]",
  lg: "h-[52px] px-9 text-[18px]",
  touch: "h-14 px-6 text-[15px]",
};

type Common = { variant?: Variant; size?: Size; className?: string };

export function buttonClass({ variant = "primary", size = "md", className }: Common = {}) {
  return [base, variants[variant], sizes[size], className].filter(Boolean).join(" ");
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: Common & ComponentProps<"button">) {
  return <button type={type} className={buttonClass({ variant, size, className })} {...props} />;
}

export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: Common & ComponentProps<typeof Link>) {
  return <Link className={buttonClass({ variant, size, className })} {...props} />;
}
