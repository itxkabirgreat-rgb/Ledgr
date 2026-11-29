import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { SettingsClient } from "./SettingsClient";

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const sql = getSql();
  const rows = (await sql`
    SELECT id, name, owner_name, phone, ui_language, reminder_language,
           default_trial_limit_pkr, is_demo
    FROM shops
    WHERE id = ${session.shopId}
    LIMIT 1
  `) as {
    id: string;
    name: string;
    owner_name: string;
    phone: string;
    ui_language: "en" | "ur";
    reminder_language: string;
    default_trial_limit_pkr: number;
    is_demo: boolean;
  }[];

  const shop = rows[0];
  if (!shop) redirect("/login");

  return <SettingsClient shop={shop} />;
}
