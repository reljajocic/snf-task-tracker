"use client";

import { ScriptDecisionBadge } from "@/components/tasks/ScriptDecisionBadge";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { formatDate } from "@/lib/dates";
import { setShotStatus } from "@/app/(app)/task-actions";
import { TaskLink } from "@/components/tasks/links";
import { AvatarStack } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import type { ShootDay } from "@/lib/content";
import { PHASES, type ShotStatus, type Task } from "@/lib/tasks";
import { updateTask } from "@/app/(app)/task-actions";
import { addVideosToShoot, removeFromShoot, reorderShoot, setSignupLink } from "../actions";
import { byShootOrder, byShootTime, deriveCallTimes, idsByTime } from "@/lib/script-text";
import { fullscreen } from "@/lib/fullscreen";
import { spokenParts } from "@/lib/prompter";
import { createPrompterLink, NO_LINK, pickScreen, type PrompterCommand } from "@/lib/prompter-link";
import { CallTimes, PrompterButton } from "./ShootTools";
import { ScriptPreview, ShootSheet } from "./ShootSheet";
import { safeHref } from "@/lib/safe-url";
import { PostTags } from "@/components/tasks/tags";
import { FORMAT_COLOR, FORMATS, pillar, type PostFormat } from "@/lib/formats";
import { DrawnCheck } from "@/components/ui/DrawnCheck";
import { Segmented } from "@/components/ui/Segmented";
import { ScriptLabel } from "@/components/tasks/ScriptLabel";
import { Glyph } from "@/components/ui/Glyph";

// Loaded in the browser only (it reads the screen and this device's settings).
const loadPrompter = () => import("./Teleprompter").then((m) => m.Teleprompter);
const Teleprompter = dynamic(loadPrompter, { ssr: false });
const PrompterRemote = dynamic(() => import("./PrompterRemote").then((m) => m.PrompterRemote), { ssr: false });

type Slot = { time: string; onCamera: string; items: Task[] };

function groupSlots(videos: Task[]): Slot[] {
  const slots: Slot[] = [];
  let last = "—";
  for (const v of videos) {
    // Like the sheet: a row without a time belongs to the time above it.
    const time = v.shoot_time ?? last;
    last = time;
    let s = slots.find((x) => x.time === time);
    if (!s) slots.push((s = { time, onCamera: v.on_camera ?? "", items: [] }));
    s.items.push(v);
    if (!s.onCamera && v.on_camera) s.onCamera = v.on_camera;
  }
  return slots;
}

const isDone = (v: Task) => v.shot_status === "shot" || v.shot_status === "not_shot";

// Which post type the shoot day shows (all, or reels / posts / carousels only), kept in this browser.
const TYPE_KEY = "snf-shoot-post-type";
const subscribeType = (cb: () => void) => {
  window.addEventListener(TYPE_KEY, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(TYPE_KEY, cb);
    window.removeEventListener("storage", cb);
  };
};
const readType = () => {
  try {
    return localStorage.getItem(TYPE_KEY) ?? "";
  } catch {
    return "";
  }
};

export function ShootBoard({
  userId,
  day,
  videos,
  candidates,
  canManage,
  isToday,
  filmable,
  nowTime,
  desktopView,
  tags,
  driveUrl,
  editHref,
}: {
  userId: string;
  desktopView: "sheet" | "onset";
  /** The day's footage folder, and its edit page (managers only): in the "⋯" menu. */
  driveUrl: string | null;
  editHref: string | null;
  tags: string[];
  day: ShootDay;
  videos: Task[];
  candidates: Task[];
  canManage: boolean;
  isToday: boolean;
  /** Today or past: the shoot happened (or is happening). */
  filmable: boolean;
  nowTime: string;
}) {
  const t = useTranslations();
  const [, startTransition] = useTransition();
  const [unsorted, mark] = useOptimistic(videos, (cur, { id, status }: { id: string; status: ShotStatus }) =>
    cur.map((v) => (v.id === id ? { ...v, shot_status: status } : v)),
  );
  // All post types, or one only (like the portal's filter); remembered on this device.
  const onlyRaw = useSyncExternalStore(subscribeType, readType, () => "");
  // The pick only counts on a day that has that type and more than one type: otherwise (e.g. "Posts" picked on an
  // earlier shoot, a day of reels only) it would hide the whole day with no switch on screen to undo it.
  const typesHere = FORMATS.filter((f) => unsorted.some((v) => v.format === f));
  const only = typesHere.length > 1 ? (typesHere.find((f) => f === onlyRaw) ?? null) : null;
  const hiddenFormats = only ? FORMATS.filter((f) => f !== only) : [];
  const pickType = (f: PostFormat | null) => {
    try {
      localStorage.setItem(TYPE_KEY, f ?? "");
    } catch {}
    window.dispatchEvent(new Event(TYPE_KEY));
  };
  const all = [...unsorted].sort(byShootTime);
  const items = all.filter((v) => !hiddenFormats.includes(v.format));
  const formatsHere = FORMATS.filter((f) => all.some((v) => v.format === f));
  const [selected, setSelected] = useState<string | null>(videos[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  // The control last tapped (and how often), so it pops once in answer; a new key replays the animation.
  const [tap, setTap] = useState<{ id: string; n: number }>({ id: "", n: 0 });
  const tapped = (id: string) => setTap((cur) => ({ id, n: cur.n + 1 }));
  const tapKey = (id: string) => (tap.id === id ? `${id}-${tap.n}` : id);
  // Phones: scripts open/closed per video, with "show all / hide all" on top. Videos up now start open.
  const [scriptMode, setScriptMode] = useState<"auto" | "all" | "none">("auto");
  const [scriptOverride, setScriptOverride] = useState<Record<string, boolean>>({});
  const scriptOpen = (id: string, byDefault: boolean) => scriptOverride[id] ?? (scriptMode === "all" ? true : scriptMode === "none" ? false : byDefault);
  const toggleScript = (id: string, byDefault: boolean) => setScriptOverride((cur) => ({ ...cur, [id]: !scriptOpen(id, byDefault) }));
  const setAllScripts = (mode: "all" | "none") => {
    setScriptMode(mode);
    setScriptOverride({});
  };
  const hasScript = (v: Task) => spokenParts(v.script).length > 0;

  const slots = groupSlots(items).map((s) => {
    const names = [...new Set(s.items.map((v) => v.on_camera).filter(Boolean))].join(", ");
    return names ? { ...s, onCamera: names } : s;
  });
  // Progress counts the whole day, whatever is hidden.
  const shotVideos = all.filter((v) => v.shot_status === "shot");
  const shot = all.filter((v) => v.shot_status === "shot").length;
  const pct = all.length ? (shot / all.length) * 100 : 0;
  const left = all.filter((v) => !isDone(v)).length;

  // "Now": on the day of the shoot, the latest slot that has started and still has work;
  // otherwise the first slot with anything left.
  const pending = slots.filter((s) => s.items.some((v) => !isDone(v)));
  const started = isToday ? pending.filter((s) => s.time !== "—" && s.time <= nowTime) : [];
  const nowSlot = started.at(-1) ?? pending[0] ?? null;

  const set = (id: string, status: ShotStatus) =>
    startTransition(async () => {
      mark({ id, status });
      await setShotStatus(id, status);
    });
  const toggle = (v: Task) => set(v.id, v.shot_status === "shot" ? "to_shoot" : "shot");

  // The teleprompter is in the address (?prompter=<id>), like the task window: Back closes it, on phones too.
  const pathname = usePathname();
  const params = useSearchParams();
  const prompting = params.get("prompter");
  const overlayHref = (name: "prompter" | "remote", value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  // Opened from this page: closing goes back, so Back doesn't need pressing twice after. From a link: only the address changes.
  const openedHere = useRef(false);
  const closeOverlay = (name: "prompter" | "remote") => {
    if (!openedHere.current) return window.history.replaceState(null, "", overlayHref(name, null));
    openedHere.current = false;
    window.history.back();
  };
  // A video hidden by the post type filter can still be opened by its link: then the whole day is the list.
  const promptList = items.some((v) => v.id === prompting) ? items : all;
  const openPrompter = (id: string) => {
    fullscreen.enter();
    openedHere.current = true;
    window.history.pushState(null, "", overlayHref("prompter", id));
  };
  // However it closes (the button, Esc, Back, leaving the page), full screen ends with it.
  const promptOpen = prompting !== null;
  useEffect(() => {
    if (promptOpen) return () => fullscreen.exit();
  }, [promptOpen]);
  // Fetched ahead, so it opens at once on set even if the signal has dropped by then.
  useEffect(() => void loadPrompter().catch(() => {}), []);

  // The same account's phone can steer the teleprompter on its laptop or tablet, while both have this shoot open.
  const link = useMemo(() => createPrompterLink(userId, day.id), [userId, day.id]);
  useEffect(() => link.connect(), [link]);
  const screen = pickScreen(useSyncExternalStore(link.subscribe, link.get, () => NO_LINK).screens, null);
  const prompterShown = promptList.some((v) => v.id === prompting);
  // An open teleprompter answers the remote itself; here is what's left: opening it, closing it, saying it's closed.
  const obey = useEffectEvent((c: PrompterCommand) => {
    if (c.do === "close" && promptOpen) closeOverlay("prompter");
    else if (c.do === "open" && !promptOpen) openPrompter(c.video);
    else if (c.do === "ping" && !promptOpen) link.report({ open: false });
  });
  useEffect(() => link.onCommand((c) => obey(c)), [link]);
  const openRemote = (id: string) => {
    link.release();
    link.send({ do: "open", video: id });
    openedHere.current = true;
    window.history.pushState(null, "", overlayHref("remote", "1"));
  };

  const sel = items.find((v) => v.id === selected) ?? items[0] ?? null;

  const check = (v: Task, size = 26) => (
    <button
      type="button"
      aria-label={t("shoots.shot")}
      aria-pressed={v.shot_status === "shot"}
      key={tapKey(`check-${v.id}`)}
      onClick={(e) => {
        e.stopPropagation();
        tapped(`check-${v.id}`);
        toggle(v);
      }}
      className={`grid flex-none cursor-pointer place-items-center rounded-full border-[1.5px] text-[13px] font-bold text-ink-black ${tap.id === `check-${v.id}` ? "snf-pop" : ""}`}
      style={{
        width: size,
        height: size,
        borderColor: v.shot_status === "shot" ? "var(--status-in-progress)" : v.shot_status === "not_shot" ? "var(--prio-urgent)" : "var(--line2)",
        background: v.shot_status === "shot" ? "var(--status-in-progress)" : "transparent",
        color: v.shot_status === "not_shot" ? "var(--prio-urgent)" : undefined,
      }}
    >
      {v.shot_status === "shot" ? <DrawnCheck size={Math.round(size * 0.55)} /> : v.shot_status === "not_shot" ? <Glyph name="close" size={Math.round(size * 0.5)} strokeWidth={2} /> : ""}
    </button>
  );

  // Format (video / photo / carousel) and content type, in their colours.
  const typeTag = (v: Task) => (
    <span className="flex-none justify-self-start">
      <PostTags format={v.format} type={v.content_type} formatLabel={t(`format.${v.format}`)} />
    </span>
  );

  const scriptText = (v: Task) => v.script.map((s) => s.text).filter(Boolean).join(" ");

  // Read on set: one block per part of the script (HOOK, OPEN LOOP 1, BODY, CTA…).
  const scriptBlock = (v: Task) => (
    <div className="flex flex-col gap-2.5">
      {v.script
        .filter((sec) => sec.text.trim())
        .map((sec, i) => (
          <div key={i} className="flex flex-col gap-1.5 border-l-2 border-accent/60 pl-3">
            <ScriptLabel label={sec.label} tight />
            <span className="whitespace-pre-wrap text-[16px] leading-relaxed text-ink">{sec.text}</span>
          </div>
        ))}
    </div>
  );
  // The note in full while the script is open (or there is none); two short lines while it's hidden, so the list stays quick to scan.
  const noteClass = (v: Task, byDefault: boolean) =>
    !hasScript(v) || scriptOpen(v.id, byDefault)
      ? "whitespace-pre-wrap text-[14px] leading-normal text-ink2"
      : "line-clamp-2 text-[13px] leading-snug text-ink2";
  const scriptToggle = (v: Task, byDefault: boolean) =>
    hasScript(v) && (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          aria-expanded={scriptOpen(v.id, byDefault)}
          onClick={(e) => {
            e.stopPropagation();
            toggleScript(v.id, byDefault);
          }}
          className="flex min-h-11 cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-rust-ink"
        >
          {t("shoots.script")} <Glyph name="down" size={15} className={`transition-transform ${scriptOpen(v.id, byDefault) ? "rotate-180" : ""}`} />
        </button>
        <PrompterButton onClick={() => openPrompter(v.id)} />
        {screen && <PrompterButton on={screen.kind} onClick={() => openRemote(v.id)} />}
      </div>
    );

  const saveTime = (v: Task, value: string) => {
    if (value === (v.shoot_time ?? "")) return;
    startTransition(async () => {
      await updateTask(v.id, { shoot_time: value || null });
      // A time puts the video in its place in the running order.
      const next = [...unsorted].sort(byShootOrder).map((x) => (x.id === v.id ? { ...x, shoot_time: value || null } : x));
      await reorderShoot(day.id, idsByTime(next));
    });
  };

  // Who's on camera and when, on every video (gaps show up as "no time" / "nobody yet").
  const whoWhen = (v: Task, size: "sm" | "md" = "md") => {
    const icon = size === "sm" ? 13 : 15;
    return (
      <span className={`flex flex-wrap items-center gap-x-3.5 gap-y-1 font-medium leading-none ${size === "sm" ? "text-[13px]" : "text-[14px]"}`}>
        {canManage ? (
          // Reads as text ("No time" when empty); a tap turns it into the time picker, saved when it closes.
          <TimeField value={v.shoot_time} size={size} label={t("shoots.time")} empty={t("shoots.noTime")} onSave={(x) => saveTime(v, x)} />
        ) : (
          <span className={`inline-flex items-center gap-1.5 ${v.shoot_time ? "text-ink" : "text-ink3"}`}>
            <ClockIcon size={icon} />
            {v.shoot_time ?? t("shoots.noTime")}
          </span>
        )}
        <span className={`inline-flex items-center gap-1.5 ${v.on_camera ? "text-ink" : "text-[var(--waiting-ink)]"}`}>
          <PersonIcon size={icon} />
          {v.on_camera ?? t("shoots.noPerson")}
        </span>
      </span>
    );
  };

  const shotButtons = (v: Task) => (
    <div className="grid grid-cols-[1.4fr_1fr] gap-2">
      <button
        type="button"
        key={tapKey(`shot-${v.id}`)}
        onClick={() => {
          tapped(`shot-${v.id}`);
          set(v.id, v.shot_status === "shot" ? "to_shoot" : "shot");
        }}
        className={`flex h-14 cursor-pointer items-center justify-center gap-2 rounded-full border text-[15px] font-semibold ${
          v.shot_status === "shot" ? "border-[var(--status-in-progress)] bg-[var(--status-in-progress)] text-ink-black" : "border-line2 text-ink"
        } ${tap.id === `shot-${v.id}` ? "snf-pop" : ""}`}
      >
        {v.shot_status === "shot" && <DrawnCheck />}
        {t("shoots.shot")}
      </button>
      <button
        type="button"
        key={tapKey(`notshot-${v.id}`)}
        onClick={() => {
          tapped(`notshot-${v.id}`);
          set(v.id, v.shot_status === "not_shot" ? "to_shoot" : "not_shot");
        }}
        className={`h-14 cursor-pointer rounded-full border text-[15px] font-medium ${
          v.shot_status === "not_shot" ? "border-[var(--prio-urgent)] bg-red-bg text-red-ink" : "border-line2 text-ink2"
        } ${tap.id === `notshot-${v.id}` ? "snf-pop" : ""}`}
      >
        {t("shoots.notShot")}
      </button>
    </div>
  );

  const progress = (
    <div className="flex flex-1 items-center gap-3.5 lg:max-w-[520px]">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-chip lg:h-2">
        <div className="h-full rounded-full bg-[var(--status-in-progress)]" style={{ width: `${pct}%` }} />
      </div>
      <span className="whitespace-nowrap text-[14px] font-semibold">
        <span className="hidden lg:inline">{t("shoots.shotOf", { shot, total: all.length })}</span>
        <span className="lg:hidden">{t("shoots.left", { count: left })}</span>
      </span>
    </div>
  );

  // All post types or one only, like the portal's filter. Sits with the sheet's other filters (Order, scripts);
  // on set and on the phone, at the top of the list.
  const typePicker =
    formatsHere.length > 1 ? (
      <Segmented
        size="sm"
        scroll
        items={[null, ...formatsHere].map((f) => ({
          key: f ?? "all",
          label: f ? t(`format.${f}`) : t("schedule.allFormats"),
          active: only === f,
          onClick: () => pickType(f),
          dot: f ? FORMAT_COLOR[f] : undefined,
          count: f ? all.filter((v) => v.format === f).length : undefined,
        }))}
      />
    ) : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-line px-5 pb-5 lg:px-10">
        {progress}
        {day.crew.length > 0 && (
          <div className="hidden items-center gap-2.5 lg:flex">
            <span className="text-[14px] font-medium text-ink2">{t("shoots.crew")}</span>
            <AvatarStack people={day.crew} size={28} />
          </div>
        )}
        {/* Phones: everything but the progress goes in "⋯", so the first video is on the first screen. */}
        <span className="ml-auto lg:hidden">
          <DayMenu
            shootId={day.id}
            token={day.signup_token}
            driveUrl={driveUrl}
            editHref={editHref}
            onAdd={canManage ? () => setAdding((a) => !a) : null}
            adding={adding}
            share={canManage}
            pdf={!canManage}
            schedule={canManage && shotVideos.length > 0 ? { href: `/content/schedule?client=${day.client?.id ?? ""}&view=calendar`, label: t("shoots.scheduleShot", { count: shotVideos.length }) } : null}
          />
        </span>
        {canManage && (
          <span className="ml-auto hidden items-center gap-3 lg:flex">
            {shotVideos.length > 0 && (
              <Link href={`/content/schedule?client=${day.client?.id ?? ""}&view=calendar`} className="text-[14px] font-medium text-ink underline decoration-line2 underline-offset-4 hover:decoration-current">
                {t("shoots.scheduleShot", { count: shotVideos.length })}
              </Link>
            )}
            <ShareShoot shootId={day.id} token={day.signup_token} />
            <Button type="button" size="sm" variant={adding ? "secondary" : "primary"} onClick={() => setAdding((a) => !a)}>
              {adding ? t("shoots.close") : t("shoots.addVideos")}
            </Button>
            <DayMenu shootId={day.id} token={day.signup_token} driveUrl={driveUrl} editHref={editHref} onAdd={null} share={false} />
          </span>
        )}
        {!canManage && (
          <span className="ml-auto hidden lg:flex">
            <DayMenu shootId={day.id} token={day.signup_token} driveUrl={driveUrl} editHref={null} onAdd={null} share={false} pdf />
          </span>
        )}
      </div>

      {adding && (
        <AddVideos
          shootId={day.id}
          clientId={day.client?.id ?? ""}
          started={filmable}
          candidates={candidates}
          onClose={() => setAdding(false)}
          onDone={() => setAdding(false)}
        />
      )}


      {/* Mobile: on set (2e) */}
      <div className="flex flex-col gap-[22px] px-5 pb-[calc(120px+env(safe-area-inset-bottom))] pt-5 lg:hidden">
        {/* The filters stay under the top bar while the list scrolls (looking for a script mid-shoot). */}
        {(typePicker || items.some(hasScript)) && (
          <div className="sticky top-[max(58px,calc(env(safe-area-inset-top)+54px))] z-10 -mx-5 -my-3 flex items-center gap-2.5 border-b border-line bg-[var(--canvas)] px-5 py-2.5">
            {typePicker && <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">{typePicker}</div>}
            {/* One switch for every script on the day; each card still opens and closes its own. */}
            {items.some(hasScript) && (
              <button
                type="button"
                onClick={() => setAllScripts(scriptMode === "all" ? "none" : "all")}
                className="ml-auto h-10 flex-none cursor-pointer rounded-md border border-line2 px-3.5 text-[14px] font-medium text-ink2"
              >
                {t(scriptMode === "all" ? "shoots.hideScripts" : "shoots.showScripts")}
              </button>
            )}
          </div>
        )}
        <CallTimes times={deriveCallTimes(items)} />
        {nowSlot && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3 px-1">
              <span className="rounded-full bg-rust-bg px-2 py-[5px] text-[11px] font-semibold uppercase leading-none tracking-[0.12em] text-rust-ink">{t("shoots.now")}</span>
              <span className="display text-[24px] leading-none">{nowSlot.time}</span>
              <span className="text-[16px] font-medium">{nowSlot.onCamera}</span>
            </div>
            {/* One card per video; the one up next is outlined. */}
            {nowSlot.items.map((v, i) => (
              <div
                key={v.id}
                className={`flex flex-col gap-3 rounded-lg border bg-surf p-4 ${i === nowSlot.items.findIndex((x) => !isDone(x)) ? "border-accent" : "border-line"}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <TaskLink id={v.id} className="text-[18px] font-medium leading-snug">{v.title}</TaskLink>
                  {typeTag(v)}
                </div>
                {whoWhen(v)}
                <ScriptDecisionBadge decision={v.script_decision} full />
                {scriptToggle(v, true)}
                {hasScript(v) && scriptOpen(v.id, true) && scriptBlock(v)}
                {v.note && <span className={noteClass(v, true)}>{v.note}</span>}
                {v.reference_url && (
                  <a href={safeHref(v.reference_url)} target="_blank" rel="noreferrer" className="text-[14px] font-medium text-rust-ink">
                    {t("shoots.reference")}
                  </a>
                )}
                {shotButtons(v)}
              </div>
            ))}
          </div>
        )}
        {pending.filter((s) => s !== nowSlot).length > 0 && (
          <div className="flex flex-col gap-2.5">
            <span className="section-title text-[16px]">{t("shoots.next")}</span>
            {pending
              .filter((s) => s !== nowSlot)
              .map((s) => (
                <div key={s.time} className="flex flex-col gap-2">
                  <div className="flex items-center gap-3 px-1 pt-1">
                    <span className="display text-[18px] leading-none">{s.time}</span>
                    <span className="text-[15px] font-medium">{s.onCamera}</span>
                    <span className="ml-auto text-[13px] font-medium text-ink3">{s.items.filter(isDone).length}/{s.items.length}</span>
                  </div>
                  {s.items.map((v) => (
                    <div key={v.id} className="flex flex-col gap-3 rounded-lg border border-line bg-surf px-4 py-3">
                      <div className="flex min-h-11 items-center gap-3">
                        {check(v, 32)}
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="text-[16px] font-medium leading-snug">{v.title}</span>
                          {whoWhen(v, "sm")}
                          <ScriptDecisionBadge decision={v.script_decision} />
                          {v.note && <span className={noteClass(v, false)}>{v.note}</span>}
                          {scriptToggle(v, false)}
                        </div>
                      </div>
                      {hasScript(v) && scriptOpen(v.id, false) && <div className="snf-reveal"><div>{scriptBlock(v)}</div></div>}
                    </div>
                  ))}
                </div>
              ))}
          </div>
        )}
        {slots.length - pending.length > 0 && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setShowDone((s) => !s)}
              className="flex min-h-[52px] cursor-pointer items-center justify-between rounded-lg border border-line px-4 text-[15px] font-medium"
            >
              <span>{t("shoots.doneSlots", { count: slots.length - pending.length })}</span>
              <Glyph name="down" size={18} className={`text-ink3 transition-transform ${showDone ? "rotate-180" : ""}`} />
            </button>
            {showDone &&
              slots
                .filter((s) => !pending.includes(s))
                .flatMap((s) => s.items)
                .map((v) => (
                  <div key={v.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-surf px-4 py-3">
                    {check(v, 32)}
                    <span className="text-[15px] text-ink2">{v.title}</span>
                  </div>
                ))}
          </div>
        )}
        {!items.length && <p className="text-[14px] text-ink3">{t("shoots.empty")}</p>}
      </div>

      {/* Desktop: the sheet (default) … */}
      {desktopView === "sheet" && (
        <div className="hidden lg:block">
          <div className="px-10 pt-5">
            <CallTimes times={deriveCallTimes(items)} />
          </div>
          <ShootSheet
            shootId={day.id}
            clientId={day.client?.id ?? ""}
            videos={[...unsorted].filter((v) => !hiddenFormats.includes(v.format)).sort(byShootOrder)}
            allIds={hiddenFormats.length ? [...unsorted].sort(byShootOrder).map((v) => v.id) : undefined}
            filters={typePicker}
            tags={tags}
            editable={canManage}
            onPrompt={openPrompter}
          />
        </div>
      )}

      {/* … or the on-set board (2d) */}
      <div className={`hidden min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_minmax(520px,1fr)] ${desktopView === "onset" ? "lg:grid" : ""}`}>
        <div className="flex flex-col overflow-auto pb-10 pl-10 pr-8 pt-5">
          {typePicker && <div className="self-start pb-4">{typePicker}</div>}
          <CallTimes times={deriveCallTimes(items)} />
          {slots.map((s) => (
            <div key={s.time} className="flex flex-col gap-2 pt-5">
              <div className="flex items-center gap-3.5">
                <span className="display text-[24px] leading-none">{s.time}</span>
                <span className="whitespace-nowrap text-[15px] font-medium">{s.onCamera}</span>
                {s === nowSlot && isToday && (
                  <span className="rounded-full bg-rust-bg px-2 py-[5px] text-[11px] font-semibold uppercase leading-none tracking-[0.12em] text-rust-ink">{t("shoots.now")}</span>
                )}
                <span className="ml-auto text-[13px] font-medium text-ink3">
                  {s.items.filter(isDone).length}/{s.items.length}
                </span>
              </div>
              <div className="snf-stack">
                {s.items.map((v) => (
                  <div
                    key={v.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelected(v.id)}
                    onKeyDown={(e) => e.key === "Enter" && setSelected(v.id)}
                    className={`grid cursor-pointer grid-cols-[30px_minmax(0,1fr)_56px_76px] items-center gap-3.5 border-t border-line px-3.5 py-3 first:border-t-0 ${
                      sel?.id === v.id ? "bg-chip" : "hover:bg-hover"
                    }`}
                  >
                    {check(v)}
                    <div className="flex min-w-0 flex-col gap-[5px]">
                      <span className={`text-[15px] font-medium leading-snug ${v.shot_status === "not_shot" ? "text-ink3 line-through" : ""}`}>{v.title}</span>
                      {whoWhen(v, "sm")}
                      <ScriptDecisionBadge decision={v.script_decision} />
                      {scriptText(v) && <span className="truncate text-[13px] text-ink3">{scriptText(v)}</span>}
                      {/* Under the title, two lines at most; the whole note is in the panel on the right. */}
                      {v.note && <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink2">{v.note}</span>}
                    </div>
                    {typeTag(v) || <span />}
                    <div className="flex flex-col items-start gap-1">
                      {v.reference_url && <span className="whitespace-nowrap text-[13px] font-medium text-rust-ink">{t("shoots.reference")}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {!items.length && <p className="pt-6 text-[14px] text-ink3">{t("shoots.empty")}</p>}
        </div>

        {/* The script is read here, from a step away while filming: half the screen and reading-size text. */}
        <aside className="flex flex-col gap-6 overflow-auto border-l border-line px-8 pb-10 pt-6 xl:px-10">
          {sel ? (
            <>
              <div className="flex flex-col gap-2">
                {sel.location && <span className="text-[13px] font-medium text-ink3">{sel.location}</span>}
                <TaskLink id={sel.id} className="text-[24px] font-medium leading-tight hover:underline">{sel.title}</TaskLink>
                {whoWhen(sel)}
              </div>
              {hasScript(sel) ? (
                <div className="flex max-w-[68ch] flex-col gap-5">
                  <PrompterButton onClick={() => openPrompter(sel.id)} />
                  {sel.script.filter((sec) => sec.text.trim()).map((sec, i) => (
                    <div key={i} className="flex flex-col gap-2">
                      <ScriptLabel label={sec.label} tight className="!text-[15px]" />
                      <span className="whitespace-pre-wrap text-[20px] leading-relaxed text-ink">{sec.text}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-[16px] text-ink3">{t("shoots.noScript")}</span>
              )}
              {sel.reference_url && (
                <a href={safeHref(sel.reference_url)} target="_blank" rel="noreferrer" className="text-[15px] font-medium text-rust-ink">
                  {t("shoots.reference")}
                </a>
              )}
              {sel.note && <span className="max-w-[68ch] whitespace-pre-wrap text-[16px] leading-relaxed text-ink2">{sel.note}</span>}
              {shotButtons(sel)}
              {canManage && (
                <button
                  type="button"
                  onClick={() => startTransition(async () => { await removeFromShoot(sel.id); })}
                  className="cursor-pointer self-start text-[13px] text-ink3 hover:text-red-ink"
                >
                  {t("shoots.remove")}
                </button>
              )}
            </>
          ) : (
            <span className="text-[16px] text-ink3">{t("shoots.selectVideo")}</span>
          )}
        </aside>
      </div>

      {prompterShown && prompting && (
        <Teleprompter
          videos={desktopView === "sheet" ? [...promptList].sort(byShootOrder) : promptList}
          id={prompting}
          onStep={(id) => {
            setSelected(id);
            window.history.replaceState(null, "", overlayHref("prompter", id));
          }}
          link={link}
          onClose={() => closeOverlay("prompter")}
        />
      )}
      {params.has("remote") && <PrompterRemote videos={all} link={link} onClose={() => closeOverlay("remote")} />}
    </>
  );
}

/** A shoot time that reads as text until tapped, then a native time picker (saved on close, not per keystroke). */
function TimeField({ value, size, label, empty, onSave }: { value: string | null; size: "sm" | "md"; label: string; empty: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) button.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const text = size === "sm" ? "text-[13px]" : "text-[14px]";
  if (editing)
    return (
      <input
        autoFocus
        ref={(el) => {
          try {
            el?.showPicker?.();
          } catch {}
        }}
        type="time"
        step={300}
        defaultValue={value ?? ""}
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => {
          setEditing(false);
          onSave(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className={`min-w-[4.5rem] rounded-md border border-accent bg-transparent px-1.5 py-1 font-medium text-ink outline-none ${text}`}
      />
    );
  return (
    <button
      ref={button}
      type="button"
      aria-label={`${label}: ${value ?? empty}`}
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      className={`-mx-1 inline-flex min-h-7 cursor-pointer max-lg:-my-2 max-lg:min-h-11 items-center gap-1.5 rounded-sm px-1 hover:bg-hover ${value ? "text-ink" : "text-ink3"} ${text}`}
    >
      <ClockIcon size={size === "sm" ? 13 : 15} />
      {value ?? empty}
    </button>
  );
}

// Small line glyphs for the time / person line (same stroke style as the nav icons).
function ClockIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" className="flex-none opacity-70">
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  );
}

function PersonIcon({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" className="flex-none opacity-70">
      <circle cx="8" cy="5.4" r="2.7" />
      <path d="M3 13.6c.6-2.5 2.6-3.9 5-3.9s4.4 1.4 5 3.9" />
    </svg>
  );
}

/**
 * "Share": one button, two links for the same day (and the day as a PDF). Sign-up: people at the client write their name next to the
 * videos they'll film. View only (?view=1): the client follows the plan, nothing to fill in. Either makes the link
 * (once) and copies it; "Turn off" stops both.
 */
function useShareLinks(shootId: string, onDone: () => void) {
  const [copied, setCopied] = useState<"signup" | "view" | null>(null);
  const [pending, start] = useTransition();
  const copy = (kind: "signup" | "view") =>
    start(async () => {
      const res = await setSignupLink(shootId, true);
      if (!res.token) return;
      await navigator.clipboard?.writeText(`${window.location.origin}/s/${res.token}${kind === "view" ? "?view=1" : ""}`).catch(() => {});
      setCopied(kind);
      setTimeout(() => {
        setCopied(null);
        onDone();
      }, 1600);
    });
  const turnOff = () =>
    start(async () => {
      await setSignupLink(shootId, false);
      onDone();
    });
  return { copy, copied, pending, turnOff };
}

const menuItem = "flex w-full cursor-pointer whitespace-normal flex-col items-start justify-center gap-0.5 max-lg:min-h-11 menu-item px-3 py-2.5 text-left disabled:opacity-45";

/** The day as a PDF, on its own page (a new tab, so the shoot stays open). */
function PdfOption({ shootId, onDone }: { shootId: string; onDone: () => void }) {
  const t = useTranslations("shoots");
  return (
    <a href={`/print/shoots/${shootId}`} target="_blank" onClick={onDone} className={menuItem}>
      <span className="text-[14px] font-semibold">{t("pdf")}</span>
      <span className="text-[13px] leading-snug text-ink3">{t("pdfHint")}</span>
    </a>
  );
}

function ShareOptions({ shootId, share, token, onDone }: { shootId: string; share: ReturnType<typeof useShareLinks>; token: string | null; onDone: () => void }) {
  const t = useTranslations("shoots");
  const option = (kind: "signup" | "view") => (
    <button type="button" disabled={share.pending} onClick={() => share.copy(kind)} className={menuItem}>
      <span className="text-[14px] font-semibold">{share.copied === kind ? `✓ ${t("signupCopied")}` : t(kind === "signup" ? "shareSignup" : "shareView")}</span>
      <span className="text-[13px] leading-snug text-ink3">{t(kind === "signup" ? "signupHint" : "shareViewHint")}</span>
    </button>
  );
  return (
    <>
      {option("signup")}
      {option("view")}
      <PdfOption shootId={shootId} onDone={onDone} />
      {token && (
        <button type="button" disabled={share.pending} onClick={share.turnOff} className="menu-item mt-1.5 flex min-h-10 cursor-pointer items-center px-3 text-left text-[13px] font-medium text-red-ink max-lg:min-h-11">
          {t("signupOff")}
        </button>
      )}
    </>
  );
}

/** A small menu under a button; a click outside closes it. */
function Popover({ open, onClose, children, width = "w-[300px]" }: { open: boolean; onClose: () => void; children: React.ReactNode; width?: string }) {
  const t = useTranslations("shoots");
  const panel = useRef<HTMLDivElement>(null);
  // The latest onClose, so the effect runs only when the menu opens or closes (not on every render).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const trigger = panel.current?.parentElement?.querySelector<HTMLElement>(":scope > button");
    panel.current?.querySelector<HTMLElement>("a, button:not([disabled])")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      trigger?.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <>
      <button type="button" aria-label={t("close")} tabIndex={-1} onClick={onClose} className="fixed inset-0 z-20 cursor-default" />
      <div ref={panel} className={`absolute right-0 top-[calc(100%+6px)] z-30 flex ${width} max-w-[calc(100vw-40px)] flex-col gap-0.5 menu menu-right bg-pop p-2`}>
        {children}
      </div>
    </>
  );
}

/**
 * "Share": one button, two links for the same day (and the day as a PDF). Sign-up: people at the client write their name next to the
 * videos they'll film. View only (?view=1): the client follows the plan, nothing to fill in. Either makes the link
 * (once) and copies it; "Turn off" stops both.
 */
function ShareShoot({ shootId, token }: { shootId: string; token: string | null }) {
  const t = useTranslations("shoots");
  const [open, setOpen] = useState(false);
  const share = useShareLinks(shootId, () => setOpen(false));
  return (
    <span className="relative">
      <Button type="button" size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {t("share")}
      </Button>
      <Popover open={open} onClose={() => setOpen(false)}>
        <ShareOptions shootId={shootId} share={share} token={token} onDone={() => setOpen(false)} />
      </Popover>
    </span>
  );
}

/** "⋯": the day's less frequent actions (footage, edit; on phones also add videos and share). */
function DayMenu({
  shootId,
  token,
  driveUrl,
  editHref,
  onAdd,
  share: withShare,
  schedule = null,
  adding = false,
  pdf = false,
}: {
  /** Offered here to people who have no "Share" (it's in there otherwise). */
  pdf?: boolean;
  adding?: boolean;
  schedule?: { href: string; label: string } | null;
  shootId: string;
  token: string | null;
  driveUrl: string | null;
  editHref: string | null;
  onAdd: (() => void) | null;
  share: boolean;
}) {
  const t = useTranslations("shoots");
  const [open, setOpen] = useState(false);
  const share = useShareLinks(shootId, () => setOpen(false));
  const close = () => setOpen(false);
  return (
    <span className="relative">
      <Button type="button" size="sm" variant="secondary" aria-label={t("more")} title={t("more")} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="max-lg:h-11 !px-3.5 !text-[18px] leading-none !tracking-normal">
        ⋯
      </Button>
      <Popover open={open} onClose={close}>
        {onAdd && (
          <button
            type="button"
            onClick={() => {
              close();
              onAdd();
            }}
            className={menuItem}
          >
            <span className="text-[14px] font-semibold">{adding ? t("close") : t("addVideos")}</span>
          </button>
        )}
        {schedule && (
          <Link href={schedule.href} onClick={close} className={menuItem}>
            <span className="text-[14px] font-semibold">{schedule.label}</span>
          </Link>
        )}
        {withShare && (
          <>
            <span className="px-3 pb-0.5 pt-2 text-[13px] font-medium text-ink3">{t("share")}</span>
            <ShareOptions shootId={shootId} share={share} token={token} onDone={close} />
          </>
        )}
        {pdf && <PdfOption shootId={shootId} onDone={close} />}
        {(driveUrl || editHref) && (onAdd || withShare || schedule || pdf) && <span className="my-1 border-t border-line" />}
        {driveUrl && (
          <a href={safeHref(driveUrl)} target="_blank" rel="noreferrer" onClick={close} className={menuItem}>
            <span className="text-[14px] font-semibold">{t("footage")}</span>
          </a>
        )}
        {editHref && (
          <Link href={editHref} onClick={close} className={menuItem}>
            <span className="text-[14px] font-semibold">{t("edit")}</span>
          </Link>
        )}
      </Popover>
    </span>
  );
}

function AddVideos({ shootId, clientId, started, candidates, onDone, onClose }: { shootId: string; clientId: string; /** The day has come: a new video here was filmed off plan. */ started: boolean; candidates: Task[]; onDone: () => void; onClose: () => void }) {
  const t = useTranslations("shoots");
  const tf = useTranslations("format");
  const tp = useTranslations("phase");
  const ts = useTranslations("shootSheet");
  const [picked, setPicked] = useState<Record<string, string>>({});
  // Scripts open one by one, or all at once from the top.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [allOpen, setAllOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const ids = Object.keys(picked);
  const newVideo = (
    <Link href={`?new=1&kind=video&client=${clientId}&shoot=${shootId}${started ? "&stage=shot" : ""}`} scroll={false} className="inline-flex items-center text-[14px] max-lg:min-h-11 font-medium text-rust-ink">
      {t("newVideo")}
    </Link>
  );

  return (
    <div className="mx-5 mt-4 flex flex-col gap-3 rounded-lg border border-line2 bg-surf p-4 lg:mx-10">
      <div className="flex items-start justify-between gap-3 max-lg:flex-wrap">
        <div className="flex min-w-0 flex-1 flex-col gap-1 max-lg:basis-[calc(100%-56px)]">
          <span className="section-title text-[15px]">{t("pickVideos")}</span>
          <span className="text-[13px] text-ink3">{t("pickHint")}</span>
        </div>
        {candidates.some((v) => spokenParts(v.script).length > 0) && (
          <button
            type="button"
            onClick={() => {
              setAllOpen(!allOpen);
              setOpened({});
            }}
            className="h-8 flex-none cursor-pointer rounded-full max-lg:order-last border border-line2 px-3 text-[13px] font-medium text-ink2 max-lg:h-11 max-lg:px-3.5"
          >
            {t(allOpen ? "hideScripts" : "showScripts")}
          </button>
        )}
        <button type="button" aria-label={t("close")} title={t("close")} onClick={onClose} className="grid size-8 max-lg:size-11 flex-none cursor-pointer place-items-center rounded-md text-ink2 hover:bg-hover hover:text-ink">
          <Glyph name="close" size={18} />
        </button>
      </div>
      {candidates.length ? (
        <div className="flex flex-col">
          {candidates.map((v) => {
            const on = v.id in picked;
            const scripted = spokenParts(v.script).length > 0;
            const more = scripted || !!v.note?.trim() || !!v.reference_url;
            const isOpen = more && (opened[v.id] ?? allOpen);
            return (
              <div key={v.id} className="flex flex-col border-b border-line py-3 last:border-b-0">
                <div className="flex items-start gap-3 max-lg:flex-wrap max-lg:gap-y-2">
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      aria-labelledby={`pick-${v.id}`}
                      checked={on}
                      onChange={() =>
                        setPicked((cur) => {
                          const next = { ...cur };
                          if (on) delete next[v.id];
                          else next[v.id] = "";
                          return next;
                        })
                      }
                      className="mt-[3px] size-4 flex-none accent-[var(--accent)]"
                    />
                    <span className="flex min-w-0 max-w-[76ch] flex-col gap-1">
                      <span id={`pick-${v.id}`} className="text-[15px] font-semibold leading-snug">{v.title}</span>
                      <span className="text-[13px] leading-snug text-ink3">
                        {[
                          tp(PHASES[Math.min(v.phase ?? 0, 4)]),
                          tf(v.format),
                          pillar(v.content_type),
                          v.on_camera,
                          v.shoot ? t("onOtherShoot", { date: formatDate(v.shoot.date) }) : null,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                      {/* What the video is about, without opening it: how the script starts, or the note when there's no script. */}
                      {!isOpen &&
                        (scripted ? (
                          <ScriptPreview sections={spokenParts(v.script)} short />
                        ) : (
                          <span className={`line-clamp-2 text-[14px] leading-normal ${v.note?.trim() ? "text-ink2" : "text-ink3"}`}>
                            {v.note?.trim() && <ScriptLabel label={ts("note")} className="mr-2" />}
                            {v.note?.trim() || t("noScript")}
                          </span>
                        ))}
                    </span>
                  </label>
                  {on && (
                    // Phones: on its own line, so the title keeps its width.
                    <span className="flex flex-none max-lg:order-last max-lg:basis-full max-lg:pl-7">
                      <input
                        type="time"
                        aria-label={`${t("time")}: ${v.title}`}
                        value={picked[v.id]}
                        onChange={(e) => setPicked((cur) => ({ ...cur, [v.id]: e.target.value }))}
                        className="h-9 max-lg:h-11 rounded-md border border-line2 bg-transparent px-2 text-[14px] text-ink"
                      />
                    </span>
                  )}
                  {more && (
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`${ts(isOpen ? "collapse" : "expand")}: ${v.title}`}
                      title={ts(isOpen ? "collapse" : "expand")}
                      onClick={() => setOpened((cur) => ({ ...cur, [v.id]: !isOpen }))}
                      className="grid size-9 flex-none cursor-pointer place-items-center rounded-md text-ink3 hover:bg-hover hover:text-ink max-lg:size-11"
                    >
                      <Glyph name="down" size={18} className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div className="snf-reveal">
                    <div>
                      <div className="flex max-w-[76ch] flex-col gap-3 pl-7 pt-3">
                        {scripted ? <ScriptPreview sections={spokenParts(v.script)} /> : <span className="text-[14px] text-ink3">{t("noScript")}</span>}
                        {v.note?.trim() && (
                          <div className="flex flex-col gap-1.5 border-t border-line pt-3">
                            <ScriptLabel label={ts("note")} tight />
                            <span className="whitespace-pre-wrap text-[14px] leading-normal text-ink2 [overflow-wrap:anywhere]">{v.note}</span>
                          </div>
                        )}
                        {v.reference_url && (
                          <a href={safeHref(v.reference_url)} target="_blank" rel="noreferrer" className="inline-flex items-center self-start text-[14px] font-medium text-rust-ink max-lg:min-h-11">
                            {t("reference")}
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <span className="text-[14px] text-ink3">{t("noCandidates")}</span>
      )}
      <span className="lg:hidden">{newVideo}</span>
      {/* Stays in sight while the list scrolls, so what you ticked can be added from anywhere. */}
      <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center justify-between gap-3 rounded-b-lg border-t border-line bg-bg p-4 max-lg:py-2.5 max-lg:bottom-[var(--nav-room)]">
        <span className="max-lg:hidden">{newVideo}</span>
        {ids.length > 0 && <span aria-live="polite" className="text-[14px] font-medium text-ink2 lg:ml-auto">{t("videos", { count: ids.length })}</span>}
        <Button
          size="sm"
          className="max-lg:h-11 max-lg:w-full"
          disabled={!ids.length || pending}
          onClick={() =>
            startTransition(async () => {
              await addVideosToShoot(shootId, ids.map((id) => ({ id, time: picked[id] || null })));
              onDone();
            })
          }
        >
          {t("add")}
        </Button>
      </div>
    </div>
  );
}
