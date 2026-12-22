import type { ScriptSection } from "@/lib/tasks";

// The teleprompter's settings (kept on this device) and the maths behind its pace.

export const ALIGNS = ["left", "center", "right"] as const;
export const FONTS = ["sans", "serif", "wide"] as const;
export const READING_LINES = ["off", "high", "middle"] as const;
export const COUNTDOWNS = [0, 3, 5] as const;

export type PrompterSettings = {
  /** Words per minute: the same reading pace whatever the text size or column width. */
  speed: number;
  /** Text size in px. */
  size: number;
  /** Column width, % of the screen. */
  width: number;
  /** Where the column stands when it's narrower than the screen: 0 left, 50 middle, 100 right. */
  position: number;
  /** Line spacing. */
  leading: number;
  align: (typeof ALIGNS)[number];
  font: (typeof FONTS)[number];
  bold: boolean;
  line: (typeof READING_LINES)[number];
  countdown: (typeof COUNTDOWNS)[number];
  mirror: boolean;
  /** Show the parts' names (Hook, Body, CTA). */
  labels: boolean;
};

export const RANGES = {
  speed: { min: 40, max: 300, step: 5 },
  size: { min: 20, max: 160, step: 2 },
  width: { min: 30, max: 100, step: 5 },
  position: { min: 0, max: 100, step: 5 },
  leading: { min: 1, max: 2, step: 0.1 },
} as const;
export type RangeKey = keyof typeof RANGES;

/** Text that suits the screen it opens on: about five words a line on a laptop, three or four on a phone. */
export function defaultSettings(screenWidth: number): PrompterSettings {
  const phone = screenWidth < 700;
  return {
    speed: 130,
    size: clampTo("size", phone ? 36 : screenWidth * 0.05),
    width: phone ? 100 : 80,
    position: 50,
    leading: 1.4,
    align: "left",
    font: "sans",
    bold: true,
    line: "high",
    countdown: 3,
    mirror: false,
    labels: true,
  };
}

/** Rounds to the setting's step and keeps it in its range. */
export function clampTo(key: RangeKey, value: number): number {
  const { min, max, step } = RANGES[key];
  const stepped = min + Math.round((value - min) / step) * step;
  return Number(Math.min(max, Math.max(min, stepped)).toFixed(2));
}

/** What was saved on this device, field by field: anything missing or out of range falls back to the default. */
export function parseSettings(raw: string | null, defaults: PrompterSettings): PrompterSettings {
  let saved: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(raw ?? "");
    if (!value || typeof value !== "object") return defaults;
    saved = value as Record<string, unknown>;
  } catch {
    return defaults;
  }
  const range = (key: RangeKey) => (typeof saved[key] === "number" && Number.isFinite(saved[key]) ? clampTo(key, saved[key]) : defaults[key]);
  const flag = (key: "bold" | "mirror" | "labels") => (typeof saved[key] === "boolean" ? saved[key] : defaults[key]);
  const pick = <T,>(options: readonly T[], value: unknown, fallback: T) => options.find((o) => o === value) ?? fallback;
  return {
    speed: range("speed"),
    size: range("size"),
    width: range("width"),
    position: range("position"),
    leading: range("leading"),
    align: pick(ALIGNS, saved.align, defaults.align),
    font: pick(FONTS, saved.font, defaults.font),
    bold: flag("bold"),
    line: pick(READING_LINES, saved.line, defaults.line),
    countdown: pick(COUNTDOWNS, saved.countdown, defaults.countdown),
    mirror: flag("mirror"),
    labels: flag("labels"),
  };
}

/** The parts with something to read. */
export const spokenParts = (script: ScriptSection[]) => script.filter((s) => s.text.trim());

export const countWords = (parts: ScriptSection[]) => parts.reduce((n, s) => n + s.text.trim().split(/\s+/).filter(Boolean).length, 0);

/** Pixels per second that take `words` words over `height` px of text at `wpm` words a minute. */
export function scrollSpeed(height: number, words: number, wpm: number): number {
  return words > 0 && height > 0 ? (height / words) * (wpm / 60) : 0;
}

/** Seconds as "1:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
