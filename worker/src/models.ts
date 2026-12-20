import type { Env } from "./types.ts";

export const CURATED_MODELS = [
  { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (Flagship reasoning & vision)" },
  { id: "gpt-6.1-terra", label: "GPT-6.1 Terra (High capability)" },
  { id: "gpt-6.1-sol", label: "GPT-6.1 Sol (Fast flagship)" },
  { id: "gpt-5.5", label: "GPT-5.5 (Balanced reasoning & vision)" },
  { id: "gpt-5.4-mini", label: "GPT-5.4 Mini (Fast & low-cost)" },
  { id: "gpt-4.1", label: "GPT-4.1 (Fast non-reasoning)" },
  { id: "gpt-4o-mini", label: "GPT-4o Mini (Ultra-low-cost)" },
  { id: "local", label: "Local / Offline ($0)" },
] as const;

export type ModelSection = "guide" | "identifyUrl" | "identifyPhoto" | "makeCircuitWork";

const SECTION_FALLBACK: Record<ModelSection, string> = {
  guide: "gpt-6.1-terra",
  identifyUrl: "gpt-4.1",
  identifyPhoto: "gpt-4o-mini",
  makeCircuitWork: "gpt-4o-mini",
};

export function defaultModel(env: Env, section: ModelSection): string {
  return env.LLM_MODEL || SECTION_FALLBACK[section];
}

export function resolveModel(env: Env, section: ModelSection, requested: unknown): { model: string; local: boolean } {
  if (requested == null || requested === "") {
    const model = defaultModel(env, section);
    return { model, local: model === "local" || !env.OPENAI_API_KEY };
  }
  const model = String(requested);
  if (model !== "local" && !CURATED_MODELS.some((item) => item.id === model)) {
    throw new Error(`unsupported model: ${model}`);
  }
  if (model === "local" || !env.OPENAI_API_KEY) return { model: model === "local" ? "local" : model, local: true };
  return { model, local: false };
}

export function modelsPayload(env: Env) {
  return {
    defaultModel: env.LLM_MODEL || "gpt-4o-mini",
    openaiConnected: Boolean(env.OPENAI_API_KEY),
    provider: env.OPENAI_API_KEY ? "openai" : "local",
    models: CURATED_MODELS,
    defaults: {
      guide: defaultModel(env, "guide"),
      identifyUrl: defaultModel(env, "identifyUrl"),
      identifyPhoto: defaultModel(env, "identifyPhoto"),
      makeCircuitWork: defaultModel(env, "makeCircuitWork"),
    },
  };
}
