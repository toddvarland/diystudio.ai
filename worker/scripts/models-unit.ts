import { resolveModel } from "../src/models.ts";
import type { Env } from "../src/types.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const offline = { OPENAI_API_KEY: undefined } as Env;
const online = { OPENAI_API_KEY: "test-key", LLM_MODEL: "gpt-6.1-terra" } as Env;

assert(resolveModel(offline, "guide", "local").local, "local must force the offline path");
assert(resolveModel(online, "makeCircuitWork", "gpt-6.3-astra").model === "gpt-6.3-astra", "explicit model override must be kept");
assert(resolveModel(online, "identifyPhoto", "gpt-5.4-mini").model === "gpt-5.4-mini", "photo override must be kept");
assert(resolveModel(online, "guide", undefined).model === "gpt-6.1-terra", "omitted model must use LLM_MODEL");
assert(resolveModel(offline, "identifyUrl", "gpt-4.1").local, "without a key the requested model still falls back locally");

let rejected = false;
try {
  resolveModel(online, "guide", "not-a-model");
} catch {
  rejected = true;
}
assert(rejected, "unknown models must be rejected");

console.log("models unit ok");
