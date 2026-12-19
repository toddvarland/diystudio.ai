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

console.log("smoke ok", { sessionId, coach: health.data.coach, credits: topup.data.state.credits });
