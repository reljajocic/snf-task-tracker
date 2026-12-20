import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { addDays, formatDate, formatShortDate, today as getToday, weekdayIndex } from "@/lib/dates";
import { getPortal, getPortalScriptProgress, getPortalShoots, getPortalVideos, PORTAL_STATUS_COLOR, portalStatus, type PortalStatus, type PortalVideo } from "@/lib/portal";
import { Poster, PortalStatusLabel } from "./bits";
import { thumbUrl } from "@/lib/embed";
import { buttonClass } from "@/components/ui/Button";
import { PostTags } from "@/components/tasks/tags";

const still = (v: PortalVideo, width?: number) => (v.versions[0] ? thumbUrl(v.versions[0].url, width) : null);

// Portal home: a dashboard. Four numbers on top, then what waits for the client, the next 7 days as a strip of
// posters, and later posts; on the side the next shoot, where every post in the works stands, and what went out lately.
export default async function PortalHome({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  const portal = (await getPortal(token))!;
  const today = getToday();
  const monthStart = `${today.slice(0, 8)}01`;
  const [videos, recent, progress, shoots, t] = await Promise.all([
    getPortalVideos(portal.clientId, { open: today }),
    portal.show.schedule ? getPortalVideos(portal.clientId, { from: addDays(today, -31) }) : Promise.resolve([]),
    getPortalScriptProgress(portal.clientId),
    getPortalShoots(portal.clientId),
    getTranslations({ locale: portal.locale }),
  ]);
  const base = `/p/${token}`;
  const day = (d: string) => t("weekday.short", { day: String(weekdayIndex(d)) });

  const awaitingVideos = portal.show.review ? videos.filter((v) => portalStatus(v) === "awaiting") : [];
  const scriptPacks = portal.show.scripts
    ? shoots
        .filter((s) => s.date >= today)
        .map((s) => ({ shoot: s, ...(progress.get(s.id) ?? { total: 0, approved: 0, changes: 0 }) }))
        .filter((p) => p.total > 0 && p.approved + p.changes < p.total)
    : [];
  const queue = awaitingVideos.length + scriptPacks.length;

  // The next 7 days, one column each; what's further out goes to "Later" (the full schedule has every post).
  const weekEnd = addDays(today, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const dated = videos.filter((v) => v.publish_date && v.publish_date >= today && v.phase < 5);
  const byDay = new Map(days.map((d) => [d, dated.filter((v) => v.publish_date === d)]));
  const later = dated.filter((v) => v.publish_date! > weekEnd).slice(0, 5);
  const nextShoot = shoots.find((s) => s.date >= today) ?? null;
  const nextShootScripts = nextShoot ? progress.get(nextShoot.id) : undefined;

  const posted = recent
    .filter((v) => v.phase >= 5 && v.publish_date && v.publish_date <= today)
    .sort((a, b) => b.publish_date!.localeCompare(a.publish_date!));
  const postedThisMonth = posted.filter((v) => v.publish_date! >= monthStart).length;

  // Where every post in the works stands, in the order it moves.
  // Without the review step on the portal, a cut with the client counts as in editing (there's nothing to open).
  const STAGES: PortalStatus[] = portal.show.review ? ["preparing", "editing", "awaiting", "ready"] : ["preparing", "editing", "ready"];
  const inWorks = videos.filter((v) => v.phase < 5);
  const stageOf = (v: PortalVideo): PortalStatus => (portalStatus(v) === "awaiting" && !portal.show.review ? "editing" : portalStatus(v));
  const stageCount = new Map(STAGES.map((s) => [s, inWorks.filter((v) => stageOf(v) === s).length]));

  const h2 = (s: string) => <h2 className="section-title whitespace-nowrap text-[18px] leading-[1.1] lg:text-[20px]">{s}</h2>;
  const card = "rounded-lg border border-line bg-surf";

  const stats = [
    (portal.show.review || portal.show.scripts) && { key: "awaiting", n: String(queue), label: t("portal.dash.awaiting"), hot: queue > 0, href: "#awaiting" },
    portal.show.schedule && { key: "week", n: String(days.reduce((n, d) => n + byDay.get(d)!.length, 0)), label: t("portal.dash.next7"), href: `${base}/schedule` },
    portal.show.schedule && { key: "posted", n: String(postedThisMonth), label: t("portal.dash.postedMonth"), href: `${base}/schedule` },
    portal.show.shoots && {
      key: "shoot",
      n: nextShoot ? formatShortDate(nextShoot.date) : "–",
      label: nextShoot ? `${t("portal.dash.nextShoot")}, ${(w => (portal.locale === "sr" ? w.toLowerCase() : w))(t("weekday.long", { day: String(weekdayIndex(nextShoot.date)) }))}` : t("portal.dash.noShootShort"),
      href: nextShoot ? `${base}/shoots/${nextShoot.id}` : `${base}/shoots`,
    },
  ].filter(Boolean) as { key: string; n: string; label: string; hot?: boolean; href: string }[];

  return (
    <div className="flex flex-col gap-8 px-5 pb-12 pt-8 lg:gap-10 lg:px-12 lg:pt-10">
      <div className="flex flex-col gap-3">
        <span className="text-[13px] font-medium text-ink3 lg:text-[14px]">
          {t("weekday.long", { day: String(weekdayIndex(today)) })}, {formatDate(today)}
        </span>
        <h1 className="display text-[32px] lg:text-[48px]">{t("portal.yourContent")}</h1>
      </div>

      {stats.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
          {stats.map((s) => (
            <Link
              key={s.key}
              href={s.href}
              className={`${card} flex min-w-0 flex-col gap-2 p-4 hover:bg-hover last:odd:col-span-2 lg:p-5 lg:last:odd:col-span-1 ${s.hot ? "!border-accent" : ""}`}
            >
              <span className={`display text-[32px] leading-none lg:text-[44px] ${s.hot ? "text-rust-ink" : ""}`}>{s.n}</span>
              <span className="text-[13px] font-medium leading-snug text-ink2 lg:text-[14px]">{s.label}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-10">
          {(portal.show.review || portal.show.scripts) && (
            <section id="awaiting" className="flex scroll-mt-6 flex-col gap-3.5">
              <div className="flex items-baseline gap-3">
                {h2(t("portal.awaiting"))}
                {queue > 0 && <span className="text-[14px] font-semibold text-accent">{queue}</span>}
              </div>
              {queue ? (
                <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
                  {awaitingVideos.map((v) => (
                    <Link
                      key={v.id}
                      href={`${base}/video/${v.id}`}
                      className="group grid grid-cols-[96px_minmax(0,1fr)] gap-x-4 gap-y-3.5 rounded-lg border border-accent bg-surf p-3.5 sm:grid-cols-[132px_minmax(0,1fr)] sm:grid-rows-[1fr_auto] sm:gap-x-5 sm:p-4"
                    >
                      <Poster src={still(v)} seed={v.id} large className="aspect-[9/16] w-full rounded-md sm:row-span-2" />
                      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
                        <span className="text-[13px] font-semibold leading-none text-rust-ink">
                          {v.versions[0] ? t("portal.videoVersion", { n: v.versions[0].version }) : t("portal.videoOnly")}
                        </span>
                        <span className="text-[18px] font-semibold leading-snug sm:text-[20px]">{v.title}</span>
                        {v.publish_date && (
                          <span className="text-[14px] text-ink2">{t("portal.postOn", { date: `${day(v.publish_date)}, ${formatDate(v.publish_date)}` })}</span>
                        )}
                        <PostTags format={v.format} type={v.content_type} formatLabel={t(`format.${v.format}`)} />
                      </div>
                      <span className={buttonClass({ size: "sm", className: "col-span-2 max-w-full group-hover:brightness-105 sm:col-span-1 sm:col-start-2 sm:justify-self-start" })}>
                        {t("portal.reviewCta")}
                      </span>
                    </Link>
                  ))}
                  {scriptPacks.map((p) => (
                    <Link key={p.shoot.id} href={`${base}/shoots/${p.shoot.id}`} className={`${card} flex flex-col gap-2 p-[18px]`}>
                      <span className="text-[13px] font-semibold leading-none text-ink3">{t("portal.scriptsFor")}</span>
                      <span className="text-[18px] font-medium leading-snug">
                        {t("portal.shootOn", { date: formatDate(p.shoot.date), location: p.shoot.location ? `, ${p.shoot.location}` : "" })}
                      </span>
                      <span className="text-[14px] text-ink2">{t("portal.scriptsProgress", { approved: p.approved, total: p.total, changes: p.changes })}</span>
                      <div className="h-[5px] overflow-hidden rounded-xs bg-chip">
                        <div className="h-full bg-[var(--status-done)]" style={{ width: `${(p.approved / p.total) * 100}%` }} />
                      </div>
                      <span className="mt-auto pt-2 text-[14px] font-semibold text-rust-ink">{t("portal.reviewScripts")}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-line2 px-4 py-6 text-[14px] text-ink3">{t("portal.nothingAwaiting")}</p>
              )}
            </section>
          )}

          {portal.show.schedule && (
            <section className="flex flex-col gap-3.5">
              <div className="flex items-baseline justify-between gap-4">
                {h2(t("portal.dash.week"))}
                <Link href={`${base}/schedule`} className="text-[14px] font-medium text-ink2 underline decoration-line2 underline-offset-4 hover:text-ink hover:decoration-current">
                  {t("portal.fullSchedule")}
                </Link>
              </div>
              {/* Below xl the days scroll sideways inside the strip (the page itself never does); padding keeps the cards' lift. */}
              <div className="-mx-5 -mb-4 flex snap-x gap-2 overflow-x-auto px-5 pb-5 pt-1 lg:-ml-12 lg:mr-0 lg:pl-12 lg:pr-1 xl:m-0 xl:grid xl:grid-cols-7 xl:overflow-visible xl:p-0">
                {days.map((d) => {
                  const posts = byDay.get(d)!;
                  const isToday = d === today;
                  return (
                    <div key={d} className={`${card} flex w-[132px] flex-none snap-start flex-col gap-2.5 p-2.5 xl:w-auto xl:min-w-0`}>
                      <div className="flex items-baseline justify-between gap-1 px-0.5">
                        <span className={`text-[13px] font-semibold ${isToday ? "text-rust-ink" : ""}`}>{isToday ? t("portal.dash.today") : day(d)}</span>
                        <span className="text-[12px] text-ink3">{formatShortDate(d)}</span>
                      </div>
                      {posts.length ? (
                        posts.map((v) => (
                          <Link key={v.id} href={`${base}/video/${v.id}`} className="group flex flex-col gap-1.5 rounded-sm">
                            <Poster src={still(v, 360)} seed={v.id} className="aspect-[4/5] w-full" />
                            <span className="line-clamp-2 px-0.5 text-[13px] font-medium leading-snug group-hover:underline">{v.title}</span>
                            <span className="flex items-center gap-1.5 px-0.5 text-[12px] text-ink3">
                              <span className="size-1.5 flex-none rounded-full" style={{ background: PORTAL_STATUS_COLOR[portalStatus(v)] }} />
                              <span className="truncate">{t(`portal.status.${portalStatus(v)}`)}</span>
                            </span>
                          </Link>
                        ))
                      ) : (
                        <div className="grid aspect-[4/5] w-full place-items-center rounded-sm border border-dashed border-line text-[12px] text-ink3">
                          {t("portal.dash.free")}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {portal.show.schedule && later.length > 0 && (
            <section className="flex flex-col gap-3.5">
              {h2(t("portal.dash.later"))}
              <div className="snf-stack">
                {later.map((v) => (
                  <Link key={v.id} href={`${base}/video/${v.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 bg-surf px-[18px] py-3 hover:bg-hover md:grid-cols-[120px_minmax(0,1fr)_170px_190px]">
                    <span className="hidden gap-2 whitespace-nowrap text-[14px] font-medium md:flex">
                      <span className="w-[30px] text-ink3">{day(v.publish_date!)}</span>
                      {formatShortDate(v.publish_date!)}
                    </span>
                    <div className="flex min-w-0 items-center gap-3.5">
                      <Poster src={still(v, 240)} seed={v.id} className="aspect-[9/16] w-9" />
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="text-[15px] font-medium leading-snug">{v.title}</span>
                        <span className="text-[13px] text-ink3">
                          <span className="mr-3 md:hidden">{day(v.publish_date!)} {formatShortDate(v.publish_date!)}</span>
                          {[v.on_camera, v.location].filter(Boolean).join(", ")}
                        </span>
                      </div>
                    </div>
                    <span className="hidden md:block"><PostTags format={v.format} type={v.content_type} formatLabel={t(`format.${v.format}`)} /></span>
                    <PortalStatusLabel status={portalStatus(v)} />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-8">
          {portal.show.shoots && (
            <section className="flex flex-col gap-3.5">
              {h2(t("portal.nextShoot"))}
              {nextShoot ? (
                <Link href={`${base}/shoots/${nextShoot.id}`} className={`${card} flex flex-col gap-1.5 p-[18px] hover:bg-hover`}>
                  <span className="text-[18px] font-semibold">
                    {t("weekday.long", { day: String(weekdayIndex(nextShoot.date)) })}, {formatDate(nextShoot.date)}
                  </span>
                  <span className="text-[14px] text-ink2">
                    {[nextShoot.location, nextShoot.starts_at && `${nextShoot.starts_at}${nextShoot.ends_at ? `–${nextShoot.ends_at}` : ""}`].filter(Boolean).join(", ")}
                  </span>
                  {portal.show.scripts && nextShootScripts && nextShootScripts.total > 0 && (
                    <span className="pt-1.5 text-[13px] text-ink3">
                      {t("portal.dash.scripts", { approved: nextShootScripts.approved, total: nextShootScripts.total })}
                    </span>
                  )}
                </Link>
              ) : (
                <p className="rounded-lg border border-dashed border-line2 px-4 py-5 text-[14px] text-ink3">{t("portal.noShoot")}</p>
              )}
            </section>
          )}

          {portal.show.schedule && inWorks.length > 0 && (
            <section className="flex flex-col gap-3.5">
              <div className="flex items-baseline justify-between gap-3">
                {h2(t("portal.dash.pipeline"))}
                <span className="text-[13px] text-ink3">{t("portal.dash.inWorks", { n: inWorks.length })}</span>
              </div>
              <div className={`${card} flex flex-col gap-4 p-[18px]`}>
                <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                  {STAGES.map((s) =>
                    stageCount.get(s) ? <span key={s} style={{ flexGrow: stageCount.get(s), background: PORTAL_STATUS_COLOR[s] }} /> : null,
                  )}
                </div>
                <ul className="flex flex-col gap-2.5">
                  {STAGES.map((s) => (
                    <li key={s} className="flex items-center justify-between gap-3 text-[14px]">
                      <span className="flex items-center gap-2.5 text-ink2">
                        <span className="size-2 flex-none rounded-full" style={{ background: PORTAL_STATUS_COLOR[s] }} />
                        {t(`portal.status.${s}`)}
                      </span>
                      <span className={`font-semibold tabular-nums ${stageCount.get(s) ? "" : "text-ink3"}`}>{stageCount.get(s)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {portal.show.schedule && (
            <section className="flex flex-col gap-3.5">
              {h2(t("portal.dash.recent"))}
              {posted.length ? (
                <div className="grid grid-cols-4 gap-2 lg:grid-cols-3">
                  {posted.slice(0, 6).map((v) => (
                    <Link key={v.id} href={`${base}/video/${v.id}`} className="group flex min-w-0 flex-col gap-1.5" title={v.title} aria-label={`${v.title}, ${formatShortDate(v.publish_date!)}`}>
                      <Poster src={still(v, 360)} seed={v.id} className="aspect-[9/16] w-full" />
                      <span className="truncate text-[12px] text-ink3 group-hover:text-ink">{formatShortDate(v.publish_date!)}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-[14px] text-ink3">{t("portal.dash.noRecent")}</p>
              )}
            </section>
          )}

          {portal.show.report && (
            <Link href={`${base}/reports`} className={`${card} flex flex-col gap-1 p-[18px] hover:bg-hover`}>
              <span className="text-[16px] font-semibold">{t("portal.reportsTitle")}</span>
              <span className="text-[14px] text-ink2">{t("portal.dash.reportHint")}</span>
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
