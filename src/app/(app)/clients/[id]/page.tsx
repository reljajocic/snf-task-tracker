import { IntentLink as Link } from "@/components/ui/IntentLink";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TaskLine } from "@/components/tasks/rows";
import { requireProfile } from "@/lib/auth";
import { getClient } from "@/lib/clients";
import { getLookups, getTasks } from "@/lib/data";
import { formatShortDate, today as getToday, weekdayIndex } from "@/lib/dates";
import { byDue } from "@/lib/tasks";
import { getInvoiceAccess } from "@/lib/finance";
import { ClientHeader } from "./ClientHeader";
import { ClientTeam } from "./ClientTeam";
import { ClientReminders } from "./ClientReminders";
import { createClient } from "@/lib/supabase/server";
import type { ClientReminder } from "@/lib/reminders";
import { Segmented } from "@/components/ui/Segmented";
import { ClientContact } from "./ClientContact";


// 6b / 6d
export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const [{ id }, { tab }, me, lookups, t] = await Promise.all([params, searchParams, requireProfile(), getLookups(), getTranslations()]);
  const showDone = tab === "done";
  const supabase = await createClient();
  const [data, tasks, invoiceAccess, { data: reminders }, { data: nextShoot }, { count: videosInWork }] = await Promise.all([
    getClient(id),
    getTasks({ includeDone: true }),
    getInvoiceAccess(),
    // RLS: only the viewer's own reminders.
    supabase.from("client_reminders").select("id, title, remind_on, repeat").eq("client_id", id).is("done_at", null).order("remind_on"),
    supabase.from("shoot_days").select("date").eq("client_id", id).gte("date", getToday()).order("date").limit(1).maybeSingle(),
    // Every video still on its way (the task list above only has the ones with a posting date).
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("client_id", id).eq("kind", "video").is("dropped_at", null).lt("phase", 5),
  ]);
  if (!data) notFound();
  const { client, members } = data;
  const today = getToday();

  const isAdmin = me.role === "admin";
  const canManage = isAdmin || members.some((m) => m.profile.id === me.id && m.role === "manager");
  const clientTasks = tasks.filter((x) => x.client?.id === client.id);
  const shown = clientTasks.filter((x) => (showDone ? x.status === "done" : x.status !== "done")).sort(byDue);

  // The client's work elsewhere in the app, with what's next there.
  const nextPost = clientTasks.filter((x) => x.kind === "video" && !x.dropped_at && (x.phase ?? 0) < 5).map((x) => x.publish_date).filter((d): d is string => !!d && d >= today).sort()[0] ?? null;
  const day = (d: string | null) =>
    d ? (
      <>
        <span className="max-lg:hidden">{t("weekday.short", { day: String(weekdayIndex(d)) })} </span>
        {formatShortDate(d)}
      </>
    ) : null;
  const shortcuts = [
    { href: `/content/videos?client=${client.id}`, label: t("clients.videos"), value: videosInWork ? t("clients.inWork", { count: videosInWork }) : null, none: t("clients.noVideos") },
    { href: `/content/shoots?client=${client.id}`, label: t("clients.nextShoot"), value: day(nextShoot?.date ?? null), none: t("clients.notPlanned") },
    { href: `/content/schedule?client=${client.id}`, label: t("clients.nextPost"), value: day(nextPost), none: t("clients.notPlanned") },
  ];

  const h2 = (text: string) => <h2 className="section-title text-[18px] leading-[1.1] lg:text-[20px]">{text}</h2>;

  return (
    <div className="flex flex-col">
      <ClientHeader client={client} active="overview" canManage={canManage} invoices={invoiceAccess.finance || invoiceAccess.clientIds.includes(client.id)} />

      <div className="grid grid-cols-1 items-start gap-9 px-5 pb-[calc(120px+env(safe-area-inset-bottom))] pt-7 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10 lg:px-10 lg:pb-10 wide:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-8">
          <nav aria-label={t("clients.elsewhere")} className="grid grid-cols-3 gap-2 lg:gap-3">
            {shortcuts.map((s) => (
              <Link key={s.href} href={s.href} className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-line bg-surf px-2.5 py-3 hover:border-line2 hover:bg-hover lg:px-4 lg:py-3.5">
                <span className="flex items-center justify-between gap-1 text-[13px] font-medium leading-none text-ink2">
                  <span className="truncate">{s.label}</span>
                  <span aria-hidden className="text-ink3">↗</span>
                </span>
                <span className={`truncate text-[14px] font-semibold leading-tight lg:text-[16px] ${s.value ? "text-ink" : "font-normal text-ink3"}`}>{s.value ?? s.none}</span>
              </Link>
            ))}
          </nav>

          <section className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-4">
                {h2(t("clients.tasks"))}
                <Link href={`/clients/${client.id}?${showDone ? "tab=done&" : ""}new=1&client=${client.id}`} scroll={false} className="-mx-1.5 inline-flex min-h-11 items-center whitespace-nowrap px-1.5 text-[14px] font-medium text-rust-ink lg:hidden">
                  {t("common.newTask")}
                </Link>
              </span>
              <Segmented
                size="sm"
                items={[
                  { key: "open", label: t("clients.openTab"), href: `/clients/${client.id}`, active: !showDone },
                  { key: "done", label: t("clients.doneTab"), href: `/clients/${client.id}?tab=done`, active: showDone },
                ]}
              />
            </div>
            {shown.length ? (
              <div className="snf-stack">
                {shown.map((x) => (
                  <TaskLine key={x.id} task={x} today={today} />
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-line2 px-4 py-6 text-[14px] text-ink3">{t("clients.noTasks")}</p>
            )}
          </section>

        </div>

        <aside className="flex flex-col gap-8">
          <ClientContact client={client} canManage={canManage} title={h2(t("clients.contact"))} />

          <ClientReminders clientId={client.id} reminders={(reminders ?? []) as ClientReminder[]} today={today} />

          <ClientTeam
            clientId={client.id}
            members={members.map((m) => ({ ...m.profile, role: m.role, seesInvoices: m.sees_invoices }))}
            canPickInvoices={invoiceAccess.finance}
            people={lookups.people}
            canManage={canManage}
          />
        </aside>
      </div>
    </div>
  );
}
