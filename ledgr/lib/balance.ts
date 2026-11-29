/**
 * Balance calculation and integer PKR formatting.
 * Rule: Balance(customer) = SUM(credit) - SUM(payment) over entries with status != 'void'.
 * Disputed entries STILL count toward balance, but are explicitly flagged.
 * Money is always integer PKR (no decimals), formatted with Intl en-PK.
 */

export type EntryType = "credit" | "payment";
export type EntryStatus = "recorded" | "confirmed" | "disputed" | "void";

export interface BalanceEntry {
  type: EntryType;
  amount_pkr: number;
  status: EntryStatus;
}

export interface BalanceSummary {
  balancePkr: number;
  totalCreditPkr: number;
  totalPaymentPkr: number;
  activeEntryCount: number;
  disputedCount: number;
  disputedAmountPkr: number;
  hasDisputed: boolean;
}

const pkrNumberFormatter = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/**
 * Formats an integer PKR amount using Intl en-PK (no decimals).
 * Example: 12500 -> "Rs 12,500", -500 -> "-Rs 500"
 */
export function formatPKR(
  amountPkr: number,
  options?: { showSign?: boolean; lang?: "en" | "ur" }
): string {
  const intAmount = Math.round(amountPkr);
  const absFormatted = pkrNumberFormatter.format(Math.abs(intAmount));
  const prefix = options?.lang === "ur" ? "روپے " : "Rs ";

  if (intAmount < 0) {
    return `-${prefix}${absFormatted}`;
  }
  if (intAmount > 0 && options?.showSign) {
    return `+${prefix}${absFormatted}`;
  }
  return `${prefix}${absFormatted}`;
}

/**
 * Computes the customer's exact integer PKR balance.
 * Void entries are excluded; disputed entries are included.
 */
export function computeBalance(entries: readonly BalanceEntry[]): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.status === "void") continue;
    const amt = Math.trunc(entry.amount_pkr);
    if (entry.type === "credit") {
      total += amt;
    } else if (entry.type === "payment") {
      total -= amt;
    }
  }
  return total;
}

/**
 * Computes full balance summary including disputed flags.
 */
export function computeBalanceSummary(
  entries: readonly BalanceEntry[]
): BalanceSummary {
  let totalCreditPkr = 0;
  let totalPaymentPkr = 0;
  let activeEntryCount = 0;
  let disputedCount = 0;
  let disputedAmountPkr = 0;

  for (const entry of entries) {
    if (entry.status === "void") continue;
    const amt = Math.trunc(entry.amount_pkr);
    activeEntryCount += 1;

    if (entry.type === "credit") {
      totalCreditPkr += amt;
    } else if (entry.type === "payment") {
      totalPaymentPkr += amt;
    }

    if (entry.status === "disputed") {
      disputedCount += 1;
      disputedAmountPkr += amt;
    }
  }

  return {
    balancePkr: totalCreditPkr - totalPaymentPkr,
    totalCreditPkr,
    totalPaymentPkr,
    activeEntryCount,
    disputedCount,
    disputedAmountPkr,
    hasDisputed: disputedCount > 0,
  };
}
