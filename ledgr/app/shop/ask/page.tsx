import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, LANG_COOKIE_NAME } from "@/lib/auth";
import { isValidUiLanguage, type UiLanguage } from "@/lib/i18n";
import { AskClient } from "./AskClient";

export default async function AskPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const cookieStore = await cookies();
  const rawLang = cookieStore.get(LANG_COOKIE_NAME)?.value;
  const lang: UiLanguage = isValidUiLanguage(rawLang) ? rawLang : "en";

  return <AskClient lang={lang} />;
}
