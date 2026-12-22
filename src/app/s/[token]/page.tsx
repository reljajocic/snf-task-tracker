import { AutoRefresh } from "@/components/AutoRefresh";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { formatDate, weekdayIndex } from "@/lib/dates";
import { shareOpenGraph, shareTwitter } from "@/lib/share-image";
import { getSignup } from "@/lib/signup";
import { SignupList } from "./SignupList";

export async function generateMetadata({ params, searchParams }: PageProps<"/s/[token]">): Promise<Metadata> {
  const [{ token }, { view }] = await Promise.all([params, searchParams]);
  const signup = await getSignup(token);
  if (!signup) return { robots: { index: false, follow: false } };
  const t = await getTranslations({ locale: signup.locale, namespace: "signup" });
  // A sign-up link sent to talent shows the client and what it's for, not the team's tool.
  // The view-only link says what it is: nothing to sign up for there.
  const viewOnly = view === "1";
  const title = `${signup.clientName}: ${t(viewOnly ? "viewTitle" : "metaTitle")}`;
  const description = t(viewOnly ? "viewLead" : "metaDescription");
  return { robots: { index: false, follow: false }, title, description, openGraph: { ...shareOpenGraph, title, description }, twitter: { ...shareTwitter, title, description } };
}

// Talent sign-up for one shoot day: pick the videos you'll be in. No login (the link is the key).
// ?view=1: the same day for people who only follow it (the client): no sign-up.
export default async function SignupPage({ params, searchParams }: PageProps<"/s/[token]">) {
  const [{ token }, { view }] = await Promise.all([params, searchParams]);
  const readOnly = view === "1";
  const signup = await getSignup(token);
  if (!signup) notFound();
  const locale = signup.locale;
  const [t, tw, messages] = await Promise.all([
    getTranslations({ locale, namespace: "signup" }),
    getTranslations({ locale, namespace: "weekday" }),
    getMessages({ locale }),
  ]);

  return (
    <div className="snf-canvas flex min-h-svh flex-col text-ink">
      <header className="flex h-16 items-center gap-3.5 border-b border-line px-5 lg:h-[72px] lg:px-12">
        <img src="/brand/logo-off-white.png" alt="Slate n' Frame" className="h-5 [filter:var(--logo-filter)] lg:h-6" />
        <span className="text-[16px] text-ink3">×</span>
        <span className="truncate text-[15px] font-semibold">{signup.clientName}</span>
      </header>
      <main className="mx-auto flex w-full max-w-[860px] flex-col gap-6 px-5 pb-16 pt-8 lg:px-8 lg:pt-10">
        <div className="flex flex-col gap-3">
          <span className="text-[14px] font-medium text-ink3">
            {tw("long", { day: String(weekdayIndex(signup.date)) })}, {formatDate(signup.date)}
            {signup.location ? `, ${signup.location}` : ""}
          </span>
          <h1 className="display text-[32px] lg:text-[44px]">{readOnly ? t("viewTitle") : t("title")}</h1>
          <p className="max-w-[620px] text-[15px] leading-relaxed text-ink2">{readOnly ? t("viewLead") : t("lead")}</p>
        </div>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AutoRefresh seconds={15} />
          <SignupList token={token} videos={signup.videos} readOnly={readOnly} />
        </NextIntlClientProvider>
      </main>
    </div>
  );
}
