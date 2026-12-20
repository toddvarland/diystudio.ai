import {
  acceptGuidedPlan,
  availableBenchPins,
  benchDesignPayload,
  FIRST_PRINCIPLES_PROMPT,
  guardFixPlan,
  localFixPlan,
  makeCircuitWork,
  userReplacedSlots,
} from "../src/makeCircuit.ts";
import type { Env } from "../src/types.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const bothReplaced = localFixPlan({
  projectGoal: "ESPHome Midea XYE",
  components: {
    esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
    max485: { name: "TTL to RS485 UART Level Converter", userReplaced: true, specs: { logicVoltage: "5V" } },
  },
});
assert(bothReplaced.source === "Local Circuit Guide", "offline plan must use the local guide");
assert(bothReplaced.replaceComponents.length === 0, "user-replaced slots must not be replaced");
assert(bothReplaced.preservedSlots.includes("esp32") && bothReplaced.preservedSlots.includes("max485"), "both replaced slots must be preserved");
assert(bothReplaced.addComponents.some((item) => item.id === "level-shifter"), "locked 3.3 V and 5 V parts need a level shifter");
assert(bothReplaced.wires.some((wire) => wire.from === "shift.hv1" || wire.to === "shift.hv1"), "shifted UART must use the helper pins");

const onlyEsp = localFixPlan({
  components: {
    esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
    max485: { name: "MAX485", userReplaced: false, specs: { logicVoltage: "5V" } },
  },
});
assert(!onlyEsp.replaceComponents.some((item) => item.slot === "esp32"), "replaced ESP32 must stay out of replaceComponents");
assert(onlyEsp.replaceComponents.some((item) => item.slot === "max485" && item.name.includes("MAX3485")), "untouched 5 V MAX485 can become MAX3485");
assert(onlyEsp.preservedSlots.includes("esp32"), "replaced ESP32 must be listed as preserved");

const stripped = guardFixPlan(
  {
    summary: "bad plan",
    designRationale: [],
    safetyNotes: [],
    preservedSlots: [],
    addComponents: [],
    replaceComponents: [
      { slot: "esp32", name: "Other ESP32", reason: "no", specs: {} },
      { slot: "led", name: "green LED", reason: "ok", specs: { ledColor: "green" } },
    ],
    optionalSwaps: [],
    wires: [],
    source: "OpenAI AI Guide",
    modelUsed: "gpt-6.3-astra",
  },
  { esp32: { name: "Huzzah32 Feather", userReplaced: true } },
);
assert(!stripped.replaceComponents.some((item) => item.slot === "esp32"), "guardrail must drop a replacement of a user-replaced slot");
assert(stripped.replaceComponents.some((item) => item.slot === "led"), "unlocked slots may still be replaced");
assert(stripped.optionalSwaps.some((item) => item.slot === "esp32"), "a locked replacement must become an optional swap suggestion");
assert(userReplacedSlots({ esp32: { userReplaced: true } }).includes("esp32"), "userReplaced flag must lock the slot");

const withoutLed = localFixPlan({
  removed: ["led", "resistor"],
  components: {
    esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
  },
});
assert(!withoutLed.wires.some((wire) => wire.from.startsWith("led") || wire.to.startsWith("led") || wire.from.startsWith("res") || wire.to.startsWith("res")), "removed LED and resistor pins must not be wired");
assert(!withoutLed.replaceComponents.some((item) => item.slot === "resistor"), "a removed resistor must not be replaced");

const placedBench = {
  projectGoal: "ESPHome Midea XYE",
  components: {
    esp32: { name: "HUZZAH32", userReplaced: true, specs: { logicVoltage: "3.3V" } },
    max485: { name: "HW-519 auto-direction", userReplaced: true, specs: { logicVoltage: "3.3V", autoDirection: true } },
    resistor: { name: "220 Ω", userReplaced: false, specs: { resistanceOhms: 220 } },
    led: { name: "LED", userReplaced: false, specs: { ledColor: "red" } },
  },
  placed: ["esp32", "max485"],
  removed: ["led", "resistor"],
  wires: [],
  layout: {},
  dualBoard: false,
  acMarkedLive: false,
};
const payload = benchDesignPayload(placedBench);
assert(!("localPlan" in payload), "AI payload must not include localPlan");
assert(Array.isArray(payload.removed) && payload.removed.includes("led") && payload.removed.includes("resistor"), "AI payload must pass removed parts");
assert(!payload.components.led && !payload.components.resistor, "removed parts must be omitted from components");
assert(payload.availablePins.some((pin) => pin.id === "hvac.5v") && payload.availablePins.some((pin) => pin.id === "hvac.e"), "CN403 must expose 5V and E");
assert(payload.availablePins.some((pin) => pin.id === "rail.pos") && payload.availablePins.some((pin) => pin.id === "rail.neg"), "breadboard rails must be available");
assert(payload.availablePins.some((pin) => pin.id === "max.di" && pin.label === "TXD"), "auto-direction modules must expose TXD");
assert(!payload.availablePins.some((pin) => pin.id === "max.de" || pin.id === "led.anode" || pin.id === "res.a"), "removed or unused starter pins must stay out of availablePins");
assert(!FIRST_PRINCIPLES_PROMPT.includes("localPlan"), "first-principles prompt must not mention localPlan");

const guidedEmpty = acceptGuidedPlan(
  {
    summary: "Power HUZZAH32 from CN403 through the rails and talk XYE with the auto-direction module.",
    designRationale: ["3.3 V auto-direction needs no level shifter.", "LED loop is unused for this goal."],
    safetyNotes: ["Do not plug USB in while CN403 5 V is feeding VIN."],
    addComponents: [],
    replaceComponents: [],
    optionalSwaps: [],
    wires: [
      { from: "hvac.5v", to: "rail.pos" },
      { from: "rail.pos", to: "esp32.vin" },
      { from: "hvac.e", to: "rail.neg" },
      { from: "rail.neg", to: "esp32.gnd" },
      { from: "esp32.3v3", to: "max.vcc" },
      { from: "esp32.gnd", to: "max.gnd" },
      { from: "esp32.gpio17", to: "max.txd" },
      { from: "esp32.gpio16", to: "max.rxd" },
      { from: "max.a", to: "hvac.x" },
      { from: "max.b", to: "hvac.y" },
    ],
  },
  placedBench,
  "gpt-6.3-astra",
  "OpenAI AI Guide",
);
assert(guidedEmpty.addComponents.length === 0, "an empty LLM addComponents list must stay empty");
assert(guidedEmpty.wires.some((wire) => wire.from === "esp32.gpio17" && wire.to === "max.di"), "TXD aliases must map to max.di");
assert(!guidedEmpty.wires.some((wire) => wire.from.startsWith("led") || wire.to.startsWith("res")), "removed starter parts must not be wired");
assert(guidedEmpty.designRationale.length === 2, "design rationale must be kept");

const fewerHelpers = acceptGuidedPlan(
  {
    summary: "Add only the bulk capacitor.",
    addComponents: [{ id: "cap-1000u", name: "1000 µF 16 V Bulk Capacitor", kind: "bulk-cap", reason: "Holds VIN up through Wi-Fi spikes.", pins: [] }],
    replaceComponents: [],
    wires: [
      { from: "hvac.5v", to: "rail.pos" },
      { from: "rail.pos", to: "cap1000.pos" },
      { from: "rail.neg", to: "cap1000.neg" },
    ],
  },
  placedBench,
  "gpt-6.3-astra",
  "OpenAI AI Guide",
);
assert(fewerHelpers.addComponents.length === 1 && fewerHelpers.addComponents[0].id === "cap-1000u", "the LLM helper list must be honored exactly");
assert(fewerHelpers.addComponents[0].pins.length === 2, "known bulk-cap helpers must receive breadboard pins");
assert(!fewerHelpers.addComponents.some((item) => item.id === "level-shifter" || item.id === "cap-100n"), "local helpers must not be forced back in");

const autoPins = availableBenchPins({
  components: { max485: { name: "HW-519", specs: { autoDirection: true } } },
  placed: ["max485"],
});
assert(autoPins.some((pin) => pin.label === "RXD") && !autoPins.some((pin) => pin.id === "max.re"), "auto-direction pin list must drop DE/RE");

const originalFetch = globalThis.fetch;
const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
  seen.push({ url, body });
  const plan = {
    summary: "Use the placed HUZZAH32 and HW-519 with rail power.",
    designRationale: ["Start from the placed parts."],
    safetyNotes: ["Observe capacitor polarity."],
    addComponents: [],
    replaceComponents: [],
    optionalSwaps: [],
    wires: [
      { from: "hvac.5v", to: "rail.pos" },
      { from: "rail.neg", to: "esp32.gnd" },
    ],
  };
  if (url.includes("anthropic") || url.includes("/v1/messages")) {
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(plan) }] }), { status: 200 });
  }
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] }), { status: 200 });
}) as typeof fetch;

try {
  const openaiEnv = { OPENAI_API_KEY: "test-key" } as Env;
  const openaiPlan = await makeCircuitWork(openaiEnv, { ...placedBench, model: "gpt-6.3-astra" });
  const openaiCall = seen.find((item) => item.url.includes("openai.com"));
  assert(openaiCall, "OpenAI makeCircuitWork must call the Chat Completions API");
  const openaiUser = JSON.parse(String((openaiCall?.body.messages as Array<{ content: string }>)[1]?.content ?? "{}")) as Record<string, unknown>;
  assert(!("localPlan" in openaiUser), "openAiFixPlan must not send localPlan");
  assert(Array.isArray(openaiUser.removed) && (openaiUser.removed as string[]).includes("led"), "openAiFixPlan must send removed parts");
  assert(openaiPlan.addComponents.length === 0, "openAiFixPlan must honor an empty addComponents list");
  assert(openaiPlan.modelUsed === "gpt-6.3-astra", "openAiFixPlan must report the chosen model");

  const anthropicEnv = { ANTHROPIC_API_KEY: "test-key" } as Env;
  const anthropicPlan = await makeCircuitWork(anthropicEnv, { ...placedBench, model: "claude-opus-5-5" });
  const anthropicCall = seen.find((item) => item.url.includes("anthropic.com"));
  assert(anthropicCall, "Anthropic makeCircuitWork must call the Messages API");
  const anthropicUser = JSON.parse(String(((anthropicCall?.body.messages as Array<{ content: string }>)[0]?.content) ?? "{}")) as Record<string, unknown>;
  assert(!("localPlan" in anthropicUser), "anthropicFixPlan must not send localPlan");
  assert(Array.isArray(anthropicUser.removed) && (anthropicUser.removed as string[]).includes("resistor"), "anthropicFixPlan must send removed parts");
  assert(anthropicPlan.addComponents.length === 0, "anthropicFixPlan must honor an empty addComponents list");
} finally {
  globalThis.fetch = originalFetch;
}

console.log("make circuit unit ok");
