import { API_BASE } from "./api";

export type ModelSection = "guide" | "identifyUrl" | "identifyPhoto" | "makeCircuitWork";

export interface ModelConfig {
  guide: string;
  identifyUrl: string;
  identifyPhoto: string;
  makeCircuitWork: string;
}

export interface ModelCatalog {
  defaultModel: string;
  openaiConnected: boolean;
  provider: string;
  models: Array<{ id: string; label: string }>;
  defaults: ModelConfig;
}

const STORAGE_KEY = "diystudio-guide-models";

export const FALLBACK_MODELS = [
  { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (Flagship reasoning & vision)" },
  { id: "gpt-6.1-terra", label: "GPT-6.1 Terra (High capability)" },
  { id: "gpt-6.1-sol", label: "GPT-6.1 Sol (Fast flagship)" },
  { id: "gpt-5.5", label: "GPT-5.5 (Balanced reasoning & vision)" },
  { id: "gpt-5.4-mini", label: "GPT-5.4 Mini (Fast & low-cost)" },
  { id: "gpt-4.1", label: "GPT-4.1 (Fast non-reasoning)" },
  { id: "gpt-4o-mini", label: "GPT-4o Mini (Ultra-low-cost)" },
  { id: "local", label: "Local / Offline ($0)" },
];

export function readModelConfig(): ModelConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ModelConfig) : null;
  } catch {
    return null;
  }
}

export function writeModelConfig(config: ModelConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  window.dispatchEvent(new CustomEvent("diystudio:models", { detail: config }));
}

export function modelFor(section: ModelSection): string | undefined {
  return readModelConfig()?.[section];
}

export async function loadModelCatalog(): Promise<ModelCatalog> {
  const response = await fetch(`${API_BASE}/api/guide/models`);
  if (!response.ok) throw new Error("models unavailable");
  return (await response.json()) as ModelCatalog;
}
