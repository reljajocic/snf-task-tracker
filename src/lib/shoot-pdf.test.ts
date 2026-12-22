import { describe, expect, it } from "vitest";
import { arrivals, pageStarts, shootFileName } from "./shoot-pdf";

const v = (shoot_time: string | null, on_camera: string | null) => ({ shoot_time, on_camera });

describe("arrivals", () => {
  it("lists each person once, at their first video", () => {
    expect(arrivals([v("11:00", "Marko, Ana"), v("10:00", "ana"), v(null, "Luka"), v("09:30", null)])).toEqual([
      { time: "10:00", name: "Ana", videos: 2 },
      { time: "11:00", name: "Marko", videos: 1 },
      { time: "", name: "Luka", videos: 1 },
    ]);
  });
});

describe("pageStarts", () => {
  it("keeps a short day on one page", () => expect(pageStarts(900, 1000, [100, 500], [])).toEqual([0]));
  it("starts a page at a block", () => expect(pageStarts(2100, 1000, [0, 400, 950, 1300, 1900], [980])).toEqual([0, 950, 1900]));
  it("breaks a long text between lines", () => expect(pageStarts(1900, 1000, [100, 1800], [940, 965, 990, 1015])).toEqual([0, 990]));
  it("always moves on", () => expect(pageStarts(2500, 1000, [], [])).toEqual([0, 1000, 2000]));
});

it("names the file without characters a disk refuses", () => {
  expect(shootFileName("Semaco/Dr.Sekiz", "snimanje", "22.12.2026")).toBe("Semaco Dr.Sekiz snimanje 22.12.2026");
});
