import { extractJsonObject, modelsPayload, resolveModel } from "../src/models.ts";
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
const claudeOnly = { ANTHROPIC_API_KEY: "anthropic-key" } as Env;
assert(resolveModel(claudeOnly, "makeCircuitWork", "claude-opus-5-5").provider === "anthropic", "claude model must route to Anthropic");
assert(!resolveModel(claudeOnly, "makeCircuitWork", "claude-opus-5-5").local, "claude model with a key must not stay local");
assert(resolveModel(offline, "guide", "claude-sonnet-5-5").local, "claude model without ANTHROPIC_API_KEY must fall back locally");
assert(resolveModel(offline, "guide", "claude-sonnet-5-5").note.includes("ANTHROPIC_API_KEY"), "missing Anthropic key must be named in the fallback note");
const bridged = { ANTHROPIC_BRIDGE_URL: "http://127.0.0.1:8788" } as Env;
assert(!resolveModel(bridged, "guide", "claude-opus-5-5").local, "ant CLI bridge must count as an Anthropic connection");
assert(modelsPayload(bridged).anthropicConnected === true, "bridge URL must set anthropicConnected");
assert(modelsPayload(bridged).anthropicMode === "ant-cli", "bridge URL must report anthropicMode ant-cli");
assert(modelsPayload(offline).anthropicConnected === false && modelsPayload(offline).openaiConnected === false, "models payload must report both providers");
assert(modelsPayload(claudeOnly).anthropicConnected === true, "Anthropic connection must be reported without the key");
assert(!JSON.stringify(modelsPayload(claudeOnly)).includes("anthropic-key"), "models payload must not include the Anthropic key");
assert(extractJsonObject("```json\n{\"slot\":\"led\"}\n```") === "{\"slot\":\"led\"}", "fenced Claude JSON must parse");
assert(extractJsonObject("Here is the part:\n{\"name\":\"LED\"}")?.includes("LED"), "Claude text around JSON must still yield the object");

let rejected = false;
try {
  resolveModel(online, "guide", "not-a-model");
} catch {
  rejected = true;
}
assert(rejected, "unknown models must be rejected");

console.log("models unit ok");
