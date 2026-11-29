import type { Metadata, Viewport } from "next";
import { Inter, Noto_Naskh_Arabic, Sora } from "next/font/google";
import { cookies } from "next/headers";
import { LANG_COOKIE_NAME } from "@/lib/auth";
import { getDirection, isValidUiLanguage, type UiLanguage } from "@/lib/i18n";
import { ToastProvider } from "@/components/ToastProvider";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-sora",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const notoUrdu = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "600", "700"],
  variable: "--font-urdu",
  display: "swap",
});

const appUrl = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Ledgr — Speak. Ledgr records.",
    template: "%s | Ledgr",
  },
  description:
    "Voice-first udhaar (credit) ledger for kiryana and small shops in Pakistan. Bolo. Ledgr likh dega.",
  applicationName: "Ledgr",
  openGraph: {
    title: "Ledgr — Speak. Ledgr records.",
    description:
      "Voice-first udhaar (credit) ledger for kiryana and small shops in Pakistan. Bolo. Ledgr likh dega.",
    type: "website",
    siteName: "Ledgr",
  },
  twitter: {
    card: "summary_large_image",
    title: "Ledgr — Speak. Ledgr records.",
    description: "Voice-first udhaar ledger for kiryana shops in Pakistan.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0B3D2E" },
    { media: "(prefers-color-scheme: dark)", color: "#0D1613" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";
  const dir = getDirection(lang);

  return (
    <html
      lang={lang}
      dir={dir}
      className={`${sora.variable} ${inter.variable} ${notoUrdu.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-cream text-text font-sans antialiased selection:bg-mint selection:text-ink">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
