import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getShopCustomersForVoice } from "@/lib/db";
import {
  consumeAiDailyQuota,
  RealGeminiClient,
  type GeminiClient,
} from "@/lib/gemini";
import { validateWavBuffer } from "@/lib/wav";
import { voiceParseRequestSchema } from "@/lib/voice/schemas";
import { runVoiceParsePipeline } from "@/lib/voice/service";

// VERIFY: Vercel Hobby Fluid Compute supports up to 300s; 30s covers 20s Gemini timeout + 1 repair retry safely.
export const maxDuration = 30;

// ~1.2 MB base64 covers ~25 seconds of 16 kHz mono 16-bit PCM WAV (~800 KB binary -> ~1.07 MB base64)
const MAX_AUDIO_BASE64_LENGTH = 1_250_000;
const MAX_RAW_BODY_BYTES = 1_400_000;

export interface VoiceParseDependencies {
  geminiClient?: GeminiClient;
  checkQuota?: typeof consumeAiDailyQuota;
  loadCustomers?: typeof getShopCustomersForVoice;
  now?: Date;
}

/**
 * Core handler exported separately so contract tests can inject FakeGeminiClient
 * without needing live network or GEMINI_API_KEY.
 */
export async function handleVoiceParse(
  request: Request,
  deps?: VoiceParseDependencies
): Promise<NextResponse> {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_RAW_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large. Keep audio under 25 seconds." },
        { status: 413 }
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json({ error: "Malformed request body." }, { status: 400 });
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_RAW_BODY_BYTES) {
    return NextResponse.json(
      { error: "Payload too large. Keep audio under 25 seconds." },
      { status: 413 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsedReq = voiceParseRequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: parsedReq.error.issues[0]?.message ?? "Invalid voice parse request." },
      { status: 400 }
    );
  }

  const { audio_base64, text } = parsedReq.data;

  if (audio_base64) {
    if (audio_base64.length > MAX_AUDIO_BASE64_LENGTH) {
      return NextResponse.json(
        { error: "Audio payload too large. Keep recording under 25 seconds." },
        { status: 413 }
      );
    }

    const cleanedBase64 = audio_base64.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanedBase64)) {
      return NextResponse.json(
        { error: "Invalid base64 audio encoding." },
        { status: 400 }
      );
    }

    const wavBytes = new Uint8Array(Buffer.from(cleanedBase64, "base64"));
    const wavCheck = validateWavBuffer(wavBytes);
    if (!wavCheck.valid) {
      return NextResponse.json(
        { error: wavCheck.error ?? "Invalid WAV audio." },
        { status: 400 }
      );
    }
  }

  const now = deps?.now ?? new Date();

  // Enforce per-shop daily AI cap BEFORE calling Gemini
  const quotaFn = deps?.checkQuota ?? consumeAiDailyQuota;
  const quota = await quotaFn(session.shopId, "voice_parse", { now });
  if (!quota.allowed) {
    console.warn(
      JSON.stringify({
        event: "voice_parse_cap_exceeded",
        shopId: session.shopId,
        durationMs: Date.now() - startedAt,
      })
    );
    return NextResponse.json(
      {
        error:
          "Daily voice AI limit reached for this shop. You can still enter udhaar manually.",
        errorKind: "rate",
      },
      { status: 429 }
    );
  }

  // Always load known customers from DB scoped by session.shopId (never from client)
  const loadCustomers = deps?.loadCustomers ?? getShopCustomersForVoice;
  const knownCustomers = await loadCustomers(session.shopId);

  const geminiClient = deps?.geminiClient ?? new RealGeminiClient();
  const pipelineResult = await runVoiceParsePipeline({
    audioBase64: audio_base64,
    text,
    knownCustomers,
    geminiClient,
    now,
  });

  if (!pipelineResult.ok) {
    // Privacy rule: NEVER log audio or full transcripts; log only ids, duration, and error kind.
    console.warn(
      JSON.stringify({
        event: "voice_parse_error",
        shopId: session.shopId,
        durationMs: Date.now() - startedAt,
        errorKind: pipelineResult.error.kind,
      })
    );

    const status =
      pipelineResult.error.kind === "rate"
        ? 429
        : pipelineResult.error.kind === "timeout"
          ? 504
          : pipelineResult.error.kind === "blocked"
            ? 422
            : 503;

    return NextResponse.json(
      {
        error: pipelineResult.error.message,
        errorKind: pipelineResult.error.kind,
      },
      { status }
    );
  }

  console.info(
    JSON.stringify({
      event: "voice_parse_ok",
      shopId: session.shopId,
      durationMs: Date.now() - startedAt,
      mode: audio_base64 ? "audio" : "text",
      repaired: pipelineResult.repaired,
    })
  );

  return NextResponse.json(pipelineResult.result, { status: 200 });
}

export async function POST(request: Request) {
  try {
    return await handleVoiceParse(request);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "voice_parse_unhandled",
        errorName: err instanceof Error ? err.name : "UnknownError",
      })
    );
    return NextResponse.json(
      {
        error: "Could not process voice entry right now. Please type it manually.",
        errorKind: "unavailable",
      },
      { status: 500 }
    );
  }
}
