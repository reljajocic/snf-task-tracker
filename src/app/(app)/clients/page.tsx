import { LateTag } from "@/components/tasks/item-bits";
import { IntentLink as Link } from "@/components/ui/IntentLink";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { requireProfile } from "@/lib/auth";
import { ClientMark } from "@/components/ClientMark";
import { CLIENT_STATUSES, CLIENT_STATUS_COLOR, getClients, type ClientStatus } from "@/lib/clients";
import { getTasks } from "@/lib/data";
import { formatDate, today as getToday } from "@/lib/dates";
import { byDue, taskOverdue } from "@/lib/tasks";

// 6a / 6c
export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const [{ status }, , clients, tasks, t] = await Promise.all([
    searchParams,
    requireProfile(),
    getClients(),
    getTasks(),
    getTranslations(),
  ]);
  const today = getToday();
  const tab = CLIENT_STATUSES.includes(status as ClientStatus) ? (status as ClientStatus) : null;
  const shown = clients.filter((c) => !tab || c.status === tab);

  const tabs = [
    { key: "all", label: t("clients.all"), count: clients.length, href: "/clients", active: !tab },
    ...CLIENT_STATUSES.map((s) => ({
      key: s,
      label: t(`clients.tabs.${s}`),
      count: clients.filter((c) => c.status === s).length,
      href: `/clients?status=${s}`,
      active: tab === s,
    })),
  ];

  const rows = shown.map((c) => {
    const open = tasks.filter((x) => x.client?.id === c.id).sort(byDue);
    const late = open.filter((x) => x.status !== "waiting_client" && taskOverdue(x, today)).length;
    const next = open.find((x) => x.due_date);
    return { client: c, open: open.length, late, next };
  });

  const newButton = (
    <Link href="/clients/new" className={buttonClass({ size: "sm" })}>
      {t("clients.new")}
    </Link>
  );

  return (
    <>
      <PageHeader title={t("clients.title")} newTask={false} actions={newButton} phone="actions" />
      <div className="border-b border-line px-5 pb-[18px] lg:px-10">
        <Segmented scroll items={tabs.map((tb) => ({ ...tb, dot: tb.key === "all" ? undefined : CLIENT_STATUS_COLOR[tb.key as ClientStatus] }))} />
      </div>

      {/* One card per client, the same on phones and desktop: who, how much is open, what's due next. Status shows
          only when it isn't Active (the tabs filter by it); services and "since" live on the client's page. */}
      <div className="grid grid-cols-1 gap-3 px-5 pb-[calc(120px+env(safe-area-inset-bottom))] pt-5 sm:grid-cols-[repeat(auto-fill,minmax(320px,1fr))] lg:px-10 lg:pb-12">
        {rows.map(({ client: c, open, late, next }) => {
          const nextLate = next ? taskOverdue(next, today) : false;
          return (
            <Link
              key={c.id}
              href={`/clients/${c.id}`}
              className="flex flex-col gap-4 rounded-lg border border-line bg-surf p-5 transition-colors duration-[var(--dur-fast)] hover:border-line2"
            >
              <div className="flex items-start gap-3.5">
                <ClientMark client={c} size={44} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
                  <span className="truncate text-[16px] font-semibold leading-tight text-ink">{c.name}</span>
                  <span className="flex min-w-0 items-center gap-2 text-[13px] leading-tight text-ink3">
                    {c.status !== "active" && (
                      <span className="flex flex-none items-center gap-1.5 font-medium text-ink2">
                        <span className="size-2 rounded-full" style={{ background: CLIENT_STATUS_COLOR[c.status] }} />
                        {t(`clientStatus.${c.status}`)}
                      </span>
                    )}
                    {c.city && <span className="truncate">{c.city}</span>}
                  </span>
                </div>
                <div className="flex flex-none flex-col items-end gap-1.5">
                  <span className="display text-[32px] leading-[0.85]">{open}</span>
                  <span className="whitespace-nowrap text-[12px] font-medium leading-none text-ink3">{t("clients.open")}</span>
                  {late > 0 && <span className="whitespace-nowrap text-[12px] font-semibold leading-none text-red-ink">{t("clients.late", { count: late })}</span>}
                </div>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5 pl-[58px]">
                <span className="text-[12px] leading-none text-ink3">{t("clients.nextDeadline")}</span>
                {next ? (
                  <>
                    <span className="truncate text-[14px] font-medium leading-snug text-ink">{next.title}</span>
                    {next.due_date && (
                      <span className={`flex items-center gap-2 text-[13px] font-medium leading-none ${nextLate ? "text-red-ink" : "text-ink2"}`}>
                        {formatDate(next.due_date)}
                        {nextLate && <LateTag />}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[14px] leading-snug text-ink3">{t("clients.nothingDue")}</span>
                )}
              </div>
            </Link>
          );
        })}
        {!rows.length && <p className="col-span-full py-12 text-center text-[15px] text-ink3">{clients.length ? t("clients.empty") : t("clients.none")}</p>}
      </div>
    </>
  );
}
