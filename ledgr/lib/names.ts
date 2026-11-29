/**
 * Roman-Urdu and Urdu-script name normalization and fuzzy matching.
 * Handles common Pakistani spelling variations:
 *   - Ali / Aly / Alii
 *   - Muhammad / Mohammad / Muhammed / Mohammed / Mohd
 *   - Bilal / Bilaal / Belal
 *   - Qureshi / Kureshi, Tariq / Tarik, Sheikh / Shaikh, Hussain / Husain, etc.
 */

const COMMON_TOKEN_CANONICAL: Record<string, string> = {
  muhammad: "muhamad",
  mohammad: "muhamad",
  muhammed: "muhamad",
  mohammed: "muhamad",
  mohamad: "muhamad",
  muhamad: "muhamad",
  mohd: "muhamad",
  muhd: "muhamad",
  md: "muhamad",
  ahmed: "ahmad",
  ahmad: "ahmad",
  shaikh: "sheik",
  sheikh: "sheik",
  sheik: "sheik",
  hussain: "husain",
  husain: "husain",
  hosain: "husain",
  mehmood: "mahmud",
  mahmood: "mahmud",
  mahmud: "mahmud",
  mehmod: "mahmud",
};

/**
 * Normalizes Urdu script characters (Arabic/Urdu variants, diacritics) and
 * Roman-Urdu phonetic spelling into a comparable canonical string.
 */
export function normalizeName(input: string): string {
  if (!input) return "";

  let s = input
    .normalize("NFKC")
    .toLowerCase()
    .trim();

  // Strip Urdu/Arabic diacritics (harakat) and tatweel
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");

  // Normalize Arabic/Urdu letter variants
  s = s
    .replace(/[أإآ]/g, "ا")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةهھ]/g, "ہ");

  // Keep letters (Latin + Urdu/Arabic), digits, and spaces
  s = s.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

  if (!s) return "";

  const tokens = s.split(" ").map(normalizeToken);
  return tokens.filter(Boolean).join(" ");
}

function normalizeToken(token: string): string {
  // If token is Urdu/Arabic script, return as-is after script normalization
  if (/[\u0600-\u06FF]/.test(token)) {
    return token;
  }

  // Collapse repeated letters first to match dictionary entries (e.g. "muhammmad")
  const collapsed = token.replace(/([a-z])\1+/g, "$1");
  if (COMMON_TOKEN_CANONICAL[token]) return COMMON_TOKEN_CANONICAL[token];
  if (COMMON_TOKEN_CANONICAL[collapsed]) return COMMON_TOKEN_CANONICAL[collapsed];

  let t = token;

  // Common Roman-Urdu digraph / vowel equivalences
  t = t
    .replace(/ph/g, "f")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/q/g, "k")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/aa/g, "a")
    .replace(/ii/g, "i")
    .replace(/uu/g, "u")
    .replace(/ai/g, "e")
    .replace(/ey$/g, "i")
    .replace(/y$/g, "i")
    .replace(/y/g, "i");

  // Collapse consecutive duplicate characters (e.g. "bilaal" -> "bilal", "alii" -> "ali")
  t = t.replace(/([a-z])\1+/g, "$1");

  return COMMON_TOKEN_CANONICAL[t] ?? t;
}

/**
 * Computes Levenshtein edit distance between two strings.
 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }

  return prev[b.length];
}

/**
 * Returns similarity score in [0, 1] between a query and a single target name.
 */
export function nameSimilarity(query: string, target: string): number {
  const nq = normalizeName(query);
  const nt = normalizeName(target);
  if (!nq || !nt) return 0;
  if (nq === nt) return 1;
  if (nt.includes(nq) || nq.includes(nt)) {
    const ratio = Math.min(nq.length, nt.length) / Math.max(nq.length, nt.length);
    return Math.max(0.85, ratio);
  }

  // Token-level best match (handles searching by first name or last name)
  const qTokens = nq.split(" ");
  const tTokens = nt.split(" ");

  let tokenSum = 0;
  for (const qt of qTokens) {
    let best = 0;
    for (const tt of tTokens) {
      if (qt === tt) {
        best = 1;
        break;
      }
      if (tt.startsWith(qt) && qt.length >= 2) {
        best = Math.max(best, 0.9);
        continue;
      }
      const maxLen = Math.max(qt.length, tt.length);
      const dist = levenshtein(qt, tt);
      const sim = 1 - dist / maxLen;
      if (sim > best) best = sim;
    }
    tokenSum += best;
  }

  const tokenScore = tokenSum / qTokens.length;
  const fullMaxLen = Math.max(nq.length, nt.length);
  const fullScore = 1 - levenshtein(nq, nt) / fullMaxLen;

  return Math.max(tokenScore, fullScore);
}

export interface MatchableCustomer {
  id: string;
  name: string;
  aliases?: string[];
  phone?: string | null;
}

export interface CustomerMatch<T extends MatchableCustomer> {
  customer: T;
  score: number;
}

/**
 * Ranks customers matching `query` by Roman-Urdu / Urdu fuzzy similarity and phone substring.
 */
export function matchCustomers<T extends MatchableCustomer>(
  query: string,
  customers: readonly T[],
  threshold = 0.65
): CustomerMatch<T>[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return customers.map((customer) => ({ customer, score: 1 }));
  }

  const digitsQuery = trimmed.replace(/\D/g, "");
  const matches: CustomerMatch<T>[] = [];

  for (const customer of customers) {
    let bestScore = nameSimilarity(trimmed, customer.name);

    if (customer.aliases && customer.aliases.length > 0) {
      for (const alias of customer.aliases) {
        const s = nameSimilarity(trimmed, alias);
        if (s > bestScore) bestScore = s;
      }
    }

    if (digitsQuery.length >= 4 && customer.phone) {
      if (customer.phone.includes(digitsQuery)) {
        bestScore = Math.max(bestScore, 0.95);
      }
    }

    if (bestScore >= threshold) {
      matches.push({ customer, score: bestScore });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return matches;
}
