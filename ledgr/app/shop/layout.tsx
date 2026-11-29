import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { isValidUiLanguage, type UiLanguage } from "@/lib/i18n";
import { AppShell } from "@/components/AppShell";

export default async function ShopLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const sql = getSql();
  const rows = (await sql`
    SELECT id, name, ui_language, is_demo
    FROM shops
    WHERE id = ${session.shopId}
    LIMIT 1
  `) as {
    id: string;
    name: string;
    ui_language: "en" | "ur";
    is_demo: boolean;
  }[];

  const shop = rows[0];
  if (!shop) {
    redirect("/login");
  }

  const cookieStore = await cookies();
  const cookieLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(cookieLang)
    ? cookieLang
    : shop.ui_language;

  return (
    <AppShell shopName={shop.name} isDemo={shop.is_demo} lang={lang}>
      {children}
    </AppShell>
  );
}
