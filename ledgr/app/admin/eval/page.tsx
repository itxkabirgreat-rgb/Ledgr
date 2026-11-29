import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { EvalClient } from "./EvalClient";

export default async function AdminEvalPage() {
  if (process.env.EVAL_ENABLED !== "true") {
    notFound();
  }

  const session = await getSession();
  if (!session) {
    redirect("/login?next=/admin/eval");
  }

  return <EvalClient shopName={session.shopName} />;
}
