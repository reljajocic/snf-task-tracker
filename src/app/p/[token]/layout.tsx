import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { getPortalBoards } from "@/lib/boards";
import { getPortal } from "@/lib/portal";
import { shareOpenGraph, shareTwitter } from "@/lib/share-image";
import PortalNotFound from "./not-found";
import { PortalLang } from "./PortalLang";
import { PortalNav, type PortalTab } from "./PortalNav";

export async function generateMetadata({ params }: LayoutProps<"/p/[token]">): Promise<Metadata> {
  const { token } = await params;
  const portal = await getPortal(token);
  const title = portal ? `${portal.clientName} – Slate n' Frame` : "Slate n' Frame";
  // A link to the portal shared in a chat shows the client's own name, not the team's tool.
  const description = portal ? (await getTranslations({ locale: portal.locale, namespace: "portal" }))("metaDescription") : undefined;
  return {
    robots: { index: false, follow: false },
    description,
    openGraph: { ...shareOpenGraph, title, description },
    twitter: { ...shareTwitter, title, description },
    // Installed on a phone, the portal opens as its own app, straight on this client's portal.
    manifest: `/p/${token}/manifest.webmanifest`,
    title,
    appleWebApp: { capable: true, title: portal?.clientName ?? "Slate n' Frame", statusBarStyle: "black" },
  };
}

// 7a header: logo × client name, tabs (underlined active), same tabs at the bottom on mobile.
export default async function PortalLayout({ children, modal, params }: LayoutProps<"/p/[token]">) {
  const { token } = await params;
  const portal = await getPortal(token);
  // Unknown or disabled link: a branded dead end (no hint whether the client exists).
  if (!portal) return <PortalNotFound />;
  const [t, messages, boards] = await Promise.all([
    getTranslations({ locale: portal.locale, namespace: "portal.nav" }),
    getMessages({ locale: portal.locale }),
    getPortalBoards(portal.clientId),
  ]);
  const base = `/p/${token}`;
  const tabs = [
    { href: base, label: t("home"), icon: "home", exact: true },
    portal.show.schedule && { href: `${base}/schedule`, label: t("schedule"), icon: "schedule" },
    (portal.show.shoots || portal.show.scripts) && { href: `${base}/shoots`, label: t("shoots"), icon: "shoots" },
    portal.show.report && { href: `${base}/reports`, label: t("reports"), icon: "list" },
    boards.length > 0 && { href: `${base}/boards`, label: t("boards"), icon: "board" },
  ].filter(Boolean) as PortalTab[];

  return (
    <div className="snf-canvas flex min-h-svh flex-col text-ink">
      <header className="sticky top-0 z-20 flex min-h-16 items-center gap-10 border-b border-line bg-side px-5 pt-[env(safe-area-inset-top)] lg:static lg:h-[72px] lg:bg-transparent lg:px-12">
        <div className="flex min-w-0 items-center gap-3.5">
          <img src="/brand/logo-off-white.png" alt="Slate n' Frame" className="h-5 [filter:var(--logo-filter)] lg:h-6" />
          <span className="text-[16px] text-ink3">×</span>
          <span className="truncate text-[15px] font-semibold">{portal.clientName}</span>
        </div>
        <PortalNav tabs={tabs} variant="top" />
        <div className="ml-auto">
          <PortalLang current={portal.locale} />
        </div>
      </header>
      <NextIntlClientProvider locale={portal.locale} messages={messages}>
        <main className="flex flex-1 flex-col pb-[var(--nav-room)] lg:pb-0">{children}</main>
        {/* A video clicked in the portal opens here, over the page (@modal/(.)video). */}
        {modal}
      </NextIntlClientProvider>
      <PortalNav tabs={tabs} variant="bottom" />
    </div>
  );
}
