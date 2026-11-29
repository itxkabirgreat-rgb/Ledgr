import type { GeminiClient, GeminiNormalizedError } from "@/lib/gemini";
import { buildVoiceParseSystemPrompt } from "./prompt";
import {
  processVoiceParse,
  type KnownCustomerForVoice,
  type ProcessedParse,
} from "./process";
import { parseResultSchema } from "./schemas";

export interface VoiceParseServiceInput {
  audioBase64?: string;
  text?: string;
  knownCustomers: readonly KnownCustomerForVoice[];
  geminiClient: GeminiClient;
  now?: Date;
}

export type VoiceParseServiceResult =
  | { ok: true; result: ProcessedParse; repaired: boolean }
  | { ok: false; error: GeminiNormalizedError };

/**
 * Shared production voice-parsing pipeline used by both POST /api/voice/parse
 * and POST /api/eval/run (and contract tests with FakeGeminiClient).
 */
export async function runVoiceParsePipeline(
  input: VoiceParseServiceInput
): Promise<VoiceParseServiceResult> {
  const now = input.now ?? new Date();
  const systemInstruction = buildVoiceParseSystemPrompt({
    now,
    knownCustomers: input.knownCustomers.map((c) => ({
      name: c.name,
      aliases: c.aliases ?? [],
    })),
  });

  const aiResult = await input.geminiClient.generateJson({
    systemInstruction,
    audioBase64: input.audioBase64,
    audioMimeType: input.audioBase64 ? "audio/wav" : undefined,
    text: input.text,
    schema: parseResultSchema,
  });

  if (!aiResult.ok) {
    return { ok: false, error: aiResult.error };
  }

  const processed = processVoiceParse(
    aiResult.data,
    input.knownCustomers,
    now
  );

  return {
    ok: true,
    result: processed,
    repaired: aiResult.repaired,
  };
}
