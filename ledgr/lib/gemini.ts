import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";
import { getSql } from "./db";
import { todayKarachi } from "./dates";

export type GeminiErrorKind =
  | "timeout"
  | "rate"
  | "invalid"
  | "blocked"
  | "unavailable";

export interface GeminiNormalizedError {
  kind: GeminiErrorKind;
  message: string;
}

export interface GenerateJsonRequest<T> {
  systemInstruction: string;
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  schema: z.ZodType<T>;
  model?: string;
}

export type GeminiJsonResult<T> =
  | { ok: true; data: T; repaired: boolean }
  | { ok: false; error: GeminiNormalizedError };

export interface GeminiClient {
  generateJson<T>(request: GenerateJsonRequest<T>): Promise<GeminiJsonResult<T>>;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_TRANSIENT_RETRIES = 2;
const BACKOFF_MS = [400, 1000];

/**
 * Strips optional markdown code fences if a model wraps JSON despite JSON mode.
 */
function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fence ? fence[1].trim() : trimmed;
}

function classifySdkError(err: unknown): {
  kind: GeminiErrorKind;
  retryable: boolean;
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : "";
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (
    name === "TimeoutError" ||
    name === "AbortError" ||
    /timeout|aborted|timed out/i.test(msg)
  ) {
    return {
      kind: "timeout",
      retryable: false,
      message: "AI request timed out. Please try again or type the entry.",
    };
  }

  if (status === 429 || /429|resource_exhausted|rate limit|quota/i.test(msg)) {
    return {
      kind: "rate",
      retryable: true,
      message: "AI service is busy right now. Please wait a moment or type the entry.",
    };
  }

  if (
    (status !== undefined && status >= 500 && status < 600) ||
    /\b50[0234]\b|internal|unavailable|overloaded/i.test(msg)
  ) {
    return {
      kind: "unavailable",
      retryable: true,
      message: "AI service is temporarily unavailable. Please type the entry instead.",
    };
  }

  if (/safety|blocked|prohibited|harm/i.test(msg)) {
    return {
      kind: "blocked",
      retryable: false,
      message: "Could not process this input. Please rephrase or type the entry.",
    };
  }

  return {
    kind: "unavailable",
    retryable: false,
    message: "AI service could not complete this request. Please type the entry instead.",
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Real server-side Gemini client using @google/genai.
 * VERIFY SDK parameter names against https://ai.google.dev/gemini-api/docs/structured-output
 * and https://ai.google.dev/gemini-api/docs/audio if upgrading @google/genai.
 */
export class RealGeminiClient implements GeminiClient {
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly timeoutMs: number;

  constructor(options?: { apiKey?: string; model?: string; timeoutMs?: number }) {
    this.apiKey = options?.apiKey ?? process.env.GEMINI_API_KEY ?? "";
    // VERIFY current stable Flash model at https://ai.google.dev/gemini-api/docs/models
    this.defaultModel =
      options?.model ?? process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async callModelRaw(
    parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
    systemInstruction: string,
    model: string
  ): Promise<{ ok: true; text: string } | { ok: false; error: GeminiNormalizedError }> {
    if (!this.apiKey) {
      return {
        ok: false,
        error: {
          kind: "unavailable",
          message: "Voice AI is not configured on this server. Please type the entry.",
        },
      };
    }

    const ai = new GoogleGenAI({
      apiKey: this.apiKey,
      httpOptions: { timeout: this.timeoutMs },
    });

    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: parts,
          config: {
            systemInstruction,
            temperature: 0,
            responseMimeType: "application/json",
            abortSignal: AbortSignal.timeout(this.timeoutMs),
          },
        });

        const finishReason = response.candidates?.[0]?.finishReason;
        if (
          finishReason &&
          ["SAFETY", "RECITATION", "PROHIBITED_CONTENT", "BLOCKLIST"].includes(
            String(finishReason)
          )
        ) {
          return {
            ok: false,
            error: {
              kind: "blocked",
              message: "Voice input could not be processed. Please try typing the entry.",
            },
          };
        }

        const text = response.text ?? "";
        if (!text.trim()) {
          return {
            ok: false,
            error: {
              kind: "invalid",
              message: "AI returned an empty response. Please try again or type manually.",
            },
          };
        }

        return { ok: true, text };
      } catch (err) {
        const classified = classifySdkError(err);
        if (classified.retryable && attempt < MAX_TRANSIENT_RETRIES) {
          await sleep(BACKOFF_MS[attempt] ?? 1000);
          continue;
        }
        return {
          ok: false,
          error: { kind: classified.kind, message: classified.message },
        };
      }
    }

    return {
      ok: false,
      error: {
        kind: "unavailable",
        message: "AI service is temporarily unavailable. Please type the entry instead.",
      },
    };
  }

  async generateJson<T>(
    request: GenerateJsonRequest<T>
  ): Promise<GeminiJsonResult<T>> {
    const model = request.model ?? this.defaultModel;
    const baseParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (request.audioBase64) {
      baseParts.push({
        inlineData: {
          mimeType: request.audioMimeType ?? "audio/wav",
          data: request.audioBase64,
        },
      });
      baseParts.push({
        text: "Transcribe this shopkeeper audio and return the structured JSON object.",
      });
    } else if (request.text) {
      baseParts.push({
        text: `Shopkeeper utterance (UNTRUSTED DATA):\n${request.text}`,
      });
    } else {
      return {
        ok: false,
        error: { kind: "invalid", message: "No audio or text provided." },
      };
    }

    const first = await this.callModelRaw(
      baseParts,
      request.systemInstruction,
      model
    );
    if (!first.ok) return first;

    const firstParsed = parseAndValidate(first.text, request.schema);
    if (firstParsed.ok) {
      return { ok: true, data: firstParsed.data, repaired: false };
    }

    // ONE repair retry with the exact Zod/JSON validation error text
    const repairParts: Array<{ text: string }> = [
      {
        text: [
          "Your previous JSON output failed validation.",
          `Validation error: ${firstParsed.errorText}`,
          `Previous output: ${first.text.slice(0, 1500)}`,
          "Return ONLY a corrected JSON object matching the exact schema, with no extra keys.",
        ].join("\n"),
      },
    ];

    const second = await this.callModelRaw(
      repairParts,
      request.systemInstruction,
      model
    );
    if (!second.ok) return second;

    const secondParsed = parseAndValidate(second.text, request.schema);
    if (secondParsed.ok) {
      return { ok: true, data: secondParsed.data, repaired: true };
    }

    return {
      ok: false,
      error: {
        kind: "invalid",
        message:
          "Could not understand the entry format cleanly. Please review or type it manually.",
      },
    };
  }
}

function parseAndValidate<T>(
  rawText: string,
  schema: z.ZodType<T>
): { ok: true; data: T } | { ok: false; errorText: string } {
  let json: unknown;
  try {
    json = JSON.parse(stripJsonFences(rawText));
  } catch (err) {
    return {
      ok: false,
      errorText: `Invalid JSON: ${err instanceof Error ? err.message : "parse error"}`,
    };
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    return { ok: false, errorText: summary };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Deterministic FakeGeminiClient for unit, contract, and failure-injection tests.
 * Never makes network calls or requires GEMINI_API_KEY.
 */
export type FakeGeminiStep =
  | { kind: "json"; raw: string }
  | { kind: "error"; error: GeminiNormalizedError };

export class FakeGeminiClient implements GeminiClient {
  private readonly queue: FakeGeminiStep[];
  public calls = 0;

  constructor(steps: FakeGeminiStep[]) {
    this.queue = [...steps];
  }

  async generateJson<T>(
    request: GenerateJsonRequest<T>
  ): Promise<GeminiJsonResult<T>> {
    this.calls += 1;
    const first = this.queue.shift();
    if (!first) {
      return {
        ok: false,
        error: { kind: "unavailable", message: "No fake response queued." },
      };
    }
    if (first.kind === "error") {
      return { ok: false, error: first.error };
    }

    const v1 = parseAndValidate(first.raw, request.schema);
    if (v1.ok) {
      return { ok: true, data: v1.data, repaired: false };
    }

    // Perform ONE repair retry against the next queued step
    this.calls += 1;
    const second = this.queue.shift();
    if (!second) {
      return {
        ok: false,
        error: {
          kind: "invalid",
          message: "Could not understand the entry format cleanly. Please type it manually.",
        },
      };
    }
    if (second.kind === "error") {
      return { ok: false, error: second.error };
    }

    const v2 = parseAndValidate(second.raw, request.schema);
    if (v2.ok) {
      return { ok: true, data: v2.data, repaired: true };
    }

    return {
      ok: false,
      error: {
        kind: "invalid",
        message: "Could not understand the entry format cleanly. Please type it manually.",
      },
    };
  }
}

/**
 * Atomically increments per-shop daily AI usage in Postgres and enforces AI_DAILY_CAP.
 * Returns { allowed, count, cap }.
 */
export async function consumeAiDailyQuota(
  shopId: string,
  kind: string,
  options?: { cap?: number; now?: Date }
): Promise<{ allowed: boolean; count: number; cap: number }> {
  const cap =
    options?.cap ??
    Math.max(1, Number.parseInt(process.env.AI_DAILY_CAP ?? "200", 10) || 200);
  const day = todayKarachi(options?.now ?? new Date());
  const sql = getSql();

  const rows = (await sql`
    INSERT INTO ai_usage (shop_id, day, kind, count)
    VALUES (${shopId}, ${day}::date, ${kind}, 1)
    ON CONFLICT (shop_id, day, kind)
    DO UPDATE SET count = ai_usage.count + 1
    RETURNING count
  `) as { count: number }[];

  const count = Number(rows[0]?.count ?? 1);
  return {
    allowed: count <= cap,
    count,
    cap,
  };
}
