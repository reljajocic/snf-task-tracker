"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import {
  addComment,
  deleteComment,
  deleteTask,
  loadTask,
  setAssignees,
  updateTask,
  type TaskDetail,
  type TaskPatch,
} from "@/app/(app)/task-actions";
import { Avatar } from "@/components/ui/Avatar";
import type { Lookups } from "@/lib/data";
import Link from "next/link";
import { dueLabel, formatDate, weekdayIndex, type IsoDate } from "@/lib/dates";
import { formatEstimate, parseEstimate, type Task } from "@/lib/tasks";
import { dueTone, useDueText } from "./bits";
import { DatePicker } from "./DatePicker";
import { ClientSelect, FieldRow, PeoplePicker, assignablePeople, PriorityPicker, TypePicker } from "./fields";
import { ItemWhere } from "./item-bits";
import { ReturnToIdeas } from "./Reshoot";
import { StatusMenu } from "./StatusMenu";
import { VideoSection } from "./VideoSection";
import { ask } from "@/components/ui/Dialog";
import { safeHref } from "@/lib/safe-url";
import { Button } from "@/components/ui/Button";
import { DrawnCheck } from "@/components/ui/DrawnCheck";
import { Glyph } from "@/components/ui/Glyph";

const TONE = { late: "text-red-ink", today: "text-rust-ink", normal: "text-ink3" };

/** Side panel over the current screen (3a), full screen on mobile (3c). Saves on every change. */
export function TaskPanel({ id, lookups, today, onClose }: { id: string; lookups: Lookups; today: IsoDate; onClose: () => void }) {
  const t = useTranslations("task");
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const res = await loadTask(id);
    if (res.ok) setDetail(res.data);
    else if (res.error === "not_found") setMissing(true);
    else setError(res.error);
  };

  useEffect(() => {
    let live = true;
    loadTask(id).then((res) => {
      if (!live) return;
      if (res.ok) setDetail(res.data);
      else if (res.error === "not_found") setMissing(true);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40">
      <button type="button" aria-label={t("close")} onClick={onClose} className="snf-fade absolute inset-0 cursor-default bg-[var(--overlay)]" />
      <section
        role="dialog"
        aria-modal="true"
        className="snf-panel group/panel absolute inset-0 flex flex-col bg-bg lg:inset-x-12 lg:inset-y-8 lg:mx-auto lg:max-w-[1800px] lg:overflow-hidden lg:rounded-lg lg:border lg:border-line2 lg:shadow-[var(--shadow-overlay)]"
      >
        {missing ? (
          <div className="flex flex-1 flex-col items-start gap-4 p-7">
            <p className="text-[15px] text-ink2">{t("notFound")}</p>
            <button type="button" onClick={onClose} className="cursor-pointer text-[14px] text-ink underline">
              {t("close")}
            </button>
          </div>
        ) : !detail ? (
          // The shape of the task while it loads (header, title, a few fields), so the window doesn't jump when it arrives.
          <div role="status" aria-busy="true" className="flex flex-1 flex-col">
            <span className="sr-only">{t("loading")}</span>
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5 lg:px-10 lg:py-5">
              <span className="snf-skeleton h-4 w-40 rounded-full" />
              <span className="snf-skeleton h-9 w-28 rounded-full max-lg:h-11" />
            </div>
            <div className="flex flex-col gap-5 px-5 pt-6 lg:w-1/2 lg:px-10 lg:pt-8">
              <span className="snf-skeleton h-7 w-3/4 rounded-md" />
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="snf-skeleton h-5 rounded-md" style={{ width: `${88 - i * 14}%` }} />
              ))}
            </div>
          </div>
        ) : (
          <PanelBody
            key={detail.task.id}
            detail={detail}
            lookups={lookups}
            today={today}
            error={error}
            setError={setError}
            onClose={onClose}
            onChanged={() => {
              void reload();
            }}
          />
        )}
      </section>
    </div>
  );
}

function PanelBody({
  detail,
  lookups,
  today,
  error,
  setError,
  onClose,
  onChanged,
}: {
  detail: TaskDetail;
  lookups: Lookups;
  today: IsoDate;
  error: string | null;
  setError: (e: string | null) => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("task");
  const tw = useTranslations();
  const dueText = useDueText();
  const [reshooting, setReshooting] = useState(false);
  const [task, setTask] = useState<Task>(detail.task);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [drive, setDrive] = useState(task.drive_url ?? "");
  const [estimate, setEstimate] = useState(formatEstimate(task.estimate_minutes) ?? "");
  const [copied, setCopied] = useState(false);
  // When the last change was saved: shows "Saved" for a moment (a new key replays it).
  const [savedAt, setSavedAt] = useState(0);
  const [, startTransition] = useTransition();
  const disabled = !detail.canEdit;

  const save = (patch: TaskPatch, optimistic: Partial<Task> = {}) => {
    setTask((cur) => ({ ...cur, ...optimistic }));
    // The status button can set the Drive link too (asked when a video leaves Edit).
    if (optimistic.drive_url !== undefined) setDrive(optimistic.drive_url ?? "");
    startTransition(async () => {
      const res = await updateTask(task.id, patch);
      if (!res.ok) return setError(t("saveFailed", { message: res.error }));
      setError(null);
      setSavedAt(Date.now());
    });
  };

  // Back to ideas for a reshoot: show it right away; the attempt arrives with the reload (see shoot_history below).
  const reshot = () => {
    setTask((cur) => ({ ...cur, phase: 0, status: "todo", shot_status: "to_shoot", shoot_id: null, shoot: null, shoot_time: null, shoot_order: null, publish_date: null, due_date: null }));
    onChanged();
  };

  const saveAssignees = (ids: string[]) => {
    setTask((cur) => ({ ...cur, assignees: lookups.people.filter((p) => ids.includes(p.id)) }));
    startTransition(async () => {
      const res = await setAssignees(task.id, ids);
      if (!res.ok) return setError(t("saveFailed", { message: res.error }));
      setSavedAt(Date.now());
    });
  };

  const remove = async () => {
    if (!(await ask({ title: t("deleteConfirm"), confirm: t("delete"), danger: true }))) return;
    startTransition(async () => {
      const res = await deleteTask(task.id);
      if (!res.ok) return setError(t("saveFailed", { message: res.error }));
      onClose();
    });
  };

  const copyLink = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set("task", task.id);
    await navigator.clipboard.writeText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const done = task.status === "done";
  const video = task.kind === "video";
  const label = task.due_date ? dueLabel(task.due_date, today, done) : null;
  const tone = dueTone(task, today);
  const day = (d: IsoDate) => tw("weekday.short", { day: String(weekdayIndex(d)) });

  return (
    <>
      {/* Header: where it belongs on the left, its status (a button that changes it) on the right. */}
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5 lg:px-10 lg:py-5">
        <ItemWhere task={task} className="min-w-0" />
        <div className="flex flex-none items-center gap-1.5">
          {/* Always here (so screen readers hear each "Saved"); placed over the left of the row, so showing it
              never moves the status button. On phones it's read out but not shown (no room in the header). */}
          <span role="status" aria-live="polite" className="pointer-events-none relative">
            {savedAt > 0 && (
              <span key={savedAt} className="snf-saved absolute right-1.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 whitespace-nowrap text-[13px] font-medium text-[var(--status-done)] max-sm:sr-only">
                <DrawnCheck size={14} />
                {t("saved")}
              </span>
            )}
          </span>
          <StatusMenu task={task} today={today} save={save} disabled={disabled} onReshoot={video ? () => setReshooting(true) : undefined} />
          <button type="button" onClick={copyLink} className="hidden h-9 cursor-pointer whitespace-nowrap rounded-md px-3 text-[13px] font-medium text-ink2 hover:text-ink sm:block">
            {copied ? t("copied") : t("copyLink")}
          </button>
          <button type="button" aria-label={t("close")} onClick={onClose} className="grid size-9 cursor-pointer place-items-center rounded-md text-ink2 hover:bg-hover hover:text-ink max-lg:size-11">
            <Glyph name="close" size={20} />
          </button>
        </div>
      </div>

      {/* Wide window: the item on the left (title, dates, people, details), its words on the right
          (script, notes, description, comments). Each side scrolls on its own; on a phone it's one column. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:overflow-hidden">
      <div className="flex flex-col gap-7 px-5 pt-6 lg:overflow-auto lg:border-r lg:border-line lg:px-10 lg:pb-10 lg:pt-8">
        {error && <p role="alert" className="rounded-md bg-red-bg px-3 py-2 text-[13px] text-red-ink">{error}</p>}

        <div className="flex flex-col gap-1.5">
          {task.parent && <span className="text-[13px] text-ink3">{t("subtaskOf", { title: task.parent.title })}</span>}
          <input
            value={title}
            disabled={disabled}
            aria-label={t("titlePlaceholder")}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title.trim() !== task.title && save({ title }, { title: title.trim() })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="w-full border-0 border-b border-transparent bg-transparent py-1 text-[24px] font-medium leading-tight text-ink outline-none focus:border-accent"
          />
          {video && task.dropped_at && (
            <span className="text-[13px] text-ink3">{tw("item.droppedOn", { date: formatDate(task.dropped_at) })}</span>
          )}
          {video && !task.dropped_at && task.published_at && (task.phase ?? 0) >= 5 && (
            <span className="text-[13px] text-ink3">{tw("item.publishedOn", { date: formatDate(task.published_at) })}</span>
          )}
        </div>

        {reshooting && !disabled && <ReturnToIdeas taskId={task.id} startOpen onCancel={() => setReshooting(false)} onDone={() => { setReshooting(false); reshot(); }} />}

        {/* Dates: always together and in this order. A task only has a deadline. */}
        <section className="flex flex-col gap-3">
          <span className="eyebrow">{tw("item.dates")}</span>
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-3">
            {video && (
              <DateField label={tw("item.shoot")}>
                {task.shoot ? (
                  <Link href={`/content/shoots/${task.shoot.id}`} className="flex h-9 items-center gap-1.5 self-start whitespace-nowrap text-[14px] font-semibold text-ink hover:underline">
                    {formatDate(task.shoot.date)}
                    <span className="text-[13px] font-medium text-ink3">{task.shoot_time ?? day(task.shoot.date)}</span>
                  </Link>
                ) : (
                  <span className="flex h-9 items-center text-[14px] text-ink3">{tw("video.noShoot")}</span>
                )}
              </DateField>
            )}
            <DateField label={tw("item.deadline")}>
              <DatePicker value={task.due_date} today={today} disabled={disabled} onChange={(due_date) => save({ due_date }, { due_date })} />
              {label && <span className={`text-[13px] font-semibold ${TONE[tone]}`}>{dueText(label)}</span>}
            </DateField>
            {video && (
              <DateField label={tw("item.posting")}>
                <DatePicker value={task.publish_date} today={today} disabled={disabled} emptyLabel={tw("video.noPublish")} onChange={(d) => save({ publish_date: d }, { publish_date: d })} />
                {task.publish_date && <span className="text-[13px] text-ink3">{day(task.publish_date)}</span>}
              </DateField>
            )}
          </div>
        </section>

        {/* People */}
        <section className="flex flex-col">
          <span className="eyebrow pb-2">{tw("item.people")}</span>
          {video ? (
            <>
              {/* A video has one editor (it's in their tasks) and, unless set, is filmed by the shoot day's crew. */}
              <FieldRow label={t("fields.editor")}>
                <PeoplePicker
                  people={assignablePeople(lookups, task.client?.id, task.editor ? [task.editor.id] : [])}
                  value={task.editor ? [task.editor.id] : []}
                  disabled={disabled}
                  onChange={(ids) => {
                    const id = ids.filter((x) => x !== task.editor?.id).at(-1) ?? null;
                    const person = lookups.people.find((p) => p.id === id) ?? null;
                    save({ editor_id: id }, { editor: person, assignees: person ? [person] : [] });
                  }}
                />
              </FieldRow>
              <FieldRow label={t("fields.shooter")}>
                <div className="flex flex-wrap items-center gap-3">
                  <PeoplePicker
                    people={assignablePeople(lookups, task.client?.id, task.shooter ? [task.shooter.id] : [])}
                    value={task.shooter ? [task.shooter.id] : []}
                    disabled={disabled}
                    onChange={(ids) => {
                      const id = ids.filter((x) => x !== task.shooter?.id).at(-1) ?? null;
                      save({ shooter_id: id }, { shooter: lookups.people.find((p) => p.id === id) ?? null });
                    }}
                  />
                  {!task.shooter && <span className="text-[13px] text-ink3">{t("fields.shooterDefault")}</span>}
                </div>
              </FieldRow>
            </>
          ) : (
            <FieldRow label={t("fields.assignees")}>
              <PeoplePicker
                people={assignablePeople(lookups, task.client?.id, task.assignees.map((a) => a.id))}
                value={task.assignees.map((a) => a.id)}
                disabled={disabled}
                onChange={saveAssignees}
              />
            </FieldRow>
          )}
        </section>

        {/* Details: everything else, one row each. */}
        <section className="flex flex-col border-b border-line">
          <span className="eyebrow pb-2">{tw("item.details")}</span>
          {video && <VideoSection part="details" task={task} lookups={lookups} disabled={disabled} save={save} onChanged={onChanged} />}
          {!video && (
            <FieldRow label={t("fields.type")} top>
              <TypePicker value={task.type} disabled={disabled} onChange={(type) => save({ type }, { type })} />
            </FieldRow>
          )}
          <FieldRow label={t("fields.priority")} top>
            <PriorityPicker value={task.priority} disabled={disabled} onChange={(priority) => save({ priority }, { priority })} />
          </FieldRow>
          <FieldRow label={t("fields.estimate")}>
            <input
              value={estimate}
              disabled={disabled}
              placeholder={t("estimatePlaceholder")}
              title={t("estimateHint")}
              onChange={(e) => setEstimate(e.target.value)}
              onBlur={() => {
                const minutes = parseEstimate(estimate);
                setEstimate(formatEstimate(minutes) ?? "");
                if (minutes !== task.estimate_minutes) save({ estimate_minutes: minutes }, { estimate_minutes: minutes });
              }}
              className="h-9 w-32 rounded-md border border-line2 bg-transparent px-3 text-[14px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink3 focus:border-accent"
            />
          </FieldRow>
          <ClientSelect
            clients={lookups.clients}
            clientId={task.client?.id ?? null}
            disabled={disabled}
            onChange={(client_id) => {
              const client = lookups.clients.find((c) => c.id === client_id);
              // A task moved to another client leaves its old project behind.
              save({ client_id, project_id: null }, { client: client ? { id: client.id, name: client.name } : null, project: null });
            }}
          />
          <FieldRow label={t("fields.drive")}>
            <div className="flex h-9 items-center gap-2 rounded-md border border-line2 pl-3 pr-1 focus-within:border-accent">
              <input
                value={drive}
                disabled={disabled}
                placeholder={t("drivePlaceholder")}
                onChange={(e) => setDrive(e.target.value)}
                onBlur={() => drive.trim() !== (task.drive_url ?? "") && save({ drive_url: drive }, { drive_url: drive.trim() || null })}
                className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink3"
              />
              {task.drive_url && (
                <a href={safeHref(task.drive_url)} target="_blank" rel="noreferrer" className="flex h-7 items-center whitespace-nowrap rounded-sm bg-chip px-2.5 text-[13px] font-medium text-ink">
                  {t("open")}
                </a>
              )}
            </div>
          </FieldRow>
        </section>

        {video && <VideoSection part="extras" task={{ ...task, shoot_history: detail.task.shoot_history }} lookups={lookups} disabled={disabled} save={save} onChanged={onChanged} />}
      </div>

      <div className="flex flex-col gap-6 px-5 pb-28 pt-6 lg:overflow-auto lg:px-10 lg:pb-10 lg:pt-8">
        {video && <VideoSection part="text" task={task} lookups={lookups} disabled={disabled} save={save} onChanged={onChanged} />}

        <div className="flex flex-col gap-2.5">
          <span className="eyebrow">{t("fields.description")}</span>
          <textarea
            value={description}
            disabled={disabled}
            // A video's words are its script and notes; its description is a side note, so it starts small.
            rows={video ? 2 : 5}
            placeholder={t("descriptionPlaceholder")}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => description.trim() !== (task.description ?? "") && save({ description }, { description: description.trim() || null })}
            className="w-full resize-y rounded-md border border-line2 bg-transparent px-3.5 py-3 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink3 focus:border-accent"
          />
        </div>

        <Comments detail={detail} meId={lookups.me.id} isAdmin={lookups.me.isAdmin} onChanged={onChanged} />
      </div>
      </div>

      <div className="hidden items-center justify-between gap-3 border-t border-line px-10 py-5 lg:flex">
        <span className="text-[13px] leading-snug text-ink3">
          {t("createdBy", { name: detail.creatorName ?? "—", date: formatDate(task.created_at.slice(0, 10)) })}
        </span>
        {detail.canDelete && (
          <button type="button" onClick={remove} className="h-9 cursor-pointer whitespace-nowrap px-3 text-[13px] font-medium text-red-ink">
            {t("delete")}
          </button>
        )}
      </div>

      {/* Mobile: persistent primary action (3c), out of the way while typing (it would sit on the keyboard). */}
      {!disabled && (
        <div className="absolute inset-x-0 bottom-0 flex gap-3 border-t border-line bg-bg px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 group-has-[input:focus]/panel:hidden group-has-[textarea:focus]/panel:hidden lg:hidden">
          <Button
            variant={done ? "secondary" : "primary"}
            size="touch"
            className="min-w-0 flex-1 max-lg:whitespace-normal max-lg:px-3 max-lg:text-[14px] max-lg:leading-tight"
            onClick={() => save({ status: done ? "in_progress" : "done" }, { status: done ? "in_progress" : "done" })}
          >
            {done ? t("reopen") : t("markDone")}
          </Button>
          <button type="button" onClick={copyLink} className="h-14 cursor-pointer whitespace-nowrap rounded-md border border-line2 px-4 text-[13px] text-ink2 sm:hidden">
            {copied ? t("copied") : t("copyLink")}
          </button>
          {detail.canDelete && (
            <button type="button" onClick={remove} aria-label={t("delete")} className="h-14 cursor-pointer rounded-md border border-line2 px-4 text-[13px] text-red-ink">
              {t("delete")}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** One date in the Dates row: its name, the control, and what it means under it. */
function DateField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink3">{label}</span>
      <div className="flex flex-col items-start gap-1">{children}</div>
    </div>
  );
}

function Comments({ detail, meId, isAdmin, onChanged }: { detail: TaskDetail; meId: string; isAdmin: boolean; onChanged: () => void }) {
  const t = useTranslations("task");
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();
  // Comments that arrive while the panel is open (yours just sent) slide in.
  const [seen] = useState(() => new Set(detail.comments.map((c) => c.id)));

  const send = () =>
    startTransition(async () => {
      const res = await addComment(detail.task.id, body);
      if (res.ok) {
        setBody("");
        onChanged();
      }
    });

  return (
    <div className="flex flex-col gap-3">
      <span className="eyebrow">{t("comments")}</span>
      {detail.comments.length === 0 && <p className="text-[14px] text-ink3">{t("noComments")}</p>}
      <ul className="flex flex-col gap-4">
        {detail.comments.map((c) => (
          <li key={c.id} className={`flex gap-3 ${seen.has(c.id) ? "" : "snf-in"}`}>
            {c.author && <Avatar person={c.author} size={28} />}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-baseline gap-2 text-[13px]">
                <span className="font-semibold text-ink">{c.author?.full_name ?? "—"}</span>
                <span className="text-ink3">
                  {formatDate(c.created_at.slice(0, 10))} {c.created_at.slice(11, 16)}
                </span>
                {(c.author?.id === meId || isAdmin) && (
                  <button
                    type="button"
                    onClick={() => startTransition(async () => { await deleteComment(c.id); onChanged(); })}
                    className="ml-auto grid size-7 cursor-pointer place-items-center rounded-sm text-ink3 hover:bg-hover hover:text-red-ink"
                  >
                    <Glyph name="close" size={13} />
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink2">{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <textarea
          value={body}
          rows={2}
          placeholder={t("commentPlaceholder")}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) send();
          }}
          className="w-full resize-y rounded-md border border-line2 bg-transparent px-3.5 py-2.5 text-[14px] leading-relaxed text-ink outline-none placeholder:text-ink3 focus:border-accent"
        />
        <button
          type="button"
          disabled={pending || !body.trim()}
          onClick={send}
          className="h-9 cursor-pointer self-end rounded-md border border-line2 px-3.5 text-[13px] font-medium text-ink disabled:cursor-default disabled:opacity-45"
        >
          {t("commentSend")}
        </button>
      </div>
    </div>
  );
}
