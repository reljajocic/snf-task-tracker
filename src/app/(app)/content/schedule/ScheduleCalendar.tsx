"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition, type DragEvent } from "react";
import { updateTask } from "@/app/(app)/task-actions";
import { TaskLink } from "@/components/tasks/links";
import { addDays, formatDate, isoWeek, startOfWeek, weekdayIndex, type IsoDate } from "@/lib/dates";
import { ITEM_STATUS_COLOR, itemStatus, type Task } from "@/lib/tasks";
import { PostTags } from "@/components/tasks/tags";
import { FORMAT_COLOR, pillar } from "@/lib/formats";
import { ShootMarker, type ScheduleShoot } from "./ShootMarker";
import { Segmented } from "@/components/ui/Segmented";

/** 2b: month grids of posts (the chosen month and the next, so the turn of the month is planned in one view);
 *  drag a video from "Shot, no date" (or another day) onto a day. */
export function ScheduleCalendar({
  month,
  videos,
  unscheduled,
  today,
  profile = null,
  shoots = [],
}: {
  month: IsoDate;
  videos: Task[];
  unscheduled: Task[];
  today: IsoDate;
  /** The profile being planned: a video without one gets it when it is put on a date. */
  profile?: string | null;
  /** The client's shoot days, shown on their dates. */
  shoots?: ScheduleShoot[];
}) {
  const t = useTranslations();
  const [, startTransition] = useTransition();
  const [over, setOver] = useState<IsoDate | "pool" | null>(null);
  const [picked, setPicked] = useState<IsoDate>(today.slice(0, 7) === month.slice(0, 7) ? today : month);
  const [items, move] = useOptimistic(videos, (cur, { id, date }: { id: string; date: IsoDate | null }) =>
    cur.map((v) => (v.id === id ? { ...v, publish_date: date } : v)),
  );

  const nextMonth = (m: IsoDate) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const monthCells = (m: IsoDate) => {
    const lastDay = addDays(nextMonth(m), -1);
    const weeks = Math.ceil((weekdayIndex(m) + Number(lastDay.slice(8, 10))) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => addDays(startOfWeek(m), i));
  };
  const months = [month, nextMonth(month)];
  const on = (d: IsoDate) => items.filter((v) => v.publish_date === d);
  const allPool = items.filter((v) => !v.publish_date && (v.phase ?? 0) < 5 && unscheduled.some((u) => u.id === v.id));
  // Filters for the pool only (what's being planned): words in the title, the content type, who is on camera.
  const [q, setQ] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [person, setPerson] = useState<string>("");
  const people = (v: Task) => (v.on_camera ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const types = [...new Set(allPool.map((v) => pillar(v.content_type)).filter((x): x is string => !!x))].sort();
  const persons = [...new Set(allPool.flatMap(people))].sort((a, b) => a.localeCompare(b));
  const pool = allPool.filter(
    (v) =>
      (!q.trim() || v.title.toLowerCase().includes(q.trim().toLowerCase())) &&
      (!type || pillar(v.content_type) === type) &&
      (!person || people(v).includes(person)),
  );
  const filtered = !!q.trim() || !!type || !!person;
  const clearFilters = () => {
    setQ("");
    setType(null);
    setPerson("");
  };

  const drop = (date: IsoDate | null) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/video-id");
    if (!id) return;
    // Put back in the pool: show the whole pool, so it can't vanish behind a filter.
    if (date === null) clearFilters();
    startTransition(async () => {
      move({ id, date });
      const claim = date && profile && ![...videos, ...unscheduled].find((v) => v.id === id)?.profile;
      await updateTask(id, claim ? { publish_date: date, profile } : { publish_date: date });
    });
  };
  const drag = (id: string) => (e: DragEvent) => {
    e.dataTransfer.setData("text/video-id", id);
    e.dataTransfer.effectAllowed = "move";
  };

  // In the shot-no-date column (big) titles are read, not just recognised: whole titles at reading size.
  const chip = (v: Task, big = false) => {
    return (
      <TaskLink
        key={v.id}
        id={v.id}
        draggable
        onDragStart={drag(v.id)}
        // The left edge in the format's colour: video, photo or carousel at a glance.
        style={{ borderLeftColor: FORMAT_COLOR[v.format] }}
        className={`flex cursor-grab flex-col rounded-sm border-l-[3px] bg-chip transition-colors duration-[var(--dur-fast)] hover:bg-line active:cursor-grabbing ${big ? "gap-1.5 px-3.5 py-3" : "gap-1 px-2 py-1.5"}`}
      >
        {/* The usual order, small: title, then tags and who's on camera; the dot is its status. */}
        <span className={`flex items-start gap-1.5 ${big ? "text-[15px] font-medium leading-snug" : "text-[12px] font-medium leading-tight"}`}>
          <span className="mt-[5px] size-[7px] flex-none rounded-full" style={{ background: ITEM_STATUS_COLOR[itemStatus(v)] }} />
          <span className={big ? "" : "line-clamp-2"}>{v.title}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <PostTags format={v.format} type={v.content_type} formatLabel={t(`format.${v.format}`)} />
          {v.on_camera && <span className={`truncate text-ink3 ${big ? "text-[13px]" : "text-[12px]"}`}>{v.on_camera}</span>}
        </span>
      </TaskLink>
    );
  };

  return (
    // The months one under the other (owner's choice: side by side left too much empty room); the room a wide
    // screen has left goes to "Shot, no date", whose posts fill two columns there.
    <div className="grid grid-cols-1 gap-6 px-5 pb-[calc(120px+env(safe-area-inset-bottom))] pt-4 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_300px] wide:grid-cols-[minmax(0,1fr)_clamp(320px,30vw,560px)] 3xl:grid-cols-[minmax(0,1fr)_minmax(560px,38%)] lg:px-10 lg:pb-6">
      <div className="grid min-w-0 grid-cols-1 gap-8">
        {months.map((mo) => (
          <div key={mo} className="flex min-w-0 flex-col">
            <span className="display pb-2.5 text-[16px] leading-none lg:text-[18px]">
              {t("month.name", { m: String(Number(mo.slice(5, 7))) })} {mo.slice(0, 4)}
            </span>
            <div className="grid grid-cols-[28px_repeat(7,minmax(0,1fr))] pb-2 text-[11px] font-semibold uppercase leading-none tracking-[0.12em] text-ink3">
              <span />
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <span key={d} className="pl-2">{t("weekday.short", { day: String(d) })}</span>
              ))}
            </div>
            {/* Desktop: every week at least 120px tall (both months alike); a busy week grows instead of squeezing. */}
            <div className="grid grid-cols-[28px_repeat(7,minmax(0,1fr))] border-l border-t border-line lg:auto-rows-[minmax(120px,auto)]">
              {monthCells(mo).map((d, i) => {
                const inMonth = d.slice(0, 7) === mo.slice(0, 7);
                const list = on(d);
                return (
                  <div key={d} className="contents">
                    {i % 7 === 0 && (
                      <span className="border-b border-r border-line pt-2 text-center text-[12px] font-semibold text-ink3">
                        {t("calendar.weekShort", { n: isoWeek(d) })}
                      </span>
                    )}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOver(d);
                      }}
                      onDragLeave={() => setOver((o) => (o === d ? null : o))}
                      onDrop={drop(d)}
                      onClick={() => setPicked(d)}
                      className={`flex min-h-[64px] flex-col gap-1 border-b border-r border-line p-1.5 ${
                        over === d ? "bg-rust-bg" : ""
                      } ${inMonth ? "" : "opacity-40"
                      } ${picked === d ? "max-lg:ring-1 max-lg:ring-inset max-lg:ring-ink2" : ""}`}
                    >
                      <span
                        className={`grid size-6 flex-none place-items-center rounded-full text-[12px] font-semibold ${
                          d === today ? "bg-accent text-charcoal" : inMonth ? "text-ink" : "text-ink3"
                        }`}
                      >
                        {Number(d.slice(8, 10))}
                      </span>
                      <div className="hidden flex-col gap-1 lg:flex">
                    {shoots.filter((sh) => sh.date === d).map((sh) => <ShootMarker key={sh.id} shoot={sh} label={t("shoots.shootDay")} />)}
                    {list.map((v) => chip(v))}
                  </div>
                      <div className="flex gap-0.5 lg:hidden">
                        {/* Phones: a shoot day is a small orange square next to the posts' dots. */}
                        {shoots.some((sh) => sh.date === d) && <span className="size-1.5 rounded-[1px] bg-accent" />}
                        {list.map((v) => (
                          <span key={v.id} className="size-1.5 rounded-full" style={{ background: ITEM_STATUS_COLOR[itemStatus(v)] }} />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* Mobile: list for the tapped day */}
        <div className="-mt-4 flex flex-col gap-2 lg:hidden">
          <span className="display text-[16px]">
            {t("weekday.long", { day: String(weekdayIndex(picked)) })}, {formatDate(picked)}
          </span>
          {shoots.filter((sh) => sh.date === picked).map((sh) => <ShootMarker key={sh.id} shoot={sh} label={t("shoots.shootDay")} />)}
          {on(picked).length ? on(picked).map((v) => chip(v)) : <span className="text-[14px] text-ink3">{t("schedule.freeSlot")}</span>}
        </div>
      </div>

      <aside
        onDragOver={(e) => {
          e.preventDefault();
          setOver("pool");
        }}
        onDragLeave={() => setOver((o) => (o === "pool" ? null : o))}
        onDrop={drop(null)}
        // Not a box of its own: a column beside the calendar, so its posts aren't cards inside a card.
        className={`flex flex-col gap-2 self-start lg:sticky lg:top-6 lg:max-h-[calc(100svh-48px)] lg:overflow-auto lg:rounded-r-lg lg:border-l lg:py-3 lg:pl-6 lg:pr-3 ${over === "pool" ? "lg:border-accent lg:bg-rust-bg" : "lg:border-line"}`}
      >
        <div className="flex items-baseline gap-2">
          <span className="section-title text-[18px] leading-none">{t("schedule.unscheduled")}</span>
          <span className="text-[13px] font-medium text-ink3">{filtered ? t("schedule.shownOf", { shown: pool.length, all: allPool.length }) : allPool.length}</span>
          {filtered && (
            <button type="button" onClick={clearFilters} className="ml-auto flex h-8 cursor-pointer items-center px-1 text-[13px] font-medium text-rust-ink hover:underline max-lg:h-11">
              {t("schedule.clearFilters")}
            </button>
          )}
        </div>
        <span className="text-[13px] leading-snug text-ink3">{t("schedule.unscheduledHint")}</span>
        {(allPool.length > 3 || filtered) && (
          <div className="flex flex-col gap-2.5 pb-1 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("schedule.searchPool")}
                aria-label={t("schedule.searchPool")}
                className="h-[34px] min-w-0 flex-1 basis-[160px] rounded-md border border-line2 bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-ink3 focus:border-accent max-lg:h-11"
              />
              {persons.length > 1 && (
                <select
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                  aria-label={t("schedule.onCamera")}
                  className="glass-chip h-[34px] max-w-[220px] flex-none cursor-pointer appearance-none truncate rounded-full border border-line2 bg-transparent bg-[url(/brand/chevron.svg)] bg-[length:9px] bg-[right_14px_center] bg-no-repeat pl-3.5 pr-9 text-[13px] font-medium text-ink outline-none hover:border-ink3 max-lg:h-11"
                >
                  <option value="">{t("schedule.allPeople")}</option>
                  {persons.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              )}
            </div>
            {types.length > 1 && (
              <Segmented
                size="sm"
                items={[null, ...types].map((x) => ({ key: x ?? "all", label: x ?? t("schedule.pickAll"), active: type === x, onClick: () => setType(x) }))}
              />
            )}
          </div>
        )}
        <div className="grid grid-cols-1 gap-2 3xl:grid-cols-2">{pool.map((v) => chip(v, true))}</div>
        {!allPool.length && <span className="text-[13px] text-ink3">{t("schedule.noVideos")}</span>}
        {allPool.length > 0 && !pool.length && <span className="text-[13px] text-ink3">{t("schedule.noMatch")}</span>}
      </aside>
    </div>
  );
}
