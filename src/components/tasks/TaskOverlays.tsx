"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import type { Lookups } from "@/lib/data";
import type { IsoDate } from "@/lib/dates";
import { STATUSES, type TaskStatus } from "@/lib/tasks";
import { NewTaskModal } from "./NewTaskModal";
import { TaskPanel } from "./TaskPanel";

/**
 * Mounted once in the app layout. Shows the task panel for ?task=<id> and the new-task
 * form for ?new=1 (optionally prefilled with &client=, &due=, &status=).
 */
export function TaskOverlays({ lookups, today }: { lookups: Lookups; today: IsoDate }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const taskId = params.get("task");
  const isNew = params.get("new") === "1";

  const close = useCallback(() => {
    const next = new URLSearchParams(params);
    // `client` and `profile` stay: on the video bank, schedule and task list they're the page's own
    // filter (the new-video form just borrows them as defaults), so closing must not reset the page.
    for (const k of ["task", "new", "project", "due", "status", "kind", "publish", "shoot", "stage"]) next.delete(k);
    const qs = next.toString();
    // Only the address changes: the page under the overlay is already up to date (every save refreshes it).
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  }, [params, pathname]);

  const status = params.get("status");

  return (
    <>
      {taskId && <TaskPanel key={taskId} id={taskId} lookups={lookups} today={today} onClose={close} />}
      {isNew && (
        <NewTaskModal
          lookups={lookups}
          today={today}
          onClose={close}
          defaults={{
            client_id: params.get("client"),
            due_date: params.get("due"),
            status: STATUSES.includes(status as TaskStatus) ? (status as TaskStatus) : undefined,
            kind: params.get("kind") === "video" ? "video" : undefined,
            publish_date: params.get("publish"),
            shoot_id: params.get("shoot"),
            profile: params.get("profile"),
            stage: params.get("stage") === "shot" ? "shot" : params.get("stage") === "published" ? "published" : undefined,
          }}
        />
      )}
    </>
  );
}
