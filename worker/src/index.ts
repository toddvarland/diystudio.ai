import {
  appendLedger,
  confirmGate,
  confirmedGates,
  createSession,
  ensureSchema,
  getMastery,
  getSession,
  ledgerBalance,
  listLedger,
  recordEvent,
  saveMastery,
  saveQuizAttempt,
  saveState,
} from "./db";
import { evaluateCircuit, stepCircuitReady } from "./circuit";
import { coachCost, coachMode, liveCoach, mockCoach, mockStream } from "./coach";
import { identifyComponent } from "./identify";
import { modelsPayload, resolveModel } from "./models";
import { makeCircuitWork, type MakeCircuitRequest } from "./makeCircuit";
import { renderWireViz } from "./wireviz";
import { simulateSpice } from "./spice";
import { allGateIds, CATALOG, pathStartStep, resolveProject } from "./catalog";
import { nextStepId, stepById } from "./project";
import { grade } from "./quiz";
import type { Depth, Env, GameEvent, GameState, Phase } from "./types";
import type { CircuitState } from "./types";

const ALLOWED_ORIGINS = [
  "http://localhost:4321",
  "http://127.0.0.1:4321",
  "http://localhost:4322",
  "http://127.0.0.1:4322",
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }), request);
    try {
      await ensureSchema(env.DB);
      const url = new URL(request.url);
      const response = await route(request, env, url);
      return cors(response, request);
    } catch (error) {
      const message = error instanceof Error ? error.message : "worker error";
      return cors(json({ error: message }, 500), request);
    }
  },
};

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname === "/" || url.pathname === "/health") {
    return json({
      ok: true,
      service: "diystudio-guide-api",
      coach: coachMode(env),
      persistence: "local-d1",
    });
  }

  if (url.pathname === "/api/projects" && request.method === "GET") {
    return json({
      projects: Object.values(CATALOG).map((project) => ({
        slug: project.slug,
        title: project.title,
        summary: project.summary,
        hardware: project.hardware,
        tags: project.tags,
        hasBenchSimulator: project.hasBenchSimulator,
      })),
    });
  }

  if (url.pathname === "/api/intake" && request.method === "GET") {
    const project = resolveProject(url.searchParams.get("project"));
    return json({
      project: {
        slug: project.slug,
        title: project.title,
        summary: project.summary,
        hardware: project.hardware,
        tags: project.tags,
        maker: project.maker,
        sourceUrl: project.sourceUrl,
        hasBenchSimulator: project.hasBenchSimulator,
      },
      greeting: project.greeting,
      questions: project.questions,
      coach: coachMode(env),
    });
  }

  if (url.pathname === "/api/guide/models" && request.method === "GET") {
    return json(modelsPayload(env));
  }

  if (url.pathname === "/api/guide/identify-component" && request.method === "POST") {
    const body = await readJson(request);
    try {
      return json(await identifyComponent(env, body));
    } catch (error) {
      const message = error instanceof Error ? error.message : "identify failed";
      return json({ error: message }, 400);
    }
  }

  if (url.pathname === "/api/guide/spice" && request.method === "POST") {
    const body = await readJson(request);
    const netlist = typeof body.netlist === "string" ? body.netlist : "";
    if (!netlist.trim()) return json({ error: "netlist is required" }, 400);
    return json(await simulateSpice(env, netlist));
  }

  if (url.pathname === "/api/guide/wireviz" && request.method === "POST") {
    const body = await readJson(request);
    const yaml = typeof body.yaml === "string" ? body.yaml : "";
    if (!yaml.trim()) return json({ error: "yaml is required" }, 400);
    return json(await renderWireViz(env, yaml));
  }

  if (url.pathname === "/api/guide/make-circuit-work" && request.method === "POST") {
    const body = (await readJson(request)) as MakeCircuitRequest;
    try {
      return json(await makeCircuitWork(env, body));
    } catch (error) {
      const message = error instanceof Error ? error.message : "make circuit work failed";
      return json({ error: message }, 400);
    }
  }

  if (url.pathname === "/api/session" && request.method === "POST") {
    const body = await readJson(request);
    const project = resolveProject(typeof body.projectSlug === "string" ? body.projectSlug : null);
    const state = await createSession(
      env.DB,
      typeof body.skill === "string" ? body.skill : "first-build",
      project.slug,
    );
    return json({ state, steps: project.steps, gates: project.gates, project, coach: coachMode(env) });
  }

  const sessionMatch = url.pathname.match(/^\/api\/session\/([^/]+)(.*)$/);
  if (sessionMatch) {
    const sessionId = sessionMatch[1];
    const rest = sessionMatch[2] || "";
    const row = await getSession(env.DB, sessionId);
    if (!row) return json({ error: "session not found" }, 404);
    const state = await hydrate(env.DB, row.game_state, sessionId);

    if (rest === "" && request.method === "GET") {
      const project = resolveProject(state.projectSlug);
      return json({
        state,
        steps: project.steps,
        gates: project.gates,
        project,
        ledger: await listLedger(env.DB, sessionId),
        mastery: await getMastery(env.DB, sessionId),
        coach: coachMode(env),
      });
    }

    if (rest === "/intake" && request.method === "POST") {
      const body = await readJson(request);
      const answers = (body.answers ?? {}) as Record<string, string>;
      const project = resolveProject(state.projectSlug);
      state.intake = {
        outcome: String(answers.outcome ?? ""),
        readiness: String(answers.readiness ?? ""),
        path: String(answers.path ?? ""),
      };
      if (!state.intake.outcome || !state.intake.readiness || !state.intake.path) {
        return json({ error: "answer all three intake questions", state }, 400);
      }
      state.skill = state.intake.readiness;
      state.scienceUnlocked = state.intake.path.toLowerCase().includes("science");
      const startId = pathStartStep(project, state.intake.path);
      const start = stepById(startId, project.steps);
      state.stepId = start.id;
      state.phase = start.phase;
      await saveState(env.DB, state);
      await recordEvent(env.DB, sessionId, "intake-complete", state.intake);
      return json({ state, steps: project.steps, gates: project.gates, project });
    }

    if (rest === "/event" && request.method === "POST") {
      const body = await readJson(request);
      return json(await applyEvent(env.DB, state, body));
    }

    if (rest === "/gate" && request.method === "POST") {
      const body = await readJson(request);
      const gateId = String(body.gateId ?? "");
      if (!allGateIds().includes(gateId)) {
        return json({ error: "unknown gate" }, 400);
      }
      await confirmGate(env.DB, sessionId, gateId);
      state.confirmedGates = await confirmedGates(env.DB, sessionId);
      await saveState(env.DB, state);
      await recordEvent(env.DB, sessionId, "gate-confirmed", { gateId });
      return json({ state });
    }

    if (rest === "/advance" && request.method === "POST") {
      return json(await advance(env.DB, state));
    }

    if (rest === "/phase" && request.method === "POST") {
      const body = await readJson(request);
      const phase = String(body.phase ?? "") as Phase;
      if (!["science", "quiz", "wrapup", "complete"].includes(phase)) {
        return json({ error: "unsupported phase" }, 400);
      }
      if (
        !state.scienceUnlocked &&
        !["complete", "science", "quiz", "wrapup"].includes(state.phase) &&
        state.stepId !== "complete"
      ) {
        return json({ error: "finish the guided workspace before science or quiz", state }, 409);
      }
      state.phase = phase;
      await saveState(env.DB, state);
      await recordEvent(env.DB, sessionId, "phase", { phase });
      return json({ state });
    }
  }

  if (url.pathname === "/api/coach" && request.method === "POST") {
    return coachTurn(request, env);
  }

  if (url.pathname === "/api/science" && request.method === "POST") {
    const body = await readJson(request);
    const project = await projectFromBody(env.DB, body);
    const topics = project.science;
    const topic = String(body.topic ?? Object.keys(topics)[0] ?? "led-current");
    const depth = (["plain", "practical", "deep"].includes(String(body.depth)) ? body.depth : "plain") as Depth;
    const entry = topics[topic] ?? Object.values(topics)[0];
    return json({
      topics: Object.entries(topics).map(([id, value]) => ({ id, title: value.title })),
      explanation: { topic, title: entry.title, prediction: entry.prediction, hint: entry.hint, depth, text: entry[depth] },
      freeCore: depth === "plain",
    });
  }

  if (url.pathname === "/api/quiz" && request.method === "GET") {
    const project = resolveProject(url.searchParams.get("project"));
    return json({
      questions: project.quiz.map(({ answer, accept, ...rest }) => rest),
    });
  }

  if (url.pathname === "/api/quiz/answer" && request.method === "POST") {
    const body = await readJson(request);
    const sessionId = String(body.sessionId ?? "");
    const sessionRow = await getSession(env.DB, String(body.sessionId ?? ""));
    const quizProject = resolveProject(sessionRow ? (JSON.parse(sessionRow.game_state) as GameState).projectSlug : null);
    const question = quizProject.quiz.find((item) => item.id === body.questionId);
    if (!question) return json({ error: "unknown question" }, 400);
    const row = await getSession(env.DB, sessionId);
    if (!row) return json({ error: "session not found" }, 404);
    const correct = grade(question, String(body.answer ?? ""));
    await saveQuizAttempt(env.DB, sessionId, question.id, String(body.answer ?? ""), correct);
    return json({
      correct,
      hint: correct ? null : question.hint,
      explain: question.explain,
      expected: correct ? question.answer : null,
    });
  }

  if (url.pathname === "/api/quiz/complete" && request.method === "POST") {
    const body = await readJson(request);
    const sessionId = String(body.sessionId ?? "");
    const score = Number(body.score ?? 0);
    const total = Number(body.total ?? 5);
    await saveMastery(env.DB, sessionId, score, total);
    await recordEvent(env.DB, sessionId, "quiz-complete", { score, total });
    return json({ mastery: await getMastery(env.DB, sessionId) });
  }

  if (url.pathname === "/api/credits/topup" && request.method === "POST") {
    const body = await readJson(request);
    const sessionId = String(body.sessionId ?? "");
    const row = await getSession(env.DB, sessionId);
    if (!row) return json({ error: "session not found" }, 404);
    const state = await hydrate(env.DB, row.game_state, sessionId);
    const amount = 50;
    const balance = (await ledgerBalance(env.DB, sessionId)) + amount;
    await appendLedger(env.DB, sessionId, "topup", amount, balance, "mock local top-up");
    state.credits = balance;
    await saveState(env.DB, state);
    return json({ state, ledger: await listLedger(env.DB, sessionId) });
  }

  return json({ error: "not found" }, 404);
}

async function coachTurn(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const sessionId = String(body.sessionId ?? "");
  const row = await getSession(env.DB, sessionId);
  if (!row) return json({ error: "session not found" }, 404);
  const state = await hydrate(env.DB, row.game_state, sessionId);
  let chosen;
  try {
    chosen = resolveModel(env, "guide", body.model);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unsupported model";
    return json({ error: message }, 400);
  }
  const mode = chosen.local ? "mock" : chosen.provider === "anthropic" ? "anthropic" : "openai";
  const modelUsed = chosen.local ? "local" : chosen.model;
  const cost = coachCost(mode);
  const balance = await ledgerBalance(env.DB, sessionId);
  if (balance < cost) {
    return json(
      {
        error: "not enough credits",
        state,
        safetyStillAvailable: true,
      },
      402,
    );
  }

  const nextBalance = balance - cost;
  await appendLedger(env.DB, sessionId, "deduct", -cost, nextBalance, `${mode} coach turn`);
  state.credits = nextBalance;
  await saveState(env.DB, state);

  const intent = String(body.intent ?? "coach");
  const userText = String(body.message ?? "");
  await recordEvent(env.DB, sessionId, "coach", { intent, mode, cost });

  const wantsSse = (request.headers.get("Accept") || "").includes("text/event-stream") || body.stream === true;
  if (mode === "mock") {
    const text = `${mockCoach(state, userText, intent)}${chosen.note ? ` ${chosen.note}` : ""}`;
    if (!wantsSse) return json({ text, state, mode, cost, modelUsed, note: chosen.note || undefined });
    return new Response(mockStream(text, modelUsed), {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" },
    });
  }

  try {
    const stream = await liveCoach(env, mode, state, userText, intent, chosen.model);
    if (!wantsSse) {
      const text = await readStreamText(stream);
      return json({ text, state, mode, cost, modelUsed });
    }
    return new Response(withModelMeta(stream, modelUsed), {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" },
    });
  } catch (error) {
    const refundBalance = nextBalance + cost;
    await appendLedger(env.DB, sessionId, "refund", cost, refundBalance, "live coach failed");
    state.credits = refundBalance;
    await saveState(env.DB, state);
    const message = error instanceof Error ? error.message : "live coach failed";
    const text = `${mockCoach(state, userText, intent)} ${message}`;
    if (!wantsSse) return json({ text, state, mode: "mock", cost: 0, modelUsed: "local", note: message });
    return new Response(mockStream(text, "local"), {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" },
    });
  }
}

async function applyEvent(db: D1Database, state: GameState, body: Record<string, unknown>) {
  const event = (body.event ?? body) as GameEvent;
  const circuit = (body.circuit ?? state.circuit) as CircuitState;
  state.circuit = {
    placed: Array.isArray(circuit.placed) ? circuit.placed : [],
    wires: Array.isArray(circuit.wires) ? circuit.wires : [],
    usbPowered: Boolean(circuit.usbPowered),
    acMarkedLive: Boolean(circuit.acMarkedLive),
    autoDirection: Boolean(circuit.autoDirection),
  };
  if (body.components && typeof body.components === "object") {
    state.components = body.components as Record<string, unknown>;
  }
  const bench = body.bench && typeof body.bench === "object" ? (body.bench as Record<string, unknown>) : null;
  if (bench?.layout && typeof bench.layout === "object") {
    state.layout = bench.layout as GameState["layout"];
  }
  if (typeof bench?.dualBoard === "boolean") state.dualBoard = bench.dualBoard;
  if (Array.isArray(bench?.helpers)) state.helpers = bench.helpers;
  if (Array.isArray(bench?.removed)) state.removed = bench.removed.filter((id) => typeof id === "string");
  const report = evaluateCircuit(state.circuit);
  state.mistakes = report.mistakes;
  state.ledLit = report.ledLit;
  state.lastEvent = {
    type: String(event.type ?? "circuit"),
    at: new Date().toISOString(),
    detail: { ...(event.detail ?? {}), report },
  };
  await saveState(db, state);
  await recordEvent(db, state.sessionId, state.lastEvent.type, state.lastEvent.detail ?? {});
  return { state, report };
}

async function advance(db: D1Database, state: GameState) {
  if (state.phase === "intake") {
    return {
      ok: false,
      blocked: "intake",
      message: "Answer the intake questions before the workspace starts.",
      state,
    };
  }
  const project = resolveProject(state.projectSlug);
  const step = stepById(state.stepId, project.steps);
  const missingGates = step.requiredGates.filter((gate) => !state.confirmedGates.includes(gate));
  if (missingGates.length > 0) {
    return {
      ok: false,
      blocked: "safety-gate",
      missingGates,
      message: "A safety gate is still open. The coach cannot skip it.",
      state,
    };
  }

  const report = evaluateCircuit(state.circuit);
  state.mistakes = report.mistakes;
  state.ledLit = report.ledLit;
  if (project.hasBenchSimulator && !stepCircuitReady(state.stepId, state.circuit, report)) {
    return {
      ok: false,
      blocked: "circuit",
      message: report.faults[0] ?? incompleteStepMessage(state.stepId, state.circuit),
      report,
      state,
    };
  }

  if (project.hasBenchSimulator && state.stepId === "isolate-hvac" && state.circuit.acMarkedLive) {
    return {
      ok: false,
      blocked: "safety-gate",
      missingGates: ["ac-isolated"],
      message: "The indoor unit is still marked live.",
      state,
    };
  }

  const upcoming = nextStepId(state.stepId, project.steps);
  if (!upcoming) {
    state.phase = "complete";
    await saveState(db, state);
    return { ok: true, state };
  }
  const next = stepById(upcoming, project.steps);
  state.stepId = next.id;
  state.phase = next.phase;
  await saveState(db, state);
  await recordEvent(db, state.sessionId, "advance", { stepId: state.stepId });
  return { ok: true, state, report };
}

async function hydrate(db: D1Database, raw: string, sessionId: string): Promise<GameState> {
  const state = JSON.parse(raw) as GameState;
  state.confirmedGates = await confirmedGates(db, sessionId);
  state.credits = await ledgerBalance(db, sessionId);
  state.intake = state.intake ?? {};
  state.scienceUnlocked = Boolean(state.scienceUnlocked);
  return state;
}

async function projectFromBody(db: D1Database, body: Record<string, unknown>) {
  if (typeof body.sessionId === "string") {
    const row = await getSession(db, body.sessionId);
    if (row) return resolveProject((JSON.parse(row.game_state) as GameState).projectSlug);
  }
  return resolveProject(typeof body.projectSlug === "string" ? body.projectSlug : null);
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  return raw
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => {
      try {
        const payload = JSON.parse(line.slice(5).trim()) as { text?: string };
        return payload.text ?? "";
      } catch {
        return "";
      }
    })
    .join("");
}

function incompleteStepMessage(stepId: string, circuit: { placed: string[]; usbPowered: boolean }): string {
  switch (stepId) {
    case "place-esp32":
      return circuit.usbPowered ? "Unplug USB before seating the ESP32." : "Place the ESP32 on the breadboard.";
    case "place-led":
      return "Place both the LED and the 220 Ω resistor.";
    case "wire-led":
      return "Wire GPIO2 → resistor → LED anode, and LED cathode → GND.";
    case "power-led":
      return circuit.usbPowered ? "The LED is not lighting from a safe circuit yet." : "Plug in USB after the LED wiring is safe.";
    case "place-max485":
      return circuit.usbPowered ? "Unplug USB, then place the MAX485 module." : "Place the MAX485 module.";
    case "wire-max485":
      return "Wire 3V3→VCC, GND→GND, GPIO16→RO, GPIO17→DI, and GPIO4 to DE and RE.";
    case "wire-xye":
      return "With the unit isolated, connect MAX485 A→X and B→Y.";
    default:
      return "This step is not complete on the bench yet.";
  }
}

function withModelMeta(stream: ReadableStream<Uint8Array>, modelUsed: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const reader = stream.getReader();
  return new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "meta", modelUsed })}\n\n`));
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        controller.enqueue(value);
      }
      controller.close();
    },
  });
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function cors(response: Response, request: Request): Response {
  const origin = request.headers.get("Origin") ?? "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", allow);
  headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Accept");
  headers.set("Vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}
