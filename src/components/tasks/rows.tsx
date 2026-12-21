// Task and video rows and cards for Home, the task list, the client page and the calendar. Every one is laid out
// the same way (see item-bits): title, where it belongs, status, dates (shoot, deadline, posting), people.
// The title is the link that opens the item; it stretches over the whole row, and the status button sits above it,
// so the status changes in place without opening anything.
import { useTranslations } from "next-intl";
import { AvatarStack } from "@/components/ui/Avatar";
import { daysBetween, formatShortDate, type IsoDate } from "@/lib/dates";
import { taskDue, type Task } from "@/lib/tasks";
import { PriorityMark, dueTone, useDueText } from "./bits";
import { ItemDates, ItemWhere, LateTag } from "./item-bits";
import { TaskLink } from "./links";
import { StatusMenu } from "./StatusMenu";

/**
 * Title | status | dates | people. Shared by every desktop list so the same thing sits in the same column. Rows
 * measure their own width: in a narrow column (Home beside its sidebar) status and dates go on a second line.
 */
export const ROW_GRID = "grid grid-cols-[minmax(0,1fr)_150px_272px_84px] items-center gap-5";

// The title's link covers its row or card; its focus ring is drawn on that whole area (and not again on the text).
const stretched = "outline-none after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:shadow-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]";

/** Where it belongs, with the priority when it isn't the usual Medium. */
function WhereLine({ task, client = true }: { task: Task; client?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <ItemWhere task={task} client={client} />
      {task.priority !== "medium" && <PriorityMark priority={task.priority} />}
    </span>
  );
}

/** Desktop row (design 1a), in a surface list or the task list table. `card`: Home's lists (no column header). */
export function TaskRow({
  task,
  today,
  inClient = false,
  card = false,
}: {
  task: Task;
  today: IsoDate;
  /** On the client's own page: its name is the title, so it is left out. */
  inClient?: boolean;
  card?: boolean;
}) {
  const late = dueTone(task, today) === "late";
  const done = task.status === "done";
  if (card) return <TaskCardRow task={task} today={today} late={late} done={done} />;
  return (
    <div className={`@container relative hover:bg-hover ${late ? "bg-red-bg hover:bg-red-bg" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 px-[18px] py-3.5 @[720px]:grid-cols-[minmax(0,1fr)_150px_272px_84px]">
        <div className="flex min-w-0 flex-col gap-1.5">
          <TaskLink id={task.id} className={`line-clamp-2 text-[15px] font-medium leading-snug ${done ? "text-ink2 line-through" : ""} ${stretched}`}>
            {task.title}
          </TaskLink>
          <WhereLine task={task} client={!inClient} />
        </div>
        <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-x-5 gap-y-2 @[720px]:contents">
          <span className="relative justify-self-start">
            <StatusMenu task={task} today={today} size="sm" />
          </span>
          <ItemDates task={task} today={today} />
        </div>
        <span className="col-start-2 row-start-1 justify-self-end self-start @[720px]:col-start-4 @[720px]:self-center">
          <AvatarStack people={task.assignees} size={28} />
        </span>
      </div>
    </div>
  );
}

/**
 * Home's row: title over status and where it belongs, the dates and people on the right. With no column header
 * the status needs no column of its own; next to the client it reads as part of the item, not a floating button.
 * Narrow (under 720px, the /tasks breakpoint): the dates go under it.
 */
function TaskCardRow({ task, today, late, done }: { task: Task; today: IsoDate; late: boolean; done: boolean }) {
  return (
    <div className={`@container relative hover:bg-hover ${late ? "bg-red-bg hover:bg-red-bg" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3.5 px-5 py-4 @[720px]:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="flex min-w-0 flex-col gap-2.5">
          <TaskLink id={task.id} className={`line-clamp-2 text-[16px] font-medium leading-snug ${done ? "text-ink2 line-through" : ""} ${stretched}`}>
            {task.title}
          </TaskLink>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <span className="relative">
              <StatusMenu task={task} today={today} size="sm" />
            </span>
            <WhereLine task={task} />
          </div>
        </div>
        <ItemDates task={task} today={today} emptyClassName="@max-[720px]:hidden" className="@[720px]:flex-nowrap col-span-2 row-start-2 @[720px]:col-span-1 @[720px]:col-start-2 @[720px]:row-start-1" />
        <span className="col-start-2 row-start-1 justify-self-end self-start @[720px]:col-start-3 @[720px]:self-center">
          <AvatarStack people={task.assignees} size={28} />
        </span>
      </div>
    </div>
  );
}

/**
 * Short row for a list that is one of several on a screen (the client page): title and tags, status, the one date
 * that matters now, people. Wide: one line. Narrow: title over status and date. The date is the deadline when there
 * is one (it's what can be late), else the posting date, else the shoot.
 */
export function TaskLine({ task, today }: { task: Task; today: IsoDate }) {
  const t = useTranslations();
  const dueText = useDueText();
  const done = task.status === "done";
  const tone = dueTone(task, today);
  const due = taskDue(task, today);
  const video = task.kind === "video";
  const [label, date, sub] = task.due_date
    ? [t("item.deadline"), task.due_date, due ? dueText(due) : null]
    : video && task.publish_date
      ? [t("item.posting"), task.publish_date, null]
      : video && task.shoot?.date
        ? [t("item.shoot"), task.shoot.date, null]
        : [null, null, null];
  const ink = tone === "late" ? "text-red-ink" : tone === "today" ? "text-rust-ink" : "text-ink";
  return (
    <div className={`@container relative hover:bg-hover ${tone === "late" ? "bg-red-bg hover:bg-red-bg" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 @[620px]:grid-cols-[minmax(0,1fr)_150px_150px_72px] @[620px]:px-[18px]">
        <div className="flex min-w-0 flex-col gap-1">
          <TaskLink id={task.id} className={`line-clamp-2 text-[15px] font-medium leading-snug ${done ? "text-ink2 line-through" : ""} ${stretched}`}>
            {task.title}
          </TaskLink>
          <WhereLine task={task} client={false} />
        </div>
        <span className="col-start-2 row-start-1 justify-self-end self-start @[620px]:col-start-4 @[620px]:self-center">
          <AvatarStack people={task.assignees} size={26} />
        </span>
        <div className="col-span-2 flex items-center justify-between gap-3 @[620px]:contents">
          <span className="relative justify-self-start @[620px]:col-start-2 @[620px]:row-start-1">
            <StatusMenu task={task} today={today} size="sm" />
          </span>
          {date ? (
            <span className="flex flex-col items-end gap-1 text-right @[620px]:col-start-3 @[620px]:row-start-1 @[620px]:items-start @[620px]:text-left">
              <span className="whitespace-nowrap text-[13px] leading-none">
                <span className="text-ink3">{label} </span>
                <span className={`font-semibold ${task.due_date ? ink : "text-ink"}`}>{formatShortDate(date)}</span>
              </span>
              {sub && <span className={`whitespace-nowrap text-[12px] leading-none ${tone === "normal" ? "text-ink3" : ink}`}>{sub}</span>}
            </span>
          ) : (
            <span className="@[620px]:col-start-3 @[620px]:row-start-1" />
          )}
        </div>
      </div>
    </div>
  );
}

export function RowList({ children }: { children: React.ReactNode }) {
  return <div className="snf-stack">{children}</div>;
}

/** Phone card: the same pieces stacked. `compact` for long lists (smaller title, no dates). */
export function TaskCardMobile({ task, today, compact = false }: { task: Task; today: IsoDate; compact?: boolean }) {
  const late = dueTone(task, today) === "late";
  const done = task.status === "done";
  return (
    <div className={`relative flex flex-col gap-3 rounded-lg border bg-surf ${compact ? "px-4 py-3.5" : "p-4"} ${late ? "border-red-line" : "border-line"}`}>
      <div className="flex justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <TaskLink id={task.id} className={`${compact ? "text-[16px]" : "text-[18px]"} font-medium leading-snug ${done ? "text-ink2 line-through" : ""} ${stretched}`}>
            {task.title}
          </TaskLink>
          <WhereLine task={task} />
        </div>
        <AvatarStack people={task.assignees} size={30} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <span className="relative">
          <StatusMenu task={task} today={today} size="sm" />
        </span>
        {compact ? late && <LateTag /> : <ItemDates task={task} today={today} slots={false} />}
      </div>
    </div>
  );
}

/** Compact phone row (design 1b "This week"). */
export function TaskRowMobile({ task, today }: { task: Task; today: IsoDate }) {
  return <TaskCardMobile task={task} today={today} compact />;
}

/** "Waiting on client" card: the usual card, plus how long it's been waiting. */
export function WaitingCard({ task, today, large = false }: { task: Task; today: IsoDate; large?: boolean }) {
  const t = useTranslations();
  const days = Math.max(0, daysBetween(task.status_changed_at.slice(0, 10), today));
  return (
    <div className={`relative flex flex-col gap-2.5 rounded-lg border border-line bg-surf ${large ? "p-4" : "px-4 py-3.5"}`}>
      <div className="flex justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <TaskLink id={task.id} className={`${large ? "text-[16px]" : "text-[15px]"} font-medium leading-snug ${stretched}`}>
            {task.title}
          </TaskLink>
          <ItemWhere task={task} />
        </div>
        <AvatarStack people={task.assignees} size={26} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <span className="relative flex flex-wrap items-center gap-x-3 gap-y-2">
          <StatusMenu task={task} today={today} size="sm" />
          <span className="text-[13px] font-semibold text-[var(--waiting-ink)]">{t("task.waitingFor", { days })}</span>
        </span>
        <ItemDates task={task} today={today} slots={false} />
      </div>
    </div>
  );
}
