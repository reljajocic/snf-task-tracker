import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { dropboxVideoUrl, embedUrl } from "@/lib/embed";
import { formatDate, today, weekdayIndex } from "@/lib/dates";
import { canUndo, requirePortal, getPortalVideos, portalStatus, PORTAL_STATUS_COLOR } from "@/lib/portal";
import { Poster } from "../../bits";
import { RequestChange, VideoDecision } from "./VideoDecision";
import { safeHref } from "@/lib/safe-url";
import { PostTags } from "@/components/tasks/tags";
import { PostDate } from "../../schedule/PostDate";
import { StudioAvatar } from "@/components/ui/Avatar";
import { ScriptLabel } from "@/components/tasks/ScriptLabel";
import { Glyph } from "@/components/ui/Glyph";

// Shared by the video's page and the window it opens in over the schedule.
// 7c (desktop) / 7f (mobile): watch a cut and approve it or ask for changes. Any video in the schedule opens here too,
// to read its script before there is a cut.
export async function VideoView({ token, taskId, versionParam, inModal = false }: { token: string; taskId: string; versionParam?: string | string[]; inModal?: boolean }) {
  const portal = await requirePortal(token);
  const t = await getTranslations({ locale: portal.locale });
  if (!portal.show.review && !portal.show.schedule) notFound();
  const video = (await getPortalVideos(portal.clientId, { id: taskId }))[0];
  if (!video) notFound();
  // Sent for approval without a version (Revision in the app): the client still decides, watching via Drive.
  const decides = portal.show.review && (video.versions.length > 0 || video.phase === 3 || !!video.looseDecision);

  const shown = video.versions.find((x) => String(x.version) === versionParam) ?? video.versions[0] ?? null;
  const isLatest = !shown || shown.id === video.versions[0].id;
  const url = shown?.url ?? video.drive_url;
  const player = url ? embedUrl(url) : null;
  // A Dropbox video file plays in the browser's own player (Drive, YouTube and Vimeo come as their players).
  const file = url && !player ? dropboxVideoUrl(url) : null;
  const decision = shown ? shown.decision : video.phase === 3 ? null : video.looseDecision;
  const status = portalStatus(video);
  // The client plans dates: a filmed video without one, or any post not out yet.
  const plannable = portal.plans && video.phase < 5 && (!!video.publish_date || video.shot_status === "shot" || video.phase >= 2);
  const day = (d: string) => `${t("weekday.short", { day: String(weekdayIndex(d)) })}, ${formatDate(d)}`;
  // Where it's filmed: the video's own location, else its shoot day's.
  const where = video.location || video.shoot?.location || null;
  const facts = [
    video.publish_date && { label: t("portal.factPost"), value: day(video.publish_date) },
    where && { label: t("portal.factLocation"), value: where },
    video.on_camera && { label: t("portal.factOnCamera"), value: video.on_camera },
    video.shoot && { label: t("portal.factShoot"), value: day(video.shoot.date) },
  ].filter((f): f is { label: string; value: string } => !!f);

  return (
    <div className={`flex flex-1 flex-col lg:grid ${inModal ? "lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]" : "lg:grid-cols-[560px_minmax(0,1fr)]"}`}>
      <div className="flex flex-col items-center justify-center gap-3.5 border-line bg-side px-5 py-6 lg:border-r lg:py-10">
        {!inModal && (
          <Link href={`/p/${token}`} className="inline-flex items-center gap-1 self-start text-[15px] font-medium text-ink2 lg:hidden">
            <Glyph name="left" size={15} />
            {t("portal.back")}
          </Link>
        )}
        <div className="relative aspect-[9/16] w-full max-w-[400px] overflow-hidden rounded-lg bg-ink-black">
          {player ? (
            <iframe src={player} title={video.title} allow="autoplay; fullscreen" allowFullScreen className="absolute inset-0 size-full border-0" />
          ) : file ? (
            <video src={file} title={video.title} controls playsInline preload="metadata" className="absolute inset-0 size-full bg-ink-black object-contain" />
          ) : !url ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <Poster large disc={false} className="size-[76px] rounded-full" />
              <span className="text-[14px] font-medium text-offwhite">{t("portal.noVideo")}</span>
            </div>
          ) : (
            <a href={safeHref(url)} target="_blank" rel="noreferrer" className="absolute inset-0 flex flex-col items-center justify-center gap-3">
              <Poster large disc={false} className="size-[76px] rounded-full" />
              <span className="text-[14px] font-medium text-offwhite">{t("portal.openVideo")}</span>
            </a>
          )}
        </div>
        {shown && (
          <div className="flex w-full max-w-[400px] flex-wrap justify-between gap-2 text-[13px] font-medium text-ink3">
            <span>{t("portal.version", { n: shown.version, date: formatDate(shown.created_at.slice(0, 10)) })}</span>
            <span className="flex gap-3">
              {video.versions
                .filter((x) => x.id !== shown.id)
                .map((x) => (
                  <Link key={x.id} href={`?v=${x.version}`} className="text-ink2 hover:text-ink">
                    {t("portal.versionN", { n: x.version })}
                  </Link>
                ))}
            </span>
          </div>
        )}
      </div>

      <div className="flex max-w-[720px] flex-col gap-7 px-5 pb-12 pt-6 lg:px-14 lg:py-10">
        {!inModal && (
          <Link href={`/p/${token}`} className="hidden items-center gap-1 self-start text-[15px] font-medium text-ink2 hover:text-ink lg:inline-flex">
            <Glyph name="left" size={15} />
            {t("portal.back")}
          </Link>
        )}
        <div className="flex flex-col gap-3.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 rounded-full border border-line2 px-3 py-[7px] text-[13px] font-medium">
              <span className="size-2 rounded-full" style={{ background: PORTAL_STATUS_COLOR[status] }} />
              {t(`portal.status.${status}`)}
            </span>
            <PostTags format={video.format} type={video.content_type} formatLabel={t(`format.${video.format}`)} />
          </span>
          <h1 className="display text-[30px] leading-[0.98] lg:text-[40px]">{video.title}</h1>
          {facts.length > 0 && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-[15px] leading-snug">
              {facts.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-ink3">{f.label}</dt>
                  <dd className="font-medium text-ink">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {plannable && <PostDate token={token} taskId={video.id} date={video.publish_date} min={today()} />}
        </div>

        {portal.show.scripts && video.script.length > 0 && (
          <div className="flex flex-col gap-3">
            <span className="eyebrow">{t("portal.script")}</span>
            {video.script.map((s, i) => (
              <span key={i} className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink2">
                <ScriptLabel label={s.label} className="mr-1" />{s.text}
              </span>
            ))}
          </div>
        )}

        {shown?.note && (
          <div className="flex gap-3">
            <StudioAvatar />
            <div className="flex flex-col gap-1.5">
              <span className="text-[14px] font-semibold">
                Slate n&apos; Frame <span className="ml-2 font-normal text-ink3">{formatDate(shown.created_at.slice(0, 10))}</span>
              </span>
              <span className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink2">{shown.note}</span>
            </div>
          </div>
        )}

        {isLatest && decides && <VideoDecision token={token} taskId={video.id} versionId={shown?.id ?? null} decision={decision} undoable={canUndo(decision)} />}
        {/* Not waiting on them (approved, scheduled, published): they can still ask for a change. */}
        {isLatest && !(decides && !decision) && <RequestChange token={token} taskId={video.id} />}
      </div>
    </div>
  );
}
