"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireProfile, requireUserId } from "@/lib/auth";
import { today } from "@/lib/dates";
import { notify } from "@/lib/notify";
import { returnToIdeas } from "@/lib/reshoot";
import { createClient } from "@/lib/supabase/server";
import { clean, DATE_RE, handOffToEditor, type TaskPatch } from "@/lib/task-patch";
import { TASK_SELECT, toTask, type RawTask, type ShotStatus, type Task, type TaskStatus } from "@/lib/tasks";

// Every write goes through RLS with the user's own session; these actions only
// validate shape. Permission errors from Postgres come back as { ok: false }.

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

export type { TaskPatch } from "@/lib/task-patch";

function refresh() {
  revalidatePath("/", "layout");
}

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  waiting_client: "Waiting on client",
  done: "Done",
};

/** Assignees (a video's editor) + creator: the people who care about changes to a task. */
async function watchers(taskId: string): Promise<string[]> {
  const supabase = await createClient();
  const [{ data: task }, { data: assignees }] = await Promise.all([
    supabase.from("tasks").select("created_by, editor_id").eq("id", taskId).maybeSingle(),
    supabase.from("task_assignees").select("user_id").eq("task_id", taskId),
  ]);
  return [
    ...(assignees ?? []).map((a) => a.user_id),
    ...(task?.editor_id ? [task.editor_id] : []),
    ...(task?.created_by ? [task.created_by] : []),
  ];
}

export async function createTask(
  input: TaskPatch & { title: string; assignee_ids: string[]; /** A video filmed off plan: the day it was filmed. */ shoot_date?: string | null },
): Promise<ActionResult<{ id: string }>> {
  const me = await requireProfile();
  const fields = clean(input);
  if (!fields.title) return { ok: false, error: "Title is required." };
  // A video has one editor instead of assignees.
  const isVideo = fields.kind === "video";
  if (isVideo && input.assignee_ids.length && fields.editor_id === undefined) fields.editor_id = input.assignee_ids[0];

  const supabase = await createClient();
  // Filmed on a shoot it wasn't planned for: it goes on that day's shoot (made for the day if there wasn't one),
  // last in the running order, already ticked off.
  let shootOrder: number | null = null;
  if (input.shoot_date && input.shoot_date > today()) return { ok: false, error: "A video can't be filmed on a day that hasn't come yet." };
  if (isVideo && !fields.shoot_id && fields.client_id && input.shoot_date && DATE_RE.test(input.shoot_date)) {
    const { data: day } = await supabase.from("shoot_days").select("id").eq("client_id", fields.client_id).eq("date", input.shoot_date).limit(1).maybeSingle();
    if (day) fields.shoot_id = day.id;
    else {
      const { data: made, error: dErr } = await supabase
        .from("shoot_days")
        .insert({ client_id: fields.client_id, date: input.shoot_date, created_by: me.id })
        .select("id")
        .single();
      if (dErr) return { ok: false, error: dErr.message };
      fields.shoot_id = made.id;
    }
  }
  if (isVideo && fields.shoot_id) {
    const { data: last } = await supabase
      .from("tasks")
      .select("shoot_order")
      .eq("shoot_id", fields.shoot_id)
      .not("shoot_order", "is", null)
      .order("shoot_order", { ascending: false })
      .limit(1);
    shootOrder = (last?.[0]?.shoot_order ?? -1) + 1;
  }
  const { data, error } = await supabase
    .from("tasks")
    .insert((shootOrder === null ? fields : { ...fields, shoot_order: shootOrder }) as TaskPatch)
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };

  if (isVideo) {
    const editor = fields.editor_id;
    if (editor) after(() => notify({ event: "task_assigned", taskId: data.id, recipientIds: [editor], actorId: me.id }));
  } else if (input.assignee_ids.length) {
    const { error: aErr } = await supabase
      .from("task_assignees")
      .insert(input.assignee_ids.map((user_id) => ({ task_id: data.id, user_id })));
    if (aErr) return { ok: false, error: aErr.message };
    after(() => notify({ event: "task_assigned", taskId: data.id, recipientIds: input.assignee_ids, actorId: me.id }));
  }
  refresh();
  return { ok: true, data: { id: data.id } };
}

export async function updateTask(id: string, patch: TaskPatch): Promise<ActionResult> {
  const me = await requireProfile();
  const fields = clean(patch);
  if (fields.title === "") return { ok: false, error: "Title is required." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update(fields).eq("id", id).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "You can't edit this task." };
  if (fields.publish_date) await handOffToEditor(supabase, id, fields.publish_date, me.id);
  if (fields.editor_id) {
    const editor = fields.editor_id;
    after(() => notify({ event: "task_assigned", taskId: id, recipientIds: [editor], actorId: me.id }));
  }
  if (fields.status) {
    const status = fields.status;
    // Who to tell is looked up after the answer is sent: the change shouldn't wait on it.
    after(async () => notify({ event: "task_status_changed", taskId: id, recipientIds: await watchers(id), actorId: me.id, extra: { status: STATUS_LABEL[status] } }));
  }
  refresh();
  return { ok: true, data: null };
}

export async function setAssignees(id: string, userIds: string[]): Promise<ActionResult> {
  const me = await requireProfile();
  const supabase = await createClient();
  // Videos: the picker sets the one editor.
  const { data: kind } = await supabase.from("tasks").select("kind").eq("id", id).maybeSingle();
  if (kind?.kind === "video") return updateTask(id, { editor_id: userIds.at(-1) ?? null });
  const { data: current, error } = await supabase
    .from("task_assignees")
    .select("user_id")
    .eq("task_id", id);
  if (error) return { ok: false, error: error.message };

  const have = new Set((current ?? []).map((r) => r.user_id));
  const want = new Set(userIds);
  const add = [...want].filter((u) => !have.has(u));
  const remove = [...have].filter((u) => !want.has(u));

  if (add.length) {
    const { error: e } = await supabase
      .from("task_assignees")
      .insert(add.map((user_id) => ({ task_id: id, user_id })));
    if (e) return { ok: false, error: e.message };
    after(() => notify({ event: "task_assigned", taskId: id, recipientIds: add, actorId: me.id }));
  }
  if (remove.length) {
    const { error: e } = await supabase
      .from("task_assignees")
      .delete()
      .eq("task_id", id)
      .in("user_id", remove);
    if (e) return { ok: false, error: e.message };
  }
  refresh();
  return { ok: true, data: null };
}

export async function deleteTask(id: string): Promise<ActionResult> {
  await requireProfile();
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "You can't delete this task." };
  refresh();
  return { ok: true, data: null };
}

export type TaskComment = {
  id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  author: { id: string; full_name: string; initials: string; avatar_bg: string; avatar_fg: string; avatar_url?: string | null } | null;
};

export type TaskDetail = {
  task: Task;
  comments: TaskComment[];
  creatorName: string | null;
  canEdit: boolean;
  canDelete: boolean;
};

export async function loadTask(id: string): Promise<ActionResult<TaskDetail>> {
  const supabase = await createClient();
  const userId = await requireUserId();

  // One round: the task with its creator, its comments, who I am, and my roles on clients (to see whether I manage
  // this one). All of it is small, so nothing waits on the task to arrive first.
  const [me, { data: raw, error }, { data: comments }, { data: roles }] = await Promise.all([
    requireProfile(),
    supabase
      .from("tasks")
      .select(`${TASK_SELECT}, creator:profiles!tasks_created_by_fkey(full_name)`)
      .eq("id", id)
      .maybeSingle<RawTask & { creator: { full_name: string } | null }>(),
    supabase
      .from("task_comments")
      .select("id, body, created_at, edited_at, author:profiles(id, full_name, initials, avatar_bg, avatar_fg, avatar_url)")
      .eq("task_id", id)
      .order("created_at")
      .returns<TaskComment[]>(),
    supabase.from("client_members").select("client_id, role").eq("user_id", userId),
  ]);
  if (error) return { ok: false, error: error.message };
  if (!raw) return { ok: false, error: "not_found" };

  const task = toTask(raw);
  const creator = raw.creator;
  const managerRes = { data: task.client ? (roles ?? []).find((r) => r.client_id === task.client!.id) ?? null : null };

  const isAdmin = me.role === "admin";
  const isManager = managerRes.data?.role === "manager";
  const isCreator = task.created_by === me.id;
  const isAssignee = task.assignees.some((a) => a.id === me.id);

  return {
    ok: true,
    data: {
      task,
      comments: comments ?? [],
      creatorName: creator?.full_name ?? null,
      canEdit: isAdmin || isManager || isCreator || isAssignee,
      canDelete: isAdmin || isManager || isCreator,
    },
  };
}

export async function addComment(taskId: string, body: string): Promise<ActionResult> {
  const me = await requireProfile();
  const text = body.trim();
  if (!text) return { ok: false, error: "Empty comment." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("task_comments")
    .insert({ task_id: taskId, author_id: me.id, body: text });
  if (error) return { ok: false, error: error.message };
  const recipients = await watchers(taskId);
  after(() => notify({ event: "task_commented", taskId, recipientIds: recipients, actorId: me.id, extra: { body: text.slice(0, 280) } }));
  return { ok: true, data: null };
}

export async function deleteComment(commentId: string): Promise<ActionResult> {
  await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.from("task_comments").delete().eq("id", commentId);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: null };
}

export async function addSubtask(
  parentId: string,
  input: { title: string; assignee_id: string | null; due_date: string | null },
): Promise<ActionResult<{ id: string }>> {
  const me = await requireProfile();
  const title = input.title.trim();
  if (!title) return { ok: false, error: "Title is required." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({ title, parent_id: parentId, kind: "subtask", due_date: input.due_date && DATE_RE.test(input.due_date) ? input.due_date : null })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  if (input.assignee_id) {
    await supabase.from("task_assignees").insert({ task_id: data.id, user_id: input.assignee_id });
    const assignee = input.assignee_id;
    after(() => notify({ event: "task_assigned", taskId: data.id, recipientIds: [assignee], actorId: me.id }));
  }
  refresh();
  return { ok: true, data: { id: data.id } };
}

export async function listSubtasks(parentId: string): Promise<Task[]> {
  await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.from("tasks").select(TASK_SELECT).eq("parent_id", parentId).order("created_at").returns<RawTask[]>();
  return (data ?? []).map(toTask);
}

/** Reshoot: the footage can't be used, so the video goes back to ideas with the attempt kept in its history. */
export async function returnVideoToIdeas(id: string, reason: string): Promise<ActionResult> {
  const me = await requireProfile();
  const res = await returnToIdeas(await createClient(), id, reason, me.id);
  if (!res.ok) return res;
  refresh();
  return { ok: true, data: null };
}

/** On set: mark a video shot / not shot (crew can do this without full edit rights). */
export async function setShotStatus(taskId: string, status: ShotStatus): Promise<ActionResult> {
  const me = await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_shot", { tid: taskId, new_status: status });
  if (error) return { ok: false, error: error.message };
  // Filmed and already dated: the editor takes it over now (the crew steps off it).
  if (status === "shot") {
    const { data } = await supabase.from("tasks").select("publish_date").eq("id", taskId).maybeSingle();
    if (data?.publish_date) await handOffToEditor(supabase, taskId, data.publish_date, me.id);
  }
  refresh();
  return { ok: true, data: null };
}

export type VersionInfo = {
  id: string;
  version: number;
  url: string;
  note: string | null;
  created_at: string;
  decision: { status: "approved" | "changes"; approver_name: string; comment: string | null } | null;
};

export type ReviewState = { versions: VersionInfo[]; script: { status: "approved" | "changes"; approver_name: string; comment: string | null } | null };

/** Versions sent to the client, each with the client's latest decision; plus the script decision. */
export async function loadReview(taskId: string): Promise<ReviewState> {
  await requireProfile();
  const supabase = await createClient();
  const [{ data: versions }, { data: approvals }] = await Promise.all([
    supabase.from("video_versions").select("id, version, url, note, created_at").eq("task_id", taskId).order("version", { ascending: false }),
    supabase.from("approvals").select("kind, version_id, status, approver_name, comment, created_at").eq("task_id", taskId).order("created_at", { ascending: false }),
  ]);
  const latest = (pred: (a: NonNullable<typeof approvals>[number]) => boolean) => (approvals ?? []).find(pred) ?? null;
  return {
    versions: (versions ?? []).map((v) => {
      const d = latest((a) => a.kind === "video" && a.version_id === v.id);
      return { ...v, decision: d ? { status: d.status as "approved" | "changes", approver_name: d.approver_name, comment: d.comment } : null };
    }),
    script: (() => {
      const d = latest((a) => a.kind === "script");
      return d ? { status: d.status as "approved" | "changes", approver_name: d.approver_name, comment: d.comment } : null;
    })(),
  };
}

/** New cut for the client: version n+1, video moves to revision (waiting on client). */
export async function addVersion(taskId: string, input: { url: string; note: string; notifyClient: boolean }): Promise<ActionResult> {
  const me = await requireProfile();
  const url = input.url.trim();
  if (!url) return { ok: false, error: "Link is required." };
  const supabase = await createClient();
  const { data: last } = await supabase.from("video_versions").select("version").eq("task_id", taskId).order("version", { ascending: false }).limit(1).maybeSingle();
  const version = (last?.version ?? 0) + 1;
  const { error } = await supabase
    .from("video_versions")
    .insert({ task_id: taskId, version, url: url.startsWith("http") ? url : `https://${url}`, note: input.note.trim() || null, created_by: me.id });
  if (error) return { ok: false, error: error.message };

  const { data: task } = await supabase.from("tasks").select("title, phase, client_id").eq("id", taskId).single();
  if (task && (task.phase ?? 0) < 3) await supabase.from("tasks").update({ phase: 3 }).eq("id", taskId);
  if (task?.client_id) {
    const clientId = task.client_id;
    const title = task.title;
    after(async () => {
      const { createAdminClient } = await import("@/lib/supabase/server");
      await createAdminClient().from("portal_activity").insert({ client_id: clientId, message: `Version ${version} of “${title}” sent for review` });
      if (input.notifyClient) {
        const { emailClient } = await import("@/lib/notify");
        await emailClient({
          clientId,
          subject: `New video to review: ${title}`,
          heading: `A new version of “${title}” is ready for your review`,
          lines: input.note.trim() ? [input.note.trim()] : [],
          path: `/video/${taskId}`,
        });
      }
    });
  }
  refresh();
  return { ok: true, data: null };
}
