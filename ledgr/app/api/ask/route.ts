import { NextResponse } from "next/server";
import { z } from "zod";
import { GoogleGenAI, type Content } from "@google/genai";
import { getSession } from "@/lib/auth";
import { consumeAiDailyQuota } from "@/lib/gemini";
import { todayKarachi } from "@/lib/dates";
import {
  ASK_FUNCTION_DECLARATIONS,
  buildDeterministicAskFallback,
  executeAskTool,
  verifyAskAnswerNumbers,
} from "@/lib/ask";

export const maxDuration = 45;

const MAX_TOOL_LOOPS = 4;

const askRequestSchema = z
  .object({
    question: z.string().trim().min(2, "Enter a question").max(400),
    language: z.enum(["en", "ur"]).optional().default("en"),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = askRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid question" },
        { status: 400 }
      );
    }

    const { question, language } = parsed.data;
    const now = new Date();
    const quota = await consumeAiDailyQuota(session.shopId, "ask", { now });
    if (!quota.allowed) {
      return NextResponse.json(
        { error: "Daily Ask Ledgr limit reached for this shop." },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY ?? "";
    const model = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";

    if (!apiKey) {
      // Graceful fallback using direct today summary tool if key is not configured
      const summary = await executeAskTool(session.shopId, "get_today_summary", {}, now);
      return NextResponse.json({
        answer: buildDeterministicAskFallback(
          [{ name: "get_today_summary", result: summary }],
          language
        ),
        usedFallback: true,
        toolsUsed: ["get_today_summary"],
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: 20_000 },
    });

    const systemInstruction = [
      `You are Ledgr's read-only shop ledger assistant. Today in Asia/Karachi is ${todayKarachi(now)}.`,
      "RULES:",
      "- Always use the provided read-only tools to look up real numbers from the shop's ledger. NEVER guess or invent any number, customer name, or balance.",
      "- If a tool returns status='ambiguous', ask the user which candidate customer they mean.",
      "- If a tool returns status='none' or empty data, state clearly that there is no matching record; never fabricate data.",
      `- Answer concisely in ${language === "ur" ? "Urdu script" : "the user's language (English or Roman Urdu)"}.`,
    ].join("\n");

    const contents: Content[] = [
      { role: "user", parts: [{ text: question }] },
    ];

    const executedTools: { name: string; result: Record<string, unknown> }[] = [];
    let finalAnswer = "";

    // VERIFY: @google/genai function calling loop (capped at MAX_TOOL_LOOPS = 4)
    for (let step = 0; step < MAX_TOOL_LOOPS; step += 1) {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature: 0,
          tools: [{ functionDeclarations: ASK_FUNCTION_DECLARATIONS }],
          abortSignal: AbortSignal.timeout(20_000),
        },
      });

      const functionCalls = response.functionCalls ?? [];
      if (functionCalls.length === 0) {
        finalAnswer = (response.text ?? "").trim();
        break;
      }

      // Preserve model's functionCall turn
      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      // Execute each tool strictly with session.shopId (ignoring any shop_id in args)
      const responseParts = [];
      for (const fc of functionCalls) {
        const toolName = fc.name ?? "";
        const rawArgs =
          fc.args && typeof fc.args === "object"
            ? (fc.args as Record<string, unknown>)
            : {};
        const toolResult = await executeAskTool(
          session.shopId,
          toolName,
          rawArgs,
          now
        );
        executedTools.push({ name: toolName, result: toolResult });
        responseParts.push({
          functionResponse: {
            id: fc.id,
            name: toolName,
            response: { result: toolResult },
          },
        });
      }

      contents.push({ role: "user", parts: responseParts });
    }

    // Post-check: every number in finalAnswer MUST come from tool results
    let usedFallback = false;
    const rawResults = executedTools.map((t) => t.result);
    if (
      !finalAnswer ||
      (executedTools.length > 0 && !verifyAskAnswerNumbers(finalAnswer, rawResults))
    ) {
      finalAnswer = buildDeterministicAskFallback(executedTools, language);
      usedFallback = true;
    }

    return NextResponse.json({
      answer: finalAnswer,
      usedFallback,
      toolsUsed: executedTools.map((t) => t.name),
    });
  } catch (err) {
    console.error("POST /api/ask error:", err instanceof Error ? `${err.name}: ${err.message}` : String(err), "model:", process.env.GEMINI_MODEL ?? "gemini-3.8-flash");
    return NextResponse.json(
      {
        error: "Could not answer right now. Check Customers or Dashboard directly.",
      },
      { status: 503 }
    );
  }
}
