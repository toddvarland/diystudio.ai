import type { Env } from "./types.ts";

export const CURATED_MODELS = [
  { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (Flagship reasoning & vision)", provider: "openai" },
  { id: "gpt-6.1-terra", label: "GPT-6.1 Terra (High capability)", provider: "openai" },
  { id: "gpt-6.1-sol", label: "GPT-6.1 Sol (Fast flagship)", provider: "openai" },
  { id: "gpt-5.5", label: "GPT-5.5 (Balanced reasoning & vision)", provider: "openai" },
  { id: "gpt-5.4-mini", label: "GPT-5.4 Mini (Fast & low-cost)", provider: "openai" },
  { id: "gpt-4.1", label: "GPT-4.1 (Fast non-reasoning)", provider: "openai" },
  { id: "gpt-4o-mini", label: "GPT-4o Mini (Ultra-low-cost)", provider: "openai" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2 (Flagship reasoning & vision)", provider: "anthropic" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (Agentic coding & knowledge work)", provider: "anthropic" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (Fast & smart)", provider: "anthropic" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (Fastest & lowest cost)", provider: "anthropic" },
  { id: "local", label: "Local / Offline ($0)", provider: "local" },
] as const;

export type ModelProvider = "openai" | "anthropic" | "local";
export type ModelSection = "guide" | "identifyUrl" | "identifyPhoto" | "makeCircuitWork";

const SECTION_FALLBACK: Record<ModelSection, string> = {
  guide: "gpt-6.1-terra",
  identifyUrl: "gpt-4.1",
  identifyPhoto: "gpt-4o-mini",
  makeCircuitWork: "gpt-4o-mini",
};

export function providerFor(model: string): ModelProvider {
  if (model === "local") return "local";
  if (model.startsWith("claude-")) return "anthropic";
  return "openai";
}

export function defaultModel(env: Env, section: ModelSection): string {
  return env.LLM_MODEL || SECTION_FALLBACK[section];
}

export function resolveModel(
  env: Env,
  section: ModelSection,
  requested: unknown,
): { model: string; local: boolean; provider: ModelProvider; note: string } {
  const model = requested == null || requested === "" ? defaultModel(env, section) : String(requested);
  if (model !== "local" && !CURATED_MODELS.some((item) => item.id === model) && requested != null && requested !== "") {
    throw new Error(`unsupported model: ${model}`);
  }
  const provider = providerFor(model);
  if (provider === "local") return { model: "local", local: true, provider, note: "" };
  if (provider === "anthropic" && !env.ANTHROPIC_API_KEY) {
    return {
      model,
      local: true,
      provider,
      note: "ANTHROPIC_API_KEY is not configured yet, so this request stayed on the local guide.",
    };
  }
  if (provider === "openai" && !env.OPENAI_API_KEY) {
    return {
      model,
      local: true,
      provider,
      note: "OPENAI_API_KEY is not configured yet, so this request stayed on the local guide.",
    };
  }
  return { model, local: false, provider, note: "" };
}

export function modelsPayload(env: Env) {
  return {
    defaultModel: env.LLM_MODEL || "gpt-4o-mini",
    openaiConnected: Boolean(env.OPENAI_API_KEY),
    anthropicConnected: Boolean(env.ANTHROPIC_API_KEY),
    provider: env.OPENAI_API_KEY ? "openai" : env.ANTHROPIC_API_KEY ? "anthropic" : "local",
    models: CURATED_MODELS,
    defaults: {
      guide: defaultModel(env, "guide"),
      identifyUrl: defaultModel(env, "identifyUrl"),
      identifyPhoto: defaultModel(env, "identifyPhoto"),
      makeCircuitWork: defaultModel(env, "makeCircuitWork"),
    },
  };
}

export function extractJsonObject(raw: string): string | null {
  const unfenced = raw.replace(/```(?:json)?/gi, "").replace(/```/g, "");
  return unfenced.match(/\{[\s\S]*\}/)?.[0] ?? null;
}

export function anthropicText(data: { content?: Array<{ type?: string; text?: string }> }): string {
  return (data.content ?? [])
    .filter((block) => block.type === "text" || block.text)
    .map((block) => block.text ?? "")
    .join("\n");
}
