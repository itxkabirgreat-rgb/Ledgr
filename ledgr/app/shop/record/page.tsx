import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { getShopCustomersForVoice } from "@/lib/db";
import { todayKarachi } from "@/lib/dates";
import { isValidUiLanguage, type UiLanguage } from "@/lib/i18n";
import { RecordClient } from "./RecordClient";

export default async function RecordPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";

  const customers = await getShopCustomersForVoice(session.shopId);
  const today = todayKarachi();

  return <RecordClient initialCustomers={customers} today={today} lang={lang} />;
}
