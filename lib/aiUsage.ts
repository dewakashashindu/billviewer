import type { AiTokenUsage } from "./aiReport";

export const emptyUsage = (): AiTokenUsage => ({
  calls: 0,
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  reported: false,
});

type RawUsage = {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  total_tokens?: unknown;
  input_tokens?: unknown;
  output_tokens?: unknown;
  prompt_tokens_details?: { cached_tokens?: unknown };
};

const n = (v: unknown) => {
  const value = Number(v);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
};

/** Read the OpenAI-compatible usage object returned by Groq/Gemini. */
export function readUsage(payload: unknown): (AiTokenUsage & { cachedTokens: number }) | null {
  if (!payload || typeof payload !== "object") return null;
  const usage = (payload as { usage?: RawUsage }).usage;
  if (!usage || typeof usage !== "object") return null;
  const promptTokens = n(usage.prompt_tokens ?? usage.input_tokens);
  const completionTokens = n(usage.completion_tokens ?? usage.output_tokens);
  const totalTokens = n(usage.total_tokens) || promptTokens + completionTokens;
  return {
    calls: 1,
    promptTokens,
    completionTokens,
    totalTokens,
    cachedTokens: n(usage.prompt_tokens_details?.cached_tokens),
    reported: true,
  };
}

export function addUsage(total: AiTokenUsage, usage: AiTokenUsage | null): AiTokenUsage {
  if (!usage) return { ...total, calls: total.calls + 1 };
  return {
    calls: total.calls + 1,
    promptTokens: total.promptTokens + usage.promptTokens,
    completionTokens: total.completionTokens + usage.completionTokens,
    totalTokens: total.totalTokens + usage.totalTokens,
    reported: total.reported || usage.reported,
  };
}

export function tokenLoggingEnabled() {
  const flag = (process.env.AI_TOKEN_LOG || "").trim().toLowerCase();
  if (["true", "1", "yes"].includes(flag)) return true;
  if (["false", "0", "no"].includes(flag)) return false;
  return process.env.NODE_ENV !== "production";
}

export function logTokenUsage(
  scope: string,
  model: string,
  step: number,
  usage: (AiTokenUsage & { cachedTokens?: number }) | null,
  totals: AiTokenUsage
) {
  if (!tokenLoggingEnabled()) return;
  const call = usage
    ? `prompt=${usage.promptTokens} completion=${usage.completionTokens} total=${usage.totalTokens}${usage.cachedTokens ? ` cached=${usage.cachedTokens}` : ""}`
    : "usage=not_returned_by_provider";
  console.log(
    `[AI tokens] ${scope} step=${step} model=${model} ${call} | request_total=${totals.totalTokens} calls=${totals.calls}`
  );
}