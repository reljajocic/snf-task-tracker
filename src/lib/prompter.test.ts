import { describe, expect, it } from "vitest";
import { clampTo, clock, countWords, defaultSettings, parseSettings, scrollSpeed, spokenParts } from "./prompter";

const defaults = defaultSettings(1440);

describe("prompter settings", () => {
  it("fall back to the defaults when nothing usable is saved", () => {
    for (const raw of [null, "", "not json", "null", "5"]) expect(parseSettings(raw, defaults)).toEqual(defaults);
  });
  it("keep what's valid and drop the rest, field by field", () => {
    const s = parseSettings(JSON.stringify({ speed: 9999, size: "big", align: "right", font: "comic", countdown: 0, mirror: true }), defaults);
    expect(s).toEqual({ ...defaults, speed: 300, align: "right", countdown: 0, mirror: true });
  });
  it("survive a save and load", () => {
    const s = { ...defaults, leading: 1.7, position: 85, line: "off" as const };
    expect(parseSettings(JSON.stringify(s), defaults)).toEqual(s);
  });
  it("step without rounding drift", () => {
    expect(clampTo("leading", 1.1 + 0.1 + 0.1)).toBe(1.3);
    expect(clampTo("speed", 41)).toBe(40);
  });
});

describe("prompter pace", () => {
  it("reads all the words in the time the pace gives", () => {
    // 130 words at 130 a minute: the whole height in 60 s, whatever the height is.
    expect(scrollSpeed(6000, 130, 130)).toBeCloseTo(100);
    expect(scrollSpeed(3000, 130, 130)).toBeCloseTo(50);
    expect(scrollSpeed(3000, 0, 130)).toBe(0);
  });
  it("counts only parts with text", () => {
    const parts = spokenParts([{ label: "HOOK", text: "Da li  znate\novo?" }, { label: "BODY", text: "  " }, { label: "", text: "Kraj." }]);
    expect(parts).toHaveLength(2);
    expect(countWords(parts)).toBe(5);
  });
  it("shows time as minutes and seconds", () => {
    expect([clock(0), clock(4.2), clock(65)]).toEqual(["0:00", "0:05", "1:05"]);
  });
});
