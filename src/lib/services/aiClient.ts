import type { AiAnalysisResult } from "@/lib/services/gemini";
import { AiAnalyzeFocusSchema, AiStructuredResponseSchema } from "@/lib/validation/schemas";
import type { AiAnalyzeRequest } from "@/lib/validation/schemas";

/**
 * Runtime type guard verifying that an API payload conforms to AiAnalysisResult.
 */
function isAiAnalysisResult(value: unknown): value is AiAnalysisResult {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  const validSource = obj.source === "gemini" || obj.source === "deterministic-fallback";
  const validFocus = AiAnalyzeFocusSchema.safeParse(obj.focus).success;
  const validAnalysis = AiStructuredResponseSchema.safeParse(obj.analysis).success;

  return (
    validSource &&
    typeof obj.aiAvailable === "boolean" &&
    (obj.model === null || typeof obj.model === "string") &&
    typeof obj.generatedAt === "string" &&
    validFocus &&
    validAnalysis
  );
}

/**
 * Shared client helper for requesting grounded AI explanations from `/api/ai/analyze`
 * with runtime response validation and uniform error handling.
 */
export async function requestAiAnalysis(
  payload: AiAnalyzeRequest,
): Promise<{ ok: true; data: AiAnalysisResult } | { ok: false; error: string }> {
  try {
    const response = await fetch("/api/ai/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const errorMsg =
        typeof data === "object" &&
        data !== null &&
        "error" in data &&
        typeof (data as { error: unknown }).error === "string"
          ? (data as { error: string }).error
          : "Unable to generate analysis.";
      return { ok: false, error: errorMsg };
    }

    if (!isAiAnalysisResult(data)) {
      return { ok: false, error: "Received unexpected response format from AI endpoint." };
    }

    return { ok: true, data };
  } catch {
    return { ok: false, error: "Network error while requesting AI analysis." };
  }
}
