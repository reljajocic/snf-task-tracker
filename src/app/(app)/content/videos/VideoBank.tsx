"use client";

import { ScriptDecisionBadge } from "@/components/tasks/ScriptDecisionBadge";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { addVideosToShoot, removeFromShoot } from "@/app/(app)/content/shoots/actions";
import { updateTask } from "@/app/(app)/task-actions";
import { DatePicker } from "@/components/tasks/DatePicker";
import { ReshootBadge, ReturnToIdeas } from "@/components/tasks/Reshoot";
import { TaskLink } from "@/components/tasks/links";
import { formatDate, type IsoDate } from "@/lib/dates";
import { pendingReshoot, type Task } from "@/lib/tasks";
import { PostTags } from "@/components/tasks/tags";
import { FORMATS, FORMAT_COLOR, type PostFormat, pillar } from "@/lib/formats";
import { Segmented } from "@/components/ui/Segmented";
import { ScriptLabel } from "@/components/tasks/ScriptLabel";
import { ItemDates } from "@/components/tasks/item-bits";
import { StatusMenu } from "@/components/tasks/StatusMenu";
import { displayLabel } from "@/lib/script-text";

const stretched = "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:shadow-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)] after:rounded-lg";

type Shoot = { id: string; date: IsoDate; location: string | null };

/** One shelf of the video bank, with the move that takes a video to the next step. */
export function VideoBank({ tab, videos, shoots, today }: { tab: "ideas" | "shoot" | "ready" | "scheduled" | "review" | "posted" | "dropped"; videos: Task[]; shoots: Shoot[]; today: IsoDate }) {
  const t = useTranslations("bank");
  const tf = useTranslations("format");
  const tAll = useTranslations();
  const [type, setType] = useState<string | null>(null);
  const [format, setFormat] = useState<PostFormat | null>(null);
  const [location, setLocation] = useState<string | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const [shootFilter, setShootFilter] = useState<string>("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "title">("newest");
  const [q, setQ] = useState("");
  // Phones: search, sort, shoot and tags sit behind "Filters" so the posts come first.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const parts = (v: Task) => v.script.filter((sec) => sec.text.trim());
  const [, startTransition] = useTransition();

  const run = (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    startTransition(async () => {
      await fn();
      setBusy(null);
    });
  };

  const types = [...new Set(videos.map((v) => pillar(v.content_type)).filter(Boolean))] as string[];
  const formats = FORMATS.filter((f) => videos.some((v) => v.format === f));
  const locations = [...new Set(videos.map((v) => v.location).filter(Boolean))] as string[];
  const profiles = [...new Set(videos.map((v) => v.profile).filter(Boolean))] as string[];
  // Shoot days these videos came from (newest first), for the "which shoot" filter.
  const shootOptions = [...new Map(videos.filter((v) => v.shoot).map((v) => [v.shoot!.id, v.shoot!])).values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const needle = norm(q.trim());
  const when = (v: Task) => (tab === "posted" ? (v.published_at ?? v.publish_date) : tab === "review" || tab === "scheduled" ? (v.publish_date ?? "9999") : null) ?? v.shoot?.date ?? v.dropped_at ?? v.created_at.slice(0, 10);
  // Scheduled and In review: the default order is the soonest posting first (what's next), not the newest.
  const soonestFirst = tab === "review" || tab === "scheduled";
  const shown = videos
    .filter(
      (v) =>
        (!format || v.format === format) &&
        (!type || pillar(v.content_type) === type) &&
        (!location || v.location === location) &&
        (!profile || v.profile === profile) &&
        (shootFilter === "all" || (shootFilter === "none" ? !v.shoot : v.shoot?.id === shootFilter)) &&
        (!needle || norm([v.title, v.on_camera ?? "", ...v.script.map((sec) => sec.text)].join(" ")).includes(needle)),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title)
        : (sort === "oldest") !== soonestFirst
          ? when(a).localeCompare(when(b))
          : when(b).localeCompare(when(a)),
    );
  const activeFilters = [needle, type, location, profile, shootFilter !== "all", sort !== "newest"].filter(Boolean).length;
  // Phones: the two selects share a row under the search field (they used to take a row each).
  const selectCls = "glass-chip h-9 min-w-0 flex-1 cursor-pointer appearance-none rounded-full border border-line2 bg-transparent px-3.5 text-[13px] font-medium text-ink2 outline-none hover:text-ink sm:flex-none";
  const chip = (active: boolean) =>
    `h-8 flex-none cursor-pointer whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold tracking-[0.08em] ${active ? "border-seg bg-seg text-seg-ink" : "border-line2 text-ink2 hover:text-ink"}`;
  const action = "h-8 cursor-pointer whitespace-nowrap rounded-md border border-line2 bg-transparent px-2.5 text-[13px] font-medium text-ink2 hover:border-ink3 hover:text-ink disabled:opacity-50";

  // The shoot's date is in the dates; this only says what the date alone doesn't: it wasn't shot, or it was dropped.
  const meta = (v: Task) => {
    if (tab === "dropped") return v.dropped_at ? t("droppedOn", { date: formatDate(v.dropped_at) }) : "";
    // Only when it went out on another day than planned (the planned one is in the dates).
    if (tab === "posted") return v.published_at && v.published_at !== v.publish_date ? t("postedOn", { date: formatDate(v.published_at) }) : "";
    if (tab === "shoot" && v.shoot && v.shoot.date < today) return t("notShotOn", { date: formatDate(v.shoot.date) });
    return "";
  };

  return (
    <div className="flex flex-col gap-4 px-5 pb-[calc(120px+env(safe-area-inset-bottom))] pt-5 lg:px-10 lg:pb-12">
      {/* Post type first, like everywhere else: the quickest way to split the bank. */}
      {formats.length > 1 && (
        <Segmented
          size="sm"
          scroll
          items={[null, ...formats].map((f) => ({
            key: f ?? "all",
            label: f ? tf(f) : tAll("schedule.allFormats"),
            active: format === f,
            onClick: () => setFormat(f),
            dot: f ? FORMAT_COLOR[f] : undefined,
            count: f ? videos.filter((v) => v.format === f).length : undefined,
          }))}
        />
      )}
      <div className="flex items-center gap-3 sm:hidden">
        <button type="button" onClick={() => setFiltersOpen((o) => !o)} className={`glass-chip h-10 cursor-pointer rounded-full border px-4 text-[14px] font-medium ${activeFilters ? "border-ink2 text-ink" : "border-line2 text-ink2"}`}>
          {activeFilters ? tAll("list.filtersN", { count: activeFilters }) : tAll("list.filters")}
        </button>
        {activeFilters > 0 && <span className="text-[13px] text-ink3">{t("matching", { count: shown.length })}</span>}
      </div>
      <div className={`flex-col gap-4 ${filtersOpen ? "flex" : "hidden"} sm:flex`}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search")}
            className="h-9 w-full rounded-full border border-line2 bg-transparent px-4 text-[14px] text-ink outline-none focus:border-accent sm:w-auto sm:min-w-[200px] sm:max-w-[320px] sm:flex-1"
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={t("sort")} className={selectCls}>
            <option value="newest">{t(tab === "posted" ? "sortNewestPosted" : soonestFirst ? "sortSoonestPosting" : "sortNewest")}</option>
            <option value="oldest">{t(tab === "posted" ? "sortOldestPosted" : soonestFirst ? "sortLatestPosting" : "sortOldest")}</option>
            <option value="title">{t("sortTitle")}</option>
          </select>
          {shootOptions.length > 0 && (
            <select value={shootFilter} onChange={(e) => setShootFilter(e.target.value)} aria-label={t("shootFilter")} className={`${selectCls} ${shootFilter !== "all" ? "border-ink2 text-ink" : ""}`}>
              <option value="all">{t("allShoots")}</option>
              {shootOptions.map((sh) => (
                <option key={sh.id} value={sh.id}>
                  {formatDate(sh.date)}
                  {sh.location ? `, ${sh.location}` : ""}
                </option>
              ))}
              {videos.some((v) => !v.shoot) && <option value="none">{t("noShoot")}</option>}
            </select>
          )}
          {(q || shootFilter !== "all") && <span className="text-[13px] text-ink3">{t("matching", { count: shown.length })}</span>}
        </div>
        {(types.length > 1 || locations.length > 1 || profiles.length > 1) && (
          // Phones: one row that slides sideways (wrapped, the chips took three rows before the first post).
          <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">
            {profiles.length > 1 && (
              <>
                {profiles.map((x) => (
                  <button key={x} type="button" onClick={() => setProfile(profile === x ? null : x)} className={chip(profile === x)}>
                    {x}
                  </button>
                ))}
                <span className="mx-1 h-8 w-px bg-line2" />
              </>
            )}
            {types.map((x) => (
              <button key={x} type="button" onClick={() => setType(type === x ? null : x)} className={chip(type === x)}>
                {x}
              </button>
            ))}
            {types.length > 1 && locations.length > 1 && <span className="mx-1 h-8 w-px bg-line2" />}
            {locations.map((x) => (
              <button key={x} type="button" onClick={() => setLocation(location === x ? null : x)} className={chip(location === x)}>
                {x}
              </button>
            ))}
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line2 px-4 py-10 text-center text-[14px] text-ink3">{t(`empty.${tab}`)}</p>
      ) : (
        // Very wide screens: two columns of posts instead of rows stretched across the whole screen.
        <div className="snf-stack 3xl:grid 3xl:grid-cols-2 3xl:items-start">
          {shown.map((v) => {
            const first = v.script.find((s) => s.text.trim());
            const m = meta(v);
            const disabled = busy === v.id;
            return (
              <div key={v.id} className={`flex flex-col gap-3 px-4 py-3.5 ${disabled ? "opacity-60" : ""}`}>
               {/* The usual order: title and where it belongs, status, dates; then what this shelf does with it. */}
               <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <TaskLink id={v.id} className={`text-[15px] font-medium leading-snug text-ink hover:underline ${stretched}`}>
                    {v.title}
                  </TaskLink>
                  <span className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] text-ink3">
                    <PostTags format={v.format} type={v.content_type} formatLabel={tf(v.format)} />
                    {v.profile && <span>{v.profile}</span>}
                    {v.on_camera && <span>{v.on_camera}</span>}
                    {v.location && <span>{v.location}</span>}
                    {m && (tab === "shoot" && v.shoot && v.shoot.date < today ? <span className="text-red-ink">{m}, {t("shootPassed")}</span> : <span>{m}</span>)}
                  </span>
                  {v.script_decision && <ScriptDecisionBadge decision={v.script_decision} />}
                  {tab === "ideas" && pendingReshoot(v) && <ReshootBadge attempt={pendingReshoot(v)!} />}
                  {first && !open.has(v.id) && (
                    <span className="line-clamp-2 max-w-[720px] text-[13px] leading-snug text-ink2">
                      {first.label && <span className="mr-1.5 font-semibold text-ink3">{displayLabel(first.label)}</span>}
                      {first.text}
                    </span>
                  )}
                </div>
                <span className="relative flex flex-wrap items-center gap-x-5 gap-y-2">
                  <span className="w-[150px] flex-none">
                    <StatusMenu task={v} today={today} size="sm" />
                  </span>
                  {/* Fixed slots, so the dates line up down the shelf. */}
                  <ItemDates task={v} today={today} />
                </span>

                <div className="relative flex flex-none flex-wrap items-center gap-2">
                  {/* Only what still needs a shoot: ideas, and leftovers whose shoot has passed. */}
                  {(tab === "ideas" || (tab === "shoot" && v.shoot !== null && v.shoot.date < today)) &&
                    shoots.some((s) => s.id !== v.shoot_id) && (
                    <select
                      value=""
                      disabled={disabled}
                      aria-label={t("toShoot")}
                      onChange={(e) => e.target.value && run(v.id, () => addVideosToShoot(e.target.value, [{ id: v.id, time: null }]))}
                      className={`${action} appearance-none`}
                    >
                      <option value="">{t("toShoot")}</option>
                      {shoots
                        .filter((s) => s.id !== v.shoot_id)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {formatDate(s.date)}
                            {s.location ? `, ${s.location}` : ""}
                          </option>
                        ))}
                    </select>
                  )}
                  {tab === "shoot" && (
                    <button type="button" disabled={disabled} onClick={() => run(v.id, () => removeFromShoot(v.id))} className={action}>
                      {t("backToIdeas")}
                    </button>
                  )}
                  {tab === "ready" && (
                    <DatePicker
                      value={null}
                      today={today}
                      disabled={disabled}
                      align="right"
                      emptyLabel={t("schedule")}
                      onChange={(d) => d && run(v.id, () => updateTask(v.id, { publish_date: d }))}
                    />
                  )}
                  {tab === "dropped" ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => run(v.id, () => updateTask(v.id, { dropped_at: null, status: "todo" }))}
                      className={action}
                    >
                      {t("restore")}
                    </button>
                  ) : tab === "posted" || tab === "review" || tab === "scheduled" ? null : (
                    <button type="button" disabled={disabled} onClick={() => run(v.id, () => updateTask(v.id, { dropped_at: today }))} className={`${action} text-ink3`}>
                      {t("drop")}
                    </button>
                  )}
                </div>
               </div>
                {(tab === "shoot" || tab === "ready") && <ReturnToIdeas taskId={v.id} onDone={() => {}} className="self-start" />}
                {parts(v).length > 0 && (
                  <>
                    {open.has(v.id) && (
                      // The whole script, part by part, readable without opening the video.
                      <div className="flex max-w-[820px] flex-col gap-3 border-t border-line pt-3.5">
                        {parts(v).map((sec, i) => (
                          <div key={i} className="flex flex-col gap-1.5 border-l-2 border-accent/60 pl-3">
                            <ScriptLabel label={sec.label} tight />
                            <span className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{sec.text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <button type="button" onClick={() => toggle(v.id)} className="cursor-pointer self-start text-[13px] font-medium text-rust-ink hover:underline">
                      {open.has(v.id) ? t("hideScript") : t("showScript", { count: parts(v).length })}
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
