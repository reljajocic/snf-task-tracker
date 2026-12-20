import { IntentLink as Link } from "@/components/ui/IntentLink";
import { getTranslations } from "next-intl/server";
import { ClientMark } from "@/components/ClientMark";
import { BackLink } from "@/components/shell/PageTitle";
import { buttonClass } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { CLIENT_STATUS_COLOR, type Client } from "@/lib/clients";
import { safeHref } from "@/lib/safe-url";

export type ClientTab = "overview" | "docs" | "board" | "portal" | "reports";

/**
 * Every page of a client starts the same: who it is and its tabs (overview, the team's docs, its moodboard, the
 * portal the client sees, the monthly report). Only pages of this client are tabs; the few links that leave it
 * (invoices, the Drive folder) sit with Edit, and its videos, shoots and posts are on the overview.
 */
export async function ClientHeader({ client, active, canManage, invoices }: { client: Client; active: ClientTab; canManage: boolean; invoices: boolean }) {
  const t = await getTranslations();
  const base = `/clients/${client.id}`;
  const tabs = [
    { key: "overview", label: t("clients.tabOverview"), href: base, active: active === "overview" },
    { key: "docs", label: t("docs.title"), href: `${base}/docs`, active: active === "docs" },
    { key: "board", label: t("board.title"), href: `${base}/board`, active: active === "board" },
    ...(canManage ? [{ key: "portal", label: t("clients.tabPortal"), href: `${base}/portal`, active: active === "portal" }] : []),
    { key: "reports", label: t("clients.tabReport"), href: `${base}/reports`, active: active === "reports" },
  ];
  const drive = safeHref(client.drive_url);
  const quiet = "-mx-1.5 inline-flex items-center gap-1 whitespace-nowrap px-1.5 text-[14px] font-medium text-ink2 hover:text-ink max-lg:min-h-11";

  return (
    <header className="flex flex-col gap-4 border-b border-line px-5 pb-4 pt-4 lg:gap-5 lg:px-10 lg:pb-5 lg:pt-7">
      <div className="flex items-center justify-between gap-4">
        <span className="flex">
          <BackLink href="/clients" label={t("nav.clients")} />
        </span>
        <div className="flex items-center gap-x-4">
          {invoices && (
            <Link href={`/invoices?client=${client.id}`} className={quiet}>
              {t("nav.invoices")} <span className="text-ink3">↗</span>
            </Link>
          )}
          {drive && (
            <a href={drive} target="_blank" rel="noreferrer" className={quiet}>
              {t("clients.driveShort")} <span className="text-ink3">↗</span>
            </a>
          )}
          {canManage && (
            <Link href={`${base}/edit`} className={`${quiet} border-l border-line pl-4 lg:hidden`}>
              {t("clients.edit")}
            </Link>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3 lg:gap-4">
          <span className="lg:hidden">
            <ClientMark client={client} size={40} />
          </span>
          <span className="max-lg:hidden">
            <ClientMark client={client} size={52} />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5 lg:gap-2">
            <h1 className="display text-[24px] leading-[1.05] [overflow-wrap:anywhere] lg:text-[44px] lg:leading-[1]">{client.name}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium leading-none text-ink2">
              <span className="flex items-center gap-[7px] whitespace-nowrap">
                <span className="size-2 rounded-full" style={{ background: CLIENT_STATUS_COLOR[client.status] }} />
                {t(`clientStatus.${client.status}`)}
              </span>
              {client.services.map((s) => (
                <span key={s} className="whitespace-nowrap text-ink3">{s}</span>
              ))}
            </div>
          </div>
        </div>
        <div className="hidden flex-none items-center gap-3 lg:flex">
          {canManage && (
            <Link href={`${base}/edit`} className={buttonClass({ size: "sm", variant: "secondary" })}>
              {t("clients.edit")}
            </Link>
          )}
          <Link href={`${base}?new=1&client=${client.id}`} scroll={false} className={buttonClass({ size: "sm" })}>
            {t("common.newTask")}
          </Link>
        </div>
      </div>
      <div className="-mx-5 lg:mx-0">
        <div className="no-scrollbar overflow-x-auto px-5 lg:overflow-visible lg:px-0">
          <Segmented items={tabs} nowrap />
        </div>
      </div>
    </header>
  );
}
