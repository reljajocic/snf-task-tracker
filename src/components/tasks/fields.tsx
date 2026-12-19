"use client";

// Form controls shared by the task panel (3a/3c) and the new-task form (3b/3d).
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import type { ClientOption, Lookups } from "@/lib/data";
import { PRIORITIES, PRIORITY_COLOR, STATUSES, STATUS_COLOR, TASK_TYPES, type Person, type TaskPriority, type TaskStatus, type TaskType } from "@/lib/tasks";
import { Pill } from "./bits";

export const selectClass =
  "h-9 cursor-pointer appearance-none rounded-md border border-line2 bg-transparent bg-[url(/brand/chevron.svg)] bg-[length:10px] bg-[right_12px_center] bg-no-repeat pl-3 pr-8 text-[14px] font-medium text-ink outline-none focus:border-accent disabled:cursor-default";

export const inputClass =
  "h-[42px] rounded-md border border-line2 bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-ink3 focus:border-accent";

/** Label column + control, separated by hairlines (design 3a). */
export function FieldRow({ label, children, top }: { label: string; children: ReactNode; top?: boolean }) {
  return (
    <div className={`grid grid-cols-[96px_minmax(0,1fr)] gap-4 border-t border-line py-2.5 sm:grid-cols-[120px_minmax(0,1fr)] ${top ? "items-start" : "items-center"}`}>
      <span className={`text-[13px] font-medium text-ink3 ${top ? "pt-2.5" : ""}`}>{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function StatusPicker({ value, onChange, disabled, size }: { value: TaskStatus; onChange: (s: TaskStatus) => void; disabled?: boolean; size?: "md" | "lg" }) {
  const t = useTranslations("status");
  return (
    <div className="flex flex-wrap gap-1.5">
      {STATUSES.map((s) => (
        <Pill key={s} size={size} selected={value === s} disabled={disabled} onClick={() => onChange(s)}>
          <span className="size-2 rounded-full" style={{ background: STATUS_COLOR[s] }} />
          {t(s)}
        </Pill>
      ))}
    </div>
  );
}

export function PriorityPicker({ value, onChange, disabled, size }: { value: TaskPriority; onChange: (p: TaskPriority) => void; disabled?: boolean; size?: "md" | "lg" }) {
  const t = useTranslations("priority");
  return (
    <div className="flex flex-wrap gap-1.5">
      {PRIORITIES.map((p) => (
        <Pill key={p} size={size} selected={value === p} disabled={disabled} onClick={() => onChange(p)}>
          <span className="size-2 rounded-[2px]" style={{ background: PRIORITY_COLOR[p] }} />
          {t(p)}
        </Pill>
      ))}
    </div>
  );
}

export function TypePicker({ value, onChange, disabled, size }: { value: TaskType | null; onChange: (t: TaskType | null) => void; disabled?: boolean; size?: "md" | "lg" }) {
  const t = useTranslations("taskType");
  return (
    <div className="flex flex-wrap gap-1.5">
      {TASK_TYPES.map((ty) => (
        <Pill key={ty} size={size} selected={value === ty} disabled={disabled} onClick={() => onChange(value === ty ? null : ty)}>
          {t(ty)}
        </Pill>
      ))}
    </div>
  );
}

export function PeoplePicker({
  people,
  value,
  onChange,
  disabled,
  size = "md",
}: {
  people: Person[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  size?: "md" | "lg";
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {people.map((p) => {
        const selected = value.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(selected ? value.filter((v) => v !== p.id) : [...value, p.id])}
            className={`inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border pl-1 font-medium disabled:cursor-default ${
              size === "lg" ? "h-[38px] pr-3.5 text-[14px]" : "h-[34px] pr-3 text-[13px]"
            } ${selected ? "border-seg bg-seg text-seg-ink" : "border-line2 text-ink2 hover:text-ink"}`}
          >
            <Avatar person={p} size={size === "lg" ? 28 : 26} />
            {shortName(p, people)}
          </button>
        );
      })}
    </div>
  );
}

/** First name, plus the last name's initial when two people share it ("Marko", "Marko V."). */
export function shortName(p: Person, among: Person[]) {
  const [first, ...rest] = p.full_name.trim().split(/\s+/);
  const clash = among.some((o) => o.id !== p.id && o.full_name.trim().split(/\s+/)[0] === first);
  return clash && rest.length ? `${first} ${rest[rest.length - 1].charAt(0)}.` : first;
}

/**
 * People work for a client can be assigned to: its team. Personal tasks (no client) can go to
 * anyone. People already assigned stay listed so they can be removed.
 */
export function assignablePeople(lookups: Lookups, clientId: string | null | undefined, keep: string[] = []) {
  const client = clientId ? lookups.clients.find((c) => c.id === clientId) : undefined;
  if (!client) return lookups.people;
  return lookups.people.filter((p) => client.team.includes(p.id) || keep.includes(p.id));
}

/** Projects a user may file under for a client (members: only their projects). */
/** The task's client. Only clients you're on the team of (and the one it already has). */
export function ClientSelect({
  clients,
  clientId,
  onChange,
  disabled,
  layout = "rows",
}: {
  clients: ClientOption[];
  clientId: string | null;
  onChange: (clientId: string | null) => void;
  disabled?: boolean;
  layout?: "rows" | "grid";
}) {
  const t = useTranslations("task");
  const selectable = clients.filter((c) => c.isTeam || c.id === clientId);

  const clientSelect = (
    <select value={clientId ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} className={`${selectClass} ${layout === "grid" ? "h-[42px] w-full" : ""}`}>
      <option value="">{t("noClient")}</option>
      {selectable.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );

  if (layout === "grid") {
    return (
      <>
        <label className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-ink3">{t("fields.client")}</span>
          {clientSelect}
        </label>
      </>
    );
  }
  return (
    <>
      <FieldRow label={t("fields.client")}>
        <span className="flex items-center gap-3 [&>select]:min-w-0 [&>select]:flex-1 sm:[&>select]:flex-none">
          {clientSelect}
          {/* The client's own page, one tap from any video or task of theirs. */}
          {clientId && (
            <Link href={`/clients/${clientId}`} aria-label={t("openClient")} className="-mx-1.5 inline-flex flex-none items-center gap-1 whitespace-nowrap px-1.5 text-[13px] font-medium text-ink2 hover:text-ink max-lg:min-h-11 max-lg:min-w-11 max-lg:justify-center">
              <span className="max-sm:hidden">{t("openClient")}</span> <span aria-hidden>↗</span>
            </Link>
          )}
        </span>
      </FieldRow>
    </>
  );
}
