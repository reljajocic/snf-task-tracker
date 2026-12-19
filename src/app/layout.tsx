import type { Metadata, Viewport } from "next";
import { DM_Sans, Montserrat } from "next/font/google";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { SYSTEM_THEME_SCRIPT, THEME_COOKIE, parseTheme } from "@/lib/theme";
import "./globals.css";

// Display face: free stand-in for Uni Neue Black (brand font, not licensed for web yet).
const montserrat = Montserrat({
  variable: "--font-montserrat",
  weight: ["900"],
  subsets: ["latin", "latin-ext"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin", "latin-ext"],
});

const DESCRIPTION = "The Slate n' Frame team's tracker for tasks, shoots and posts.";

export const metadata: Metadata = {
  // Absolute links in the tags below (the preview image) point at the live app.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  // One name on every page (owner's choice), no per-page titles.
  title: "SNF Dailies",
  description: DESCRIPTION,
  applicationName: "SNF Dailies",
  // Internal tool: shared links show a preview card, but search engines leave it out.
  robots: { index: false, follow: false },
  // The preview image is app/opengraph-image.png (with its alt text next to it).
  openGraph: { type: "website", siteName: "Slate n' Frame", title: "SNF Dailies", description: DESCRIPTION, locale: "en_US" },
  twitter: { card: "summary_large_image", title: "SNF Dailies", description: DESCRIPTION },
  // The installed app starts below the status bar (no viewport-fit=cover): iOS 26 blurs a band under the
  // clock in home-screen apps, and drawn under it the logo and avatar came out blurred.
  appleWebApp: { capable: true, title: "SNF Dailies", statusBarStyle: "default" },
};

const CANVAS = { dark: "#121011", light: "#ece9e1" };

/** The status bar takes the canvas colour of the theme in use (the device's, when it's "system"). */
export async function generateViewport(): Promise<Viewport> {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return {
    themeColor:
      theme === "system"
        ? [
            { media: "(prefers-color-scheme: light)", color: CANVAS.light },
            { media: "(prefers-color-scheme: dark)", color: CANVAS.dark },
          ]
        : CANVAS[theme],
    width: "device-width",
    initialScale: 1,
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [locale, cookieStore] = await Promise.all([getLocale(), cookies()]);
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);

  return (
    <html
      lang={locale}
      data-theme={theme === "system" ? undefined : theme}
      className={`${montserrat.variable} ${dmSans.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        {/* "system": set the theme from the device before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />
      </head>
      {/* Browser extensions (e.g. Grammarly) inject attributes on <body> before hydration. */}
      <body className="min-h-full" suppressHydrationWarning>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
