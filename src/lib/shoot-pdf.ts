import { splitNames } from "@/lib/names";

// The shoot day on paper (PDF): what goes in it, and where its pages break.

export type Arrival = { time: string; name: string; videos: number };

/** Who comes when: each person once, at the time of their first video, earliest first. */
export function arrivals(videos: { shoot_time: string | null; on_camera: string | null }[]): Arrival[] {
  const people = new Map<string, Arrival>();
  for (const v of videos) {
    for (const name of splitNames(v.on_camera)) {
      const key = name.toLocaleLowerCase();
      const seen = people.get(key);
      const time = v.shoot_time ?? "";
      if (!seen) people.set(key, { time, name, videos: 1 });
      else {
        seen.videos += 1;
        if (time && (!seen.time || time < seen.time)) seen.time = time;
      }
    }
  }
  // People whose videos have no time yet go last.
  return [...people.values()].sort((a, b) => (a.time || "99").localeCompare(b.time || "99") || a.name.localeCompare(b.name));
}

/** The file's name: "Klijent snimanje 22.12.2026". */
export const shootFileName = (client: string, word: string, date: string) => `${client} ${word} ${date}`.replace(/["/\\:*?<>|]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Where each page starts, for a document `height` tall on pages with `room` for content. A page starts at the top of
 * a block (`blocks`: a row, a script part) unless that leaves more than half of the one before empty; then between two
 * lines of text (`lines`), so no line is ever cut in half.
 */
export function pageStarts(height: number, room: number, blocks: number[], lines: number[]): number[] {
  const starts = [0];
  for (let at = 0; height - at > room; ) {
    const last = (from: number[], after: number) => Math.max(-1, ...from.filter((y) => y > after && y <= at + room));
    const next = [last(blocks, at + room / 2), last(lines, at), last(blocks, at)].find((y) => y > 0) ?? at + room;
    starts.push(next);
    at = next;
  }
  return starts;
}
