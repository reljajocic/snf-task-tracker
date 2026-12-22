import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { ShootDocument } from "@/components/shoots/ShootDocument";
import { requireProfile } from "@/lib/auth";
import { getShootDay } from "@/lib/content";
import { formatDate, weekdayIndex } from "@/lib/dates";
import { parseLocale } from "@/lib/locale";
import { byShootTime } from "@/lib/script-text";
import { arrivals, shootFileName } from "@/lib/shoot-pdf";
import { createClient } from "@/lib/supabase/server";
import { ShootPdf } from "./ShootPdf";

// The shoot day as a PDF to send to the people who come to it: anyone who can open the shoot can make it.
// It's in the client's language (as their portal and the sign-up link), whatever the app is in.

const load = cache(async (id: string) => {
  await requireProfile();
  const data = await getShootDay(id);
  if (!data?.day.client) notFound();
  const supabase = await createClient();
  const { data: portal } = await supabase.from("client_portals").select("locale").eq("client_id", data.day.client.id).maybeSingle<{ locale: string }>();
  const locale = parseLocale(portal?.locale ?? "sr");
  const t = await getTranslations({ locale });
  const { day } = data;
  return { day, client: data.day.client.name, videos: data.videos.filter((v) => !v.dropped_at).sort(byShootTime), locale, t, fileName: shootFileName(data.day.client.name, t("shootPdf.file"), formatDate(day.date)) };
});

export async function generateMetadata({ params }: PageProps<"/print/shoots/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).fileName };
}

export default async function PrintShootPage({ params, searchParams }: PageProps<"/print/shoots/[id]">) {
  const [{ id }, { scripts }] = await Promise.all([params, searchParams]);
  const { day, client, videos, locale, t, fileName } = await load(id);
  const withScripts = scripts === "1";
  const hasScripts = videos.some((v) => v.script.some((s) => s.text.trim()));
  const hours = day.starts_at && `${day.starts_at}${day.ends_at ? ` – ${day.ends_at}` : ""}`;

  return (
    <ShootPdf
      backHref={`/content/shoots/${day.id}`}
      fileName={fileName}
      footer={formatDate(day.date)}
      scripts={hasScripts ? { on: withScripts, href: `/print/shoots/${day.id}${withScripts ? "" : "?scripts=1"}` } : null}
    >
      <div lang={locale}>
        <ShootDocument
          client={client}
          location={day.location}
          people={arrivals(videos)}
          videos={videos.map((v) => ({ id: v.id, title: v.title, time: v.shoot_time, who: v.on_camera, location: v.location, script: v.script }))}
          withScripts={withScripts}
          text={{
            when: [t("weekday.long", { day: String(weekdayIndex(day.date)) }), formatDate(day.date), hours].filter(Boolean).join(", "),
            arrivals: t("shootPdf.arrivals"),
            plan: t("shootPdf.plan"),
            scripts: t("shootPdf.scripts"),
            noTime: t("shoots.noTime"),
            nobody: t("shoots.noPerson"),
            empty: t("signup.empty"),
            count: (n) => t("shoots.videos", { count: n }),
          }}
        />
      </div>
    </ShootPdf>
  );
}
