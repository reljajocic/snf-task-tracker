import { dueLabel, isOverdue, type DueLabel, type IsoDate } from "@/lib/dates";
import { parseFormat, type PostFormat } from "@/lib/formats";

export const STATUSES = ["todo", "in_progress", "waiting_client", "done"] as const;
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const TASK_TYPES = ["script", "shoot", "edit", "revision", "publish", "meeting", "admin", "other"] as const;

/** Video phases 0–4; phase 5 means published. */
export const PHASES = ["script", "shoot", "edit", "revision", "publish"] as const;
export const PUBLISHED_PHASE = 5;
export const SHOT_STATUSES = ["to_shoot", "shot", "not_shot"] as const;
export type ShotStatus = (typeof SHOT_STATUSES)[number];

/** Default script sections for a new video (design: Hook, Lead, Body, CTA). */
export const SCRIPT_SECTIONS = ["Hook", "Lead", "Body", "Open loop", "CTA"] as const;
export type ScriptSection = { label: string; text: string };

export type TaskStatus = (typeof STATUSES)[number];
export type TaskPriority = (typeof PRIORITIES)[number];
export type TaskType = (typeof TASK_TYPES)[number];

export const STATUS_COLOR: Record<TaskStatus, string> = {
  todo: "var(--status-todo)",
  in_progress: "var(--status-in-progress)",
  waiting_client: "var(--status-waiting)",
  done: "var(--status-done)",
};

export const PRIORITY_COLOR: Record<TaskPriority, string> = {
  low: "var(--prio-low)",
  medium: "var(--prio-medium)",
  high: "var(--prio-high)",
  urgent: "var(--prio-urgent)",
};

export type Person = {
  id: string;
  full_name: string;
  initials: string;
  avatar_bg: string;
  avatar_fg: string;
  avatar_url?: string | null;
};

export type Task = {
  id: string;
  kind: "task" | "video" | "subtask";
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  type: TaskType | null;
  due_date: IsoDate | null;
  estimate_minutes: number | null;
  drive_url: string | null;
  position: number;
  status_changed_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  client: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
  parent: { id: string; title: string } | null;
  /** For videos: just the editor (see `editor`); the video is in their tasks and nobody else's. */
  assignees: Person[];
  // Video fields (kind = "video"); null/empty for plain tasks.
  phase: number | null;
  content_type: string | null;
  /** What the post is: a video, a photo or a carousel. */
  format: PostFormat;
  on_camera: string | null;
  location: string | null;
  profile: string | null;
  script: ScriptSection[];
  reference_url: string | null;
  /** The post's link once it's out (Instagram, TikTok…), for the client's monthly report. */
  post_url: string | null;
  note: string | null;
  publish_date: IsoDate | null;
  published_at: IsoDate | null;
  dropped_at: IsoDate | null;
  shoot_id: string | null;
  shoot_time: string | null;
  /** Position in the shoot day's running order (null = not placed yet). */
  shoot_order: number | null;
  shot_status: ShotStatus | null;
  shoot: { id: string; date: IsoDate; location: string | null } | null;
  /** Who edits the video (one person). */
  editor: Person | null;
  /** Who films it, when it isn't the shoot day's crew. */
  shooter: Person | null;
  subtask_count: number;
  subtask_done: number;
  /** The client's latest word on the script, from the portal. */
  script_decision: ScriptDecision | null;
  /** Earlier shoots whose footage couldn't be used (newest first). See "return to ideas". */
  shoot_history: ShootAttempt[];
};

/** One filmed (or scheduled) attempt that was sent back to ideas, as it was at that moment. */
export type ShootAttempt = {
  shoot_date: IsoDate | null;
  location: string | null;
  shoot_time: string | null;
  on_camera: string | null;
  shot_status: string | null;
  publish_date: IsoDate | null;
  reason: string;
  returned_at: string;
  returned_by: { full_name: string } | null;
};

export type ScriptDecision = { status: "approved" | "changes"; approver_name: string; comment: string | null; created_at: string };

const PERSON_COLS = "id, full_name, initials, avatar_bg, avatar_fg, avatar_url";

/** PostgREST select that returns rows shaped like `RawTask` (see `toTask`). */
export const TASK_SELECT = `
  id, kind, title, description, status, priority, type, due_date, estimate_minutes, drive_url,
  position, status_changed_at, completed_at, created_at, updated_at, created_by,
  client:clients(id, name),
  project:projects(id, name),
  parent:parent_id(id, title),
  task_assignees(profile:profiles(${PERSON_COLS})),
  phase, content_type, format, on_camera, location, profile, script, reference_url, post_url, note,
  publish_date, published_at, dropped_at, shoot_id, shoot_time, shoot_order, shot_status,
  shoot:shoot_days(id, date, location),
  editor:profiles!tasks_editor_id_fkey(${PERSON_COLS}),
  shooter:profiles!tasks_shooter_id_fkey(${PERSON_COLS}),
  subtasks:tasks!parent_id(status),
  approvals(kind, status, approver_name, comment, created_at),
  shoot_history:video_shoot_history(shoot_date, location, shoot_time, on_camera, shot_status, publish_date, reason, returned_at, returned_by:profiles(full_name))
`;

/**
 * The same, for lists (Home, Kanban, calendar, task list, clients): without the long text no list shows (script,
 * description, note) and without the shoot history. The task window loads the whole task with `TASK_SELECT`.
 */
export const TASK_LIST_SELECT = TASK_SELECT.replace(" description,", "")
  .replace(" script, reference_url, post_url, note,", " post_url,")
  .replace(/,\s*shoot_history:[^\n]*\n/, "\n");

export type RawTask = Omit<Task, "assignees" | "subtask_count" | "subtask_done" | "script_decision" | "shoot_history"> & {
  shoot_history?: ShootAttempt[] | null;
  task_assignees: { profile: Person | null }[];
  subtasks: { status: TaskStatus }[] | null;
  approvals?: (ScriptDecision & { kind: string })[] | null;
};

export function toTask(raw: RawTask): Task {
  const { task_assignees, subtasks, approvals, shoot_history, ...rest } = raw;
  const decision = (approvals ?? []).filter((a) => a.kind === "script").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return {
    ...rest,
    script: Array.isArray(rest.script) ? rest.script : [],
    format: parseFormat(rest.format),
    subtask_count: subtasks?.length ?? 0,
    subtask_done: subtasks?.filter((x) => x.status === "done").length ?? 0,
    script_decision: decision
      ? { status: decision.status, approver_name: decision.approver_name, comment: decision.comment, created_at: decision.created_at }
      : null,
    shoot_history: [...(shoot_history ?? [])].sort((a, b) => b.returned_at.localeCompare(a.returned_at)),
    assignees:
      rest.kind === "video"
        ? rest.editor
          ? [rest.editor]
          : []
        : task_assignees
            .map((a) => a.profile)
            .filter((p): p is Person => p !== null)
            .sort((a, b) => a.full_name.localeCompare(b.full_name)),
  };
}

export const isDone = (t: Pick<Task, "status">) => t.status === "done";

type ShootState = Pick<Task, "dropped_at" | "phase" | "shot_status" | "shoot_id" | "publish_date">;
const isIdea = (t: ShootState) =>
  !t.dropped_at && !t.publish_date && !t.shoot_id && (t.phase ?? 0) < 2 && t.shot_status !== "shot";

/** A video that's on a shoot day, filmed or scheduled, and so can be sent back to ideas for a reshoot. */
export const canReturnToIdeas = (t: ShootState) => !t.dropped_at && (t.phase ?? 0) < PUBLISHED_PHASE && !isIdea(t);

/** The attempt to reshoot, when the video is back among the ideas after a shoot that didn't work out. */
export const pendingReshoot = (t: ShootState & Pick<Task, "shoot_history">): ShootAttempt | null =>
  isIdea(t) ? (t.shoot_history[0] ?? null) : null;

export function taskOverdue(t: Task, today: IsoDate) {
  return isOverdue(t.due_date, today, isDone(t));
}

export function taskDue(t: Task, today: IsoDate): DueLabel | null {
  return t.due_date ? dueLabel(t.due_date, today, isDone(t)) : null;
}

/** Sort by deadline (no deadline last), then title. */
export function byDue(a: Task, b: Task) {
  if (a.due_date !== b.due_date) {
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  }
  return a.title.localeCompare(b.title);
}

/** "2h", "30m", "1h 30m" — estimates are stored in minutes. */
export function formatEstimate(minutes: number | null): string | null {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Parses "2h", "1.5h", "90m", "1h 30m", "45" (minutes) → minutes, or null. */
export function parseEstimate(input: string): number | null {
  const s = input.trim().toLowerCase().replace(",", ".");
  if (!s) return null;
  const hm = s.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/);
  if (hm && (hm[1] || hm[2])) {
    const total = Math.round(Number(hm[1] ?? 0) * 60 + Number(hm[2] ?? 0));
    return total > 0 ? total : null;
  }
  if (/^\d+$/.test(s)) return Number(s) > 0 ? Number(s) : null;
  return null;
}

/** "Edit, step 3 of 5", or "Published". Labels come from i18n; this returns the parts. */
export function phaseInfo(phase: number | null) {
  const p = phase ?? 0;
  return { index: Math.min(p, PHASES.length - 1), published: p >= PUBLISHED_PHASE, step: Math.min(p + 1, PHASES.length) };
}

/** Client-facing status of a video in the posting schedule. */
export type PostingStatus = "published" | "not_published" | "shot" | "not_shot" | "to_shoot" | "dropped";

export function postingStatus(t: Pick<Task, "phase" | "shot_status" | "publish_date" | "dropped_at">, today: IsoDate): PostingStatus {
  if (t.dropped_at) return "dropped";
  if ((t.phase ?? 0) >= PUBLISHED_PHASE) return "published";
  if (t.publish_date && t.publish_date < today) return "not_published";
  if (t.shot_status === "shot" || (t.phase ?? 0) >= 2) return "shot";
  if (t.shot_status === "not_shot") return "not_shot";
  return "to_shoot";
}

export const POSTING_STATUS_COLOR: Record<PostingStatus, string> = {
  published: "var(--status-done)",
  shot: "var(--status-in-progress)",
  to_shoot: "var(--status-todo)",
  not_shot: "var(--prio-urgent)",
  not_published: "var(--prio-urgent)",
  dropped: "var(--ink3)",
};

/**
 * The one status an item shows everywhere: a task's status, or a video's phase (a video's status follows its phase
 * in the database: revision waits on the client, published is done). Dropped videos say so.
 */
export type ItemStatus = TaskStatus | (typeof PHASES)[number] | "published" | "dropped";

export function itemStatus(t: Pick<Task, "kind" | "status" | "phase" | "dropped_at">): ItemStatus {
  if (t.kind !== "video") return t.status;
  if (t.dropped_at) return "dropped";
  const p = t.phase ?? 0;
  return p >= PUBLISHED_PHASE ? "published" : PHASES[p];
}

export const ITEM_STATUS_COLOR: Record<ItemStatus, string> = {
  ...STATUS_COLOR,
  script: "var(--status-todo)",
  shoot: "var(--status-shoot)",
  edit: "var(--status-in-progress)",
  revision: "var(--status-waiting)",
  publish: "var(--accent)",
  published: "var(--status-done)",
  dropped: "var(--ink3)",
};
