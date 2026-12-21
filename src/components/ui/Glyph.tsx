// Small control glyphs (chevrons, close, add, move) drawn in the same stroke as the nav icons, so every
// arrow and × in the app is the same shape and weight instead of a font character at whatever size.
import type { SVGProps } from "react";

const PATHS = {
  down: "M4 6.25 8 10.25l4-4",
  up: "M4 9.75 8 5.75l4 4",
  left: "M9.75 4 5.75 8l4 4",
  right: "M6.25 4l4 4-4 4",
  close: "M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5",
  plus: "M8 3.25v9.5M3.25 8h9.5",
  arrowUp: "M8 13V3.5M4 7.25 8 3.25l4 4",
  arrowDown: "M8 3v9.5M4 8.75l4 4 4-4",
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({
  name,
  size = 16,
  strokeWidth = 1.7,
  ...props
}: { name: GlyphName; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
      className={`flex-none ${props.className ?? ""}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
