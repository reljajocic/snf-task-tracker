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
  minus: "M3.25 8h9.5",
  play: "M5 3.25v9.5L12.5 8z",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  toTop: "M3.5 3h9M8 13V6M4.75 9 8 5.75 11.25 9",
  sliders: "M2.5 5h5M11.5 5h2M2.5 11h2M8.5 11h5M9.5 3.25v3.5M6.5 9.25v3.5",
  expand: "M6 2.75H2.75V6M10 2.75h3.25V6M13.25 10v3.25H10M6 13.25H2.75V10",
  shrink: "M2.75 6H6V2.75M13.25 6H10V2.75M10 13.25V10h3.25M6 13.25V10H2.75",
  prompter: "M2.25 2.75h11.5v8H2.25zM5 5.5h6M5 8h3.5M5.5 13.5h5",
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
