import type { Metadata } from "next";
import { getSql } from "@/lib/db";
import {
  hashConfirmationToken,
  isValidConfirmationTokenFormat,
} from "@/lib/confirm";
import { Logo } from "@/components/Logo";
import { ConfirmPublicClient } from "./ConfirmPublicClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirm Entry",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

/**
 * Identical generic invalid view for unknown, malformed, expired, and voided-entry tokens.
 * Byte-for-byte identical body so no token state leaks.
 */
function GenericInvalidConfirmation() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-10 text-center">
      <Logo variant="full" size={44} />
      <div className="mt-6 w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-sm">
        <h1 className="font-display text-xl font-bold text-text">
          Link unavailable
        </h1>
        <p className="mt-2 text-sm text-muted">
          This confirmation link is invalid or has expired. Please ask the
          shopkeeper to send a fresh link.
        </p>
        <p className="mt-3 font-urdu text-sm text-muted" dir="rtl">
          یہ تصدیقی لنک درست نہیں یا میعاد ختم ہو چکی ہے۔ براہ کرم دکاندار سے نیا لنک مانگیں۔
        </p>
      </div>
    </div>
  );
}

interface PageProps {
  params: Promise<{ token: string }>;
}

export default async function PublicConfirmationPage({ params }: PageProps) {
  const { token } = await params;

  if (!isValidConfirmationTokenFormat(token)) {
    return <GenericInvalidConfirmation />;
  }

  const tokenHash = hashConfirmationToken(token);
  const sql = getSql();

  const rows = (await sql`
    SELECT c.status AS confirm_status, c.expires_at, c.responded_at, c.customer_note,
           e.type, e.amount_pkr, e.items, e.note, e.occurred_on::text AS occurred_on,
           e.status AS entry_status,
           s.name AS shop_name
    FROM confirmations c
    INNER JOIN entries e
      ON e.id = c.entry_id AND e.shop_id = c.shop_id
    INNER JOIN shops s
      ON s.id = c.shop_id
    WHERE c.token_hash = ${tokenHash}
    LIMIT 1
  `) as {
    confirm_status: "pending" | "confirmed" | "disputed" | "expired";
    expires_at: string;
    responded_at: string | null;
    customer_note: string | null;
    type: "credit" | "payment";
    amount_pkr: number;
    items: { name: string; qty: number | null; unit: string | null }[] | null;
    note: string;
    occurred_on: string;
    entry_status: "recorded" | "confirmed" | "disputed" | "void";
    shop_name: string;
  }[];

  const record = rows[0];
  if (!record) {
    return <GenericInvalidConfirmation />;
  }

  const isExpired =
    record.confirm_status === "expired" ||
    new Date(record.expires_at).getTime() < Date.now();
  const isVoided = record.entry_status === "void";

  if (isExpired || isVoided) {
    return <GenericInvalidConfirmation />;
  }

  // Pass ONLY allowed public fields (no other customers, balances, or phone numbers)
  return (
    <ConfirmPublicClient
      token={token}
      shopName={record.shop_name}
      occurredOn={record.occurred_on}
      type={record.type}
      amountPkr={record.amount_pkr}
      items={Array.isArray(record.items) ? record.items : []}
      note={record.note}
      initialStatus={record.confirm_status}
      initialCustomerNote={record.customer_note}
    />
  );
}
