import type { Arrival } from "@/lib/shoot-pdf";
import { displayLabel } from "@/lib/script-text";
import type { ScriptSection } from "@/lib/tasks";

export type ShootDocumentText = {
  /** "Tuesday, 22.12.2026, 10:00 – 16:00" */
  when: string;
  arrivals: string;
  plan: string;
  scripts: string;
  noTime: string;
  nobody: string;
  empty: string;
  /** "3 videos" */
  count: (n: number) => string;
};
export type ShootDocumentVideo = { id: string; title: string; time: string | null; who: string | null; location: string | null; script: ScriptSection[] };

const INK = "text-[#1c1a1b]";
const SOFT = "text-[#5e5a5c]";
const RULE = "border-[#1c1a1b]/15";

/**
 * The shoot day as a paper document for the people who come to it: who comes when, then the videos in order, and
 * their scripts if asked for. The same facts as the view-only link: the team's notes and references stay out.
 * [data-start] marks where a new page may begin; [data-lines] is text that may also break between its lines.
 */
export function ShootDocument({ client, location, people, videos, withScripts, text: t }: { client: string; location: string | null; people: Arrival[]; videos: ShootDocumentVideo[]; withScripts: boolean; text: ShootDocumentText }) {
  const heading = (label: string) => <h2 className="mb-2.5 break-after-avoid text-[20px] font-bold leading-tight">{label}</h2>;
  const scripted = withScripts ? videos.filter((v) => v.script.some((s) => s.text.trim())) : [];
  return (
    <article className={`flex flex-col gap-9 bg-white text-[14px] leading-[1.45] ${INK}`}>
      <header className="flex items-start justify-between gap-8">
        <div className="flex min-w-0 flex-col gap-2.5">
          <h1 className="display text-[32px] leading-none [overflow-wrap:anywhere]">{client}</h1>
          <p className="text-[18px] font-semibold leading-snug">
            {t.when}
            {location && <span className={`block font-normal ${SOFT}`}>{location}</span>}
          </p>
        </div>
        <img src="/brand/invoice-logo.png" alt="Slate n' Frame" className="size-[72px] flex-none" />
      </header>

      {people.some((p) => p.time) && (
        <section data-start className="break-inside-avoid">
          {heading(t.arrivals)}
          <div className="grid grid-cols-2 gap-x-10">
            {people.map((p) => (
              <div key={p.name} className={`flex items-baseline gap-4 border-t py-2 ${RULE}`}>
                <span className="w-[52px] flex-none text-[18px] font-bold tabular-nums">{p.time || "–"}</span>
                <span className="min-w-0 flex-1 text-[18px] font-medium leading-snug [overflow-wrap:anywhere]">{p.name}</span>
                <span className={`flex-none text-[14px] ${SOFT}`}>{t.count(p.videos)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section data-start>
        {heading(t.plan)}
        {videos.length ? (
          <div role="table" className="flex flex-col">
            {videos.map((v, i) => (
              <div key={v.id} role="row" data-start={i > 0 ? "" : undefined} className={`grid break-inside-avoid grid-cols-[84px_minmax(0,1fr)_200px] items-baseline gap-4 border-t py-2.5 ${RULE}`}>
                <span role="cell" className={v.time ? "text-[18px] font-bold tabular-nums" : `text-[14px] ${SOFT}`}>{v.time ?? t.noTime}</span>
                <span role="cell" className="text-[18px] font-medium leading-snug [overflow-wrap:anywhere]">
                  {v.title}
                  {v.location && v.location !== location && <span className={`block text-[14px] font-normal ${SOFT}`}>{v.location}</span>}
                </span>
                <span role="cell" className={`text-[16px] leading-snug [overflow-wrap:anywhere] ${v.who ? "" : SOFT}`}>{v.who ?? t.nobody}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className={`text-[16px] ${SOFT}`}>{t.empty}</p>
        )}
      </section>

      {scripted.length > 0 && (
        <section data-start>
          {heading(t.scripts)}
          <div className="flex flex-col gap-6">
            {scripted.map((v, i) => {
              const parts = v.script.filter((s) => s.text.trim());
              return (
                <div key={v.id} data-start={i > 0 ? "" : undefined} className={`flex flex-col gap-3 border-t pt-3 ${RULE}`}>
                  <div className="flex break-after-avoid flex-col gap-0.5">
                    <h3 className="text-[18px] font-bold leading-snug [overflow-wrap:anywhere]">{v.title}</h3>
                    <span className={`text-[14px] ${SOFT}`}>{[v.time, v.who].filter(Boolean).join(", ")}</span>
                  </div>
                  {parts.map((s, k) => (
                    <div key={k} data-start={k > 0 ? "" : undefined} className="grid grid-cols-[84px_minmax(0,1fr)] items-baseline gap-4">
                      <span className={`text-[14px] font-semibold ${SOFT}`}>{displayLabel(s.label)}</span>
                      <p data-lines className="whitespace-pre-wrap text-[16px] leading-[1.55] [overflow-wrap:anywhere]">
                        {s.text.trim()}
                      </p>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
}
