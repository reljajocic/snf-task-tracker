import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { buttonClass } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { countShelf, getClientVideos, getShootDays } from "@/lib/content";
import { getLookups } from "@/lib/data";
import { rememberedClient } from "@/lib/remembered-client";
import { today as getToday } from "@/lib/dates";
import type { Task } from "@/lib/tasks";
import { ClientPicker } from "../schedule/ClientPicker";
import { VideoBank } from "./VideoBank";
import { ShownClient } from "../ContentTabs";

// Most-used first: filmed and waiting for a date, then what's on a shoot, then ideas; then what's dated (scheduled,
// in review with the client); last, what's done with (posted, dropped), to look back at.
const TABS = ["ready", "shoot", "ideas", "scheduled", "review", "posted", "dropped"] as const;
type Tab = (typeof TABS)[number];

const shot = (v: Task) => v.shot_status === "shot" || (v.phase ?? 0) >= 2;

/** Which shelf of the bank a video sits on. */
function shelf(v: Task): Tab | null {
  if (v.dropped_at) return "dropped";
  if ((v.phase ?? 0) >= 5) return "posted";
  // With the client for review: shown here too (they're also work, on the schedule), so they're easy to find.
  if (v.phase === 3) return "review";
  // Has a posting date: work now, on the schedule, and here too so the whole client is in one place.
  if (v.publish_date) return "scheduled";
  if (shot(v)) return "ready";
  return v.shoot_id ? "shoot" : "ideas";
}

// Video bank: every video of a client, from idea to posted: still to plan, dated, in review, done with.
// URL: ?client=<id>&tab=ideas|shoot|ready|scheduled|review|posted|dropped
export default async function VideoBankPage({ searchParams }: PageProps<"/content/videos">) {
  const [params, lookups, t, remembered] = await Promise.all([searchParams, getLookups(), getTranslations(), rememberedClient()]);
  const today = getToday();
  const clients = lookups.clients;
  const client =
    clients.find((c) => c.id === params.client) ??
    clients.find((c) => c.id === remembered) ??
    clients.find((c) => c.status === "active") ??
    clients[0];
  const tab: Tab = TABS.includes(params.tab as Tab) ? (params.tab as Tab) : "ready";

  if (!client) {
    return (
      <>
        <PageHeader title={t("bank.title")} newTask={false} phone="none" />
        <p className="px-5 text-[15px] text-ink3 lg:px-10">{t("schedule.noClient")}</p>
      </>
    );
  }

  // The dropped and posted shelves can be long (NoLimit: ~350 dropped), so they're loaded only when open; otherwise just counted.
  const [videos, dated, done, droppedCount, postedCount, shoots] = await Promise.all([
    getClientVideos(client.id, { bank: true }),
    getClientVideos(client.id, { dated: true }),
    tab === "dropped" ? getClientVideos(client.id, { dropped: true }) : tab === "posted" ? getClientVideos(client.id, { posted: true }) : Promise.resolve([]),
    countShelf(client.id, "dropped"),
    countShelf(client.id, "posted"),
    getShootDays({ clientId: client.id, from: today }),
  ]);
  const groups = Object.fromEntries(TABS.map((k) => [k, [] as Task[]])) as Record<Tab, Task[]>;
  for (const v of [...videos, ...dated, ...done]) {
    const s = shelf(v);
    if (s) groups[s].push(v);
  }
  const counts = { ...Object.fromEntries(TABS.map((k) => [k, groups[k].length])), dropped: droppedCount, posted: postedCount } as Record<Tab, number>;
  groups.ideas.sort((a, b) => b.created_at.localeCompare(a.created_at));
  groups.shoot.sort((a, b) => (b.shoot?.date ?? "").localeCompare(a.shoot?.date ?? ""));
  groups.ready.sort((a, b) => (b.shoot?.date ?? "").localeCompare(a.shoot?.date ?? ""));
  // The soonest post first: that's the review to chase.
  groups.review.sort((a, b) => (a.publish_date ?? "9999").localeCompare(b.publish_date ?? "9999"));
  groups.scheduled.sort((a, b) => (a.publish_date ?? "").localeCompare(b.publish_date ?? ""));
  groups.posted.sort((a, b) => (b.published_at ?? b.publish_date ?? "").localeCompare(a.published_at ?? a.publish_date ?? ""));
  groups.dropped.sort((a, b) => (b.dropped_at ?? "").localeCompare(a.dropped_at ?? ""));

  const upcoming = shoots
    .filter((s) => s.client?.id === client.id && s.date >= today)
    .map((s) => ({ id: s.id, date: s.date, location: s.location }));

  const tabs = TABS.map((k) => ({
    key: k,
    label: t(`bank.tab.${k}`),
    count: counts[k],
    href: `/content/videos?client=${client.id}${k === "ready" ? "" : `&tab=${k}`}`,
    active: k === tab,
  }));

  return (
    <>
      <ShownClient id={client.id} />
      <PageHeader
        title={t("bank.title")}
        newTask={false}
        phone="none"
        actions={
          <Link href={`?new=1&kind=video&client=${client.id}${tab === "ready" ? "&stage=shot" : `&tab=${tab}`}`} scroll={false} className={buttonClass({ size: "sm" })}>
            {t("bank.new")}
          </Link>
        }
      />
      <div className="flex flex-col gap-3 border-b border-line px-5 pb-[18px] max-lg:pt-3 lg:px-10">
        <p className="hidden max-w-[640px] text-[14px] text-ink3 sm:block">{t("bank.intro")}</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <Suspense>
            <ClientPicker clients={clients.map((c) => ({ id: c.id, name: c.name }))} value={client.id} />
          </Suspense>
          <Segmented items={tabs} scroll />
        </div>
      </div>
      <VideoBank key={`${client.id}-${tab}`} tab={tab} videos={groups[tab]} shoots={upcoming} today={today} />
    </>
  );
}
