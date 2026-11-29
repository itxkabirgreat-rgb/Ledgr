import { formatPKR } from "./balance";
import { verifySentenceNumbersAgainstFacts } from "./scoring";

export interface BriefingFacts {
  day: string;
  todayCreditPkr: number;
  todayPaymentPkr: number;
  overduePromiseCount: number;
  overduePromiseAmountPkr: number;
  pendingConfirmationsCount: number;
  disputedEntriesCount: number;
  topFollowUps: { name: string; overduePkr: number }[];
}

export function buildDeterministicBriefing(
  facts: BriefingFacts,
  lang: "en" | "ur"
): string {
  const topNames = facts.topFollowUps
    .map((t) => `${t.name} (${formatPKR(t.overduePkr, { lang })})`)
    .join(", ");

  if (lang === "ur") {
    const parts = [
      `آج کا خلاصہ: ادھار ${formatPKR(facts.todayCreditPkr, { lang })} اور وصولی ${formatPKR(facts.todayPaymentPkr, { lang })}۔`,
      `${facts.overduePromiseCount} وعدے اوورڈیو ہیں (کل ${formatPKR(facts.overduePromiseAmountPkr, { lang })})۔`,
    ];
    if (facts.disputedEntriesCount > 0) {
      parts.push(`${facts.disputedEntriesCount} متنازع اندراجات توجہ چاہتے ہیں۔`);
    }
    if (topNames) {
      parts.push(`اہم فالو اپ: ${topNames}۔`);
    }
    return parts.join(" ");
  }

  const parts = [
    `Today's ledger: ${formatPKR(facts.todayCreditPkr)} credit and ${formatPKR(facts.todayPaymentPkr)} collected.`,
    `${facts.overduePromiseCount} overdue promises totaling ${formatPKR(facts.overduePromiseAmountPkr)}.`,
  ];
  if (facts.disputedEntriesCount > 0 || facts.pendingConfirmationsCount > 0) {
    parts.push(
      `${facts.disputedEntriesCount} disputed entries and ${facts.pendingConfirmationsCount} pending confirmations.`
    );
  }
  if (topNames) {
    parts.push(`Top follow-ups: ${topNames}.`);
  }
  return parts.join(" ");
}

export function verifyBriefingNumbers(
  text: string,
  facts: BriefingFacts
): boolean {
  const allowed: number[] = [
    0,
    facts.todayCreditPkr,
    facts.todayPaymentPkr,
    facts.overduePromiseCount,
    facts.overduePromiseAmountPkr,
    facts.pendingConfirmationsCount,
    facts.disputedEntriesCount,
    ...facts.topFollowUps.map((t) => t.overduePkr),
  ];
  return verifySentenceNumbersAgainstFacts(text, allowed);
}
