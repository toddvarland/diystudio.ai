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

const created = await req("/api/session", { method: "POST", body: JSON.stringify({ skill: "first-build" }) });
assert(created.status === 200, "session create failed");
const sessionId = created.data.state.sessionId;
assert(created.data.state.credits === 100, "expected 100 starting credits");

const blockedSafety = await req(`/api/session/${sessionId}/advance`, { method: "POST" });
assert(blockedSafety.data.ok === true, "preflight should advance");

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
  body: JSON.stringify({ topic: "led-current", depth: "practical" }),
});
assert(science.data.explanation.text.includes("Ohm"), "science depth failed");

const quiz = await req("/api/quiz");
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

const topup = await req("/api/credits/topup", {
  method: "POST",
  body: JSON.stringify({ sessionId }),
});
assert(topup.data.state.credits === 149, "top-up failed");

console.log("smoke ok", { sessionId, coach: health.data.coach, credits: topup.data.state.credits });
