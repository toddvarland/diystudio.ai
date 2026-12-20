const base = process.env.GUIDE_API || "http://127.0.0.1:8787";

async function req(path, init) {
  const response = await fetch(`${base}${path}`, {
    headers: { "Content-Type": "application/json", Origin: "http://localhost:4321" },
    ...init,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const models = await req("/api/guide/models");
assert(models.status === 200, "models endpoint failed");
assert(models.data.openaiConnected === false, "zero-key models endpoint must say OpenAI is not connected");
assert(models.data.anthropicConnected === false, "zero-key models endpoint must say Anthropic is not connected");
assert(models.data.models.some((item) => item.id === "claude-opus-5-5" && item.provider === "anthropic"), "curated model list missing Claude Opus");
assert(models.data.models.some((item) => item.id === "gpt-6.3-astra"), "curated model list missing gpt-6.3-astra");
assert(models.data.models.some((item) => item.id === "local"), "curated model list missing local");
assert(!JSON.stringify(models.data).includes("sk-"), "models endpoint must not expose an API key");

const health = await req("/health");
assert(health.status === 200 && health.data.ok, "health failed");
assert(health.data.coach === "mock", "expected mock coach with zero keys");

const intake = await req("/api/intake?project=lawnbreak");
assert(intake.data.project.title === "Lawnbreak", "lawnbreak intake missing");
assert(intake.data.questions.length === 3, "expected 3 intake questions");

const created = await req("/api/session", {
  method: "POST",
  body: JSON.stringify({ skill: "first-build", projectSlug: "esphome-midea-xye" }),
});
assert(created.status === 200, "session create failed");
const sessionId = created.data.state.sessionId;
assert(created.data.state.credits === 100, "expected 100 starting credits");
assert(created.data.state.phase === "intake", "session should start in intake");

const blockedIntake = await req(`/api/session/${sessionId}/advance`, { method: "POST" });
assert(blockedIntake.data.ok === false && blockedIntake.data.blocked === "intake", "intake must block workspace");

const afterIntake = await req(`/api/session/${sessionId}/intake`, {
  method: "POST",
  body: JSON.stringify({
    answers: {
      outcome: "Bench-test the ESP32 and RS-485 adapter first",
      readiness: "First electronics build",
      path: "Virtual dry-run first",
    },
  }),
});
assert(afterIntake.data.state.phase === "preflight", "midea intake should open preflight");

const blockedSafetyAdvance = await req(`/api/session/${sessionId}/advance`, { method: "POST" });
assert(blockedSafetyAdvance.data.ok === true, "preflight should advance");

const blockedGate = await req(`/api/session/${sessionId}/advance`, { method: "POST" });
assert(blockedGate.data.ok === false && blockedGate.data.blocked === "safety-gate", "safety gate must block");

await req(`/api/session/${sessionId}/gate`, {
  method: "POST",
  body: JSON.stringify({ gateId: "understand-hvac-mains" }),
});
await req(`/api/session/${sessionId}/gate`, {
  method: "POST",
  body: JSON.stringify({ gateId: "bench-usb-only" }),
});
const afterSafety = await req(`/api/session/${sessionId}/advance`, { method: "POST" });
assert(afterSafety.data.ok === true, "safety should advance after gates");

const coach = await req("/api/coach", {
  method: "POST",
  body: JSON.stringify({ sessionId, message: "What do I do first?", intent: "coach" }),
});
assert(coach.status === 200 && typeof coach.data.text === "string", "coach failed");
assert(coach.data.state.credits === 99, "coach should deduct 1 mock credit");

const science = await req("/api/science", {
  method: "POST",
  body: JSON.stringify({ topic: "led-current", depth: "practical", sessionId }),
});
assert(science.data.explanation.text.includes("Ohm"), "science depth failed");

const quiz = await req("/api/quiz?project=esphome-midea-xye");
assert(quiz.data.questions.length >= 3, "quiz missing");
const answer = await req("/api/quiz/answer", {
  method: "POST",
  body: JSON.stringify({
    sessionId,
    questionId: "q-resistor",
    answer: "To limit current so the LED and GPIO survive",
  }),
});
assert(answer.data.correct === true, "quiz grade failed");

const lawn = await req("/api/session", {
  method: "POST",
  body: JSON.stringify({ projectSlug: "lawnbreak" }),
});
const lawnId = lawn.data.state.sessionId;
await req(`/api/session/${lawnId}/intake`, {
  method: "POST",
  body: JSON.stringify({
    answers: {
      outcome: "Local Home Assistant control of the sprinkler",
      readiness: "First soldering project",
      path: "Build step-by-step",
    },
  }),
});
const lawnGate = await req(`/api/session/${lawnId}/advance`, { method: "POST" });
assert(lawnGate.data.blocked === "safety-gate", "lawnbreak safety gate must block");

const topup = await req("/api/credits/topup", {
  method: "POST",
  body: JSON.stringify({ sessionId }),
});
assert(topup.data.state.credits === 149, "top-up failed");

const blockedUrl = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({ slot: "esp32", mode: "url", url: "http://127.0.0.1/secret" }),
});
assert(blockedUrl.status === 400, "private URL must be rejected");

const urlIdentify = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({
    slot: "esp32",
    mode: "url",
    url: "https://example.com/esp32-s3-devkit",
    note: "3.3V ESP32-S3",
  }),
});
assert(urlIdentify.status === 200, "url identify failed");
assert(String(urlIdentify.data.name).includes("ESP32-S3"), "url identify missed ESP32-S3");
assert(urlIdentify.data.specs.pinCount === 19, "ESP32-S3 pinCount should be pins per side");
assert(!urlIdentify.data.warnings.some((warning) => String(warning).includes("longer than a 63-column")), "38-pin ESP32 should fit a 63-column breadboard");
assert(urlIdentify.data.source === "URL Metadata" || urlIdentify.data.source === "Local Heuristics", "zero-key URL source must stay local");

const photoIdentify = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({
    slot: "led",
    mode: "photo",
    filename: "green-led.jpg",
    note: "green LED",
    imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    imageHints: { avgR: 40, avgG: 180, avgB: 70, aspect: 1 },
  }),
});
assert(photoIdentify.status === 200, "photo identify failed");
assert(photoIdentify.data.source === "Local Heuristics", "zero-key photo must not claim a vision call");
assert(photoIdentify.data.modelUsed === "local", "zero-key photo must report modelUsed local");

const localPhoto = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({
    slot: "led",
    mode: "photo",
    model: "local",
    filename: "green-led.jpg",
    note: "green LED",
    imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  }),
});
assert(localPhoto.status === 200 && localPhoto.data.modelUsed === "local", "photo model local must stay local");

const localUrl = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({ slot: "esp32", mode: "url", model: "local", url: "https://example.com/esp32-s3-devkit", note: "3.3V ESP32-S3" }),
});
assert(localUrl.status === 200 && localUrl.data.modelUsed === "local", "URL model local must stay local");

const badModel = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({ slot: "led", mode: "url", model: "not-a-model", url: "https://example.com/led", note: "red LED" }),
});
assert(badModel.status === 400, "unknown model must be rejected");
assert(String(photoIdentify.data.message).includes("No vision API key"), "photo mode must say no vision key is set");
assert(photoIdentify.data.specs.ledColor === "green", "photo heuristics missed green LED");
assert(photoIdentify.data.source !== "OpenAI Vision", "zero-key photo must not be labeled OpenAI Vision");

const amazon = await req("/api/guide/identify-component", {
  method: "POST",
  body: JSON.stringify({
    slot: "esp32",
    mode: "url",
    url: "https://www.amazon.com/dp/B082Y19KV9",
  }),
});
assert(amazon.status === 200, "amazon identify failed");
assert(amazon.data.source !== "OpenAI Vision", "URL identify must not be labeled OpenAI Vision");
assert(amazon.data.slot === "max485", `HiLetgo RS485 module must identify as max485, got ${amazon.data.slot} ${amazon.data.name}`);
assert(amazon.data.slotMismatch === true, "RS485 module must flag the ESP32 slot mismatch");
assert(/rs-?485|max485|hiletgo/i.test(String(amazon.data.name)), "RS485 identify should name the transceiver");
assert(amazon.data.confidence !== "low" || amazon.data.name !== "Unidentified part", "Amazon lookup should identify the RS-485 module");

const replaced = await req(`/api/session/${sessionId}/event`, {
  method: "POST",
  body: JSON.stringify({
    event: { type: "replace-component", detail: { slot: "led" } },
    circuit: { placed: ["led"], wires: [], usbPowered: false, acMarkedLive: false },
    components: { led: { name: "green LED", specs: { ledColor: "green" } } },
  }),
});
assert(replaced.data.state.components.led.name === "green LED", "component override was not persisted");

const bothLocked = await req("/api/guide/make-circuit-work", {
  method: "POST",
  body: JSON.stringify({
    projectGoal: "esphome-midea-xye",
    components: {
      esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
      max485: { name: "TTL to RS485 UART Level Converter", userReplaced: true, specs: { logicVoltage: "5V" } },
      resistor: { name: "220 Ω", userReplaced: false, specs: { resistanceOhms: 220 } },
      led: { name: "LED", userReplaced: false, specs: { ledColor: "red" } },
    },
    layout: { esp32: { x: 0.1, z: 0.2, rot: 0 }, max485: { x: 0.3, z: 0.1, rot: 90 } },
    dualBoard: false,
    wires: [],
    placed: ["esp32", "max485"],
  }),
});
assert(bothLocked.status === 200, "make-circuit-work failed for locked replacements");
assert(bothLocked.data.source === "Local Circuit Guide" || bothLocked.data.source === "OpenAI AI Guide", "fix plan source missing");
assert(!bothLocked.data.replaceComponents.some((item) => item.slot === "esp32" || item.slot === "max485"), "user-replaced slots must never be returned in replaceComponents");
assert(bothLocked.data.preservedSlots.includes("esp32") && bothLocked.data.preservedSlots.includes("max485"), "locked slots must be preserved");
assert(bothLocked.data.addComponents.some((item) => item.id === "level-shifter"), "locked 3.3 V ESP32 and 5 V RS-485 need a level shifter");
assert(Array.isArray(bothLocked.data.wires) && bothLocked.data.wires.length > 0, "fix plan must return working wires");

const espOnly = await req("/api/guide/make-circuit-work", {
  method: "POST",
  body: JSON.stringify({
    components: {
      esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
      max485: { name: "MAX485", userReplaced: false, specs: { logicVoltage: "5V" } },
    },
  }),
});
assert(espOnly.status === 200, "make-circuit-work failed for ESP32-only replacement");
assert(!espOnly.data.replaceComponents.some((item) => item.slot === "esp32"), "replaced ESP32 must not be modified");
assert(espOnly.data.replaceComponents.some((item) => item.slot === "max485"), "untouched MAX485 may be replaced");

const removedParts = await req("/api/guide/make-circuit-work", {
  method: "POST",
  body: JSON.stringify({
    removed: ["led", "resistor"],
    placed: ["esp32", "max485"],
    components: {
      esp32: { name: "Huzzah32 Feather", userReplaced: true, specs: { logicVoltage: "3.3V" } },
      max485: { name: "MAX485", userReplaced: false, specs: { logicVoltage: "5V" } },
    },
  }),
});
assert(removedParts.status === 200, "make-circuit-work failed for removed parts");
assert(!removedParts.data.wires.some((wire) => /^(led|res)\./.test(wire.from) || /^(led|res)\./.test(wire.to)), "removed LED and resistor must not appear in fix wires");

const localFix = await req("/api/guide/make-circuit-work", {
  method: "POST",
  body: JSON.stringify({ model: "local", components: { esp32: { name: "ESP32", userReplaced: false } } }),
});
assert(localFix.status === 200 && localFix.data.modelUsed === "local", "make-circuit-work model local must report modelUsed local");
assert(localFix.data.source === "Local Circuit Guide", "make-circuit-work model local must use the local guide");

const claudeFix = await req("/api/guide/make-circuit-work", {
  method: "POST",
  body: JSON.stringify({ model: "claude-opus-5-5", components: { esp32: { name: "ESP32", userReplaced: false } } }),
});
assert(claudeFix.status === 200 && claudeFix.data.modelUsed === "local", "claude model without ANTHROPIC_API_KEY must fall back locally");
assert(String(claudeFix.data.summary).includes("ANTHROPIC_API_KEY"), "claude fallback must say ANTHROPIC_API_KEY is not configured");

const coachLocal = await req("/api/coach", {
  method: "POST",
  body: JSON.stringify({ sessionId, message: "What pin drives the LED?", intent: "coach", model: "local" }),
});
assert(coachLocal.status === 200 && coachLocal.data.modelUsed === "local", "coach model local must report modelUsed local");

console.log("smoke ok", { sessionId, coach: health.data.coach, credits: topup.data.state.credits });
