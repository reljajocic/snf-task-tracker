import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getClientVideos, getShootDay, getShootDays, previousShootDate } from "@/lib/content";
import { getLookups } from "@/lib/data";
import { formatDate, today as getToday, weekdayIndex } from "@/lib/dates";
import { TIME_ZONE } from "@/lib/config";
import type { Task } from "@/lib/tasks";
import { Segmented } from "@/components/ui/Segmented";
import { ShootBoard } from "./ShootBoard";
import { ShootNav } from "./ShootNav";
import { PageTitle } from "@/components/shell/PageTitle";

// 2d (desktop) / 2e (mobile, on set)
export default async function ShootPage({ params, searchParams }: PageProps<"/content/shoots/[id]">) {
  const [{ id }, { view, nav }, lookups, t] = await Promise.all([params, searchParams, getLookups(), getTranslations()]);
  const desktopView = view === "onset" ? "onset" : "sheet";
  const allClients = nav === "all";
  // Links keep the view (sheet / on set) and the reach of the arrows (this client / all clients).
  const shootHref = (shootId: string, patch: { view?: string | null; nav?: string | null } = {}) => {
    const q = new URLSearchParams(
      Object.entries({ view: desktopView === "onset" ? "onset" : null, nav: allClients ? "all" : null, ...patch }).filter(([, v]) => v) as [string, string][],
    ).toString();
    return `/content/shoots/${shootId}${q ? `?${q}` : ""}`;
  };
  const data = await getShootDay(id);
  if (!data || !data.day.client) notFound();
  const { day, videos } = data;
  const client = data.day.client;
  const canManage = lookups.clients.some((c) => c.id === client.id && c.isTeam);
  const [open, previous] = canManage
    ? await Promise.all([getClientVideos(client.id, { bank: true }), previousShootDate(client.id, day.date)])
    : [[], null];
  const candidates = shootCandidates(open, day.id, previous);

  // Previous / next shoot day, by date and start time: this client's, or every one you can see.
  const days = (await getShootDays())
    .filter((s) => allClients || s.client?.id === client.id)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.starts_at ?? "").localeCompare(b.starts_at ?? "") || a.id.localeCompare(b.id));
  const at = days.findIndex((s) => s.id === day.id);
  const stepTo = (s: (typeof days)[number] | undefined) =>
    s ? { href: shootHref(s.id), label: [formatDate(s.date), allClients ? s.client?.name : s.location].filter(Boolean).join(", ") } : null;
  const nowTime = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Names from the sign-up link and ticks from the crew show up within seconds. */}
      <AutoRefresh seconds={15} />
      {/* One header: who and where come first (the client is the title, the place under it), then the day, smaller;
          ‹ › to the shoot before and after; the view and the day's own actions on the right. */}
      <header className="px-5 pb-5 pt-6 lg:px-10 lg:pt-9">
        <PageTitle
          back={{ href: "/content/shoots", label: t("nav.shoots") }}
          title={
            <Link href={`/clients/${client.id}`} className="hover:underline hover:decoration-2 hover:underline-offset-[6px]">
              {client.name}
            </Link>
          }
          sub={
            <>
              <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-[15px] leading-snug lg:text-[16px]">
                {day.location && <span className="font-semibold text-ink">{day.location},</span>}
                <span className="text-ink2">
                  {t("weekday.long", { day: String(weekdayIndex(day.date)) })}, {formatDate(day.date)}
                  {day.starts_at && `, ${day.starts_at}${day.ends_at ? ` – ${day.ends_at}` : ""}`}
                </span>
              </span>
              <ShootNav
                prev={stepTo(days[at - 1])}
                next={stepTo(days[at + 1])}
                scope={{ href: shootHref(day.id, { nav: allClients ? null : "all" }), all: allClients }}
                labels={{ prev: t("shoots.prevShoot"), next: t("shoots.nextShoot"), all: t("shoots.allClients") }}
              />
            </>
          }
          actions={
            <span className="hidden lg:flex">
              <Segmented
                items={[
                  { key: "sheet", label: t("shootSheet.sheet"), href: shootHref(id, { view: null }), active: desktopView === "sheet" },
                  { key: "onset", label: t("shootSheet.onSet"), href: shootHref(id, { view: "onset" }), active: desktopView === "onset" },
                ]}
              />
            </span>
          }
        />
      </header>
      <ShootBoard
        userId={lookups.me.id}
        day={day}
        videos={videos}
        candidates={candidates}
        canManage={canManage}
        isToday={day.date === getToday()}
        filmable={day.date <= getToday()}
        nowTime={nowTime}
        desktopView={desktopView}
        tags={lookups.clients.find((c) => c.id === client.id)?.contentTypes ?? []}
        driveUrl={day.drive_url ?? null}
        editHref={canManage ? `/content/shoots/${day.id}/edit` : null}
      />
    </div>
  );
}

/**
 * Videos that can go on this shoot: new ideas not on any shoot yet, and the ones that didn't get
 * filmed on the previous shoot. Filmed, published or dropped videos, and leftovers from older
 * shoots (long forgotten), are left out.
 */
function shootCandidates(videos: Task[], shootId: string, previous: string | null) {
  return videos
    .filter(
      (v) =>
        v.shoot_id !== shootId &&
        (v.phase ?? 0) < 5 &&
        !v.dropped_at &&
        v.shot_status !== "shot" &&
        (!v.shoot || v.shoot.date === previous),
    )
    .sort((a, b) => (a.phase ?? 0) - (b.phase ?? 0));
}
