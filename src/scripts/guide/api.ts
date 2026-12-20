import type { CircuitState, GameState, GuideProject, StepDef } from "./types";

export const API_BASE =
  (typeof window !== "undefined" && (window as Window & { DIYSTUDIO_GUIDE_API?: string }).DIYSTUDIO_GUIDE_API) ||
  "http://127.0.0.1:8787";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    const error = new Error(data.error || `Request failed: ${response.status}`) as Error & {
      status: number;
      data: unknown;
    };
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export async function health() {
  return request<{ ok: boolean; coach: string }>("/health");
}

export async function createSession(skill: string, projectSlug: string) {
  return request<{
    state: GameState;
    steps: StepDef[];
    gates: { id: string; label: string }[];
    project: GuideProject;
    coach: string;
  }>("/api/session", {
    method: "POST",
    body: JSON.stringify({ skill, projectSlug }),
  });
}

export async function loadIntake(projectSlug: string) {
  return request<{
    project: GuideProject;
    greeting: string;
    questions: { id: string; prompt: string; chips: string[] }[];
    coach: string;
  }>(`/api/intake?project=${encodeURIComponent(projectSlug)}`);
}

export async function submitIntake(sessionId: string, answers: Record<string, string>) {
  return request<{ state: GameState; steps: StepDef[]; gates: { id: string; label: string }[]; project: GuideProject }>(
    `/api/session/${sessionId}/intake`,
    {
      method: "POST",
      body: JSON.stringify({ answers }),
    },
  );
}

export async function sendEvent(
  sessionId: string,
  type: string,
  circuit: CircuitState,
  detail?: Record<string, unknown>,
  components?: Record<string, unknown>,
  bench?: Record<string, unknown>,
) {
  return request<{ state: GameState }>(`/api/session/${sessionId}/event`, {
    method: "POST",
    body: JSON.stringify({ event: { type, at: new Date().toISOString(), detail }, circuit, components, bench }),
  });
}

export async function makeCircuitWork(payload: Record<string, unknown>) {
  return request<{
    summary: string;
    designRationale?: string[];
    safetyNotes?: string[];
    preservedSlots: string[];
    addComponents: Array<{ id: string; name: string; kind: string; reason: string; pins: Array<{ id: string; label: string; col: number; row: string }> }>;
    replaceComponents: Array<{ slot: string; name: string; reason: string; specs: Record<string, string | number | boolean> }>;
    optionalSwaps?: Array<{ slot: string; name: string; reason: string; specs?: Record<string, string | number | boolean> }>;
    wires: Array<{ from: string; to: string; note?: string }>;
    source: string;
    modelUsed?: string;
  }>("/api/guide/make-circuit-work", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function simulateSpice(netlist: string) {
  return request<{
    ok: boolean;
    simulator: "ngspice" | "client-fallback";
    points?: Array<{ time: number; v5: number; v3v3: number; uartRx: number }>;
    rawLog?: string;
    error?: string;
  }>("/api/guide/spice", {
    method: "POST",
    body: JSON.stringify({ netlist }),
  });
}

export async function renderWireViz(yaml: string) {
  return request<{ ok: boolean; svg?: string; renderer: "wireviz-cli" | "client-fallback"; error?: string }>("/api/guide/wireviz", {
    method: "POST",
    body: JSON.stringify({ yaml }),
  });
}

export async function identifyComponent(payload: Record<string, unknown>) {
  return request<Record<string, unknown>>("/api/guide/identify-component", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function confirmGate(sessionId: string, gateId: string) {
  return request<{ state: GameState }>(`/api/session/${sessionId}/gate`, {
    method: "POST",
    body: JSON.stringify({ gateId }),
  });
}

export async function advance(sessionId: string) {
  const response = await fetch(`${API_BASE}/api/session/${sessionId}/advance`, { method: "POST" });
  return (await response.json()) as {
    ok: boolean;
    blocked?: string;
    message?: string;
    missingGates?: string[];
    state: GameState;
  };
}

export async function setPhase(sessionId: string, phase: string) {
  return request<{ state: GameState }>(`/api/session/${sessionId}/phase`, {
    method: "POST",
    body: JSON.stringify({ phase }),
  });
}

export async function topUp(sessionId: string) {
  return request<{ state: GameState }>(`/api/credits/topup`, {
    method: "POST",
    body: JSON.stringify({ sessionId }),
  });
}

export async function askCoach(
  sessionId: string,
  message: string,
  intent: string,
  onToken: (text: string) => void,
  model?: string,
): Promise<string | null> {
  const response = await fetch(`${API_BASE}/api/coach`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ sessionId, message, intent, stream: true, model }),
  });
  if (response.status === 402) {
    throw Object.assign(new Error("not enough credits"), { status: 402 });
  }
  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "coach failed");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let modelUsed: string | null = null;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((item) => item.startsWith("data:"));
      if (!line) continue;
      const payload = JSON.parse(line.slice(5).trim()) as { type: string; text?: string; message?: string; modelUsed?: string };
      if (payload.type === "meta" && payload.modelUsed) modelUsed = payload.modelUsed;
      if (payload.type === "token" && payload.text) onToken(payload.text);
      if (payload.type === "error") throw new Error(payload.message || "coach failed");
    }
  }
  return modelUsed;
}

export async function explainScience(topic: string, depth: string, sessionId: string) {
  return request<{
    topics: { id: string; title: string }[];
    explanation: { title: string; prediction: string; hint: string; text: string; depth: string };
  }>("/api/science", {
    method: "POST",
    body: JSON.stringify({ topic, depth, sessionId }),
  });
}

export async function loadQuiz(projectSlug: string) {
  return request<{
    questions: {
      id: string;
      prompt: string;
      kind: "choice" | "short";
      choices?: string[];
      hint: string;
      safety?: boolean;
    }[];
  }>(`/api/quiz?project=${encodeURIComponent(projectSlug)}`);
}

export async function answerQuiz(sessionId: string, questionId: string, answer: string) {
  return request<{ correct: boolean; hint: string | null; explain: string }>(`/api/quiz/answer`, {
    method: "POST",
    body: JSON.stringify({ sessionId, questionId, answer }),
  });
}

export async function completeQuiz(sessionId: string, score: number, total: number) {
  return request<{ mastery: { score: number; total: number } }>(`/api/quiz/complete`, {
    method: "POST",
    body: JSON.stringify({ sessionId, score, total }),
  });
}

export async function refreshSession(sessionId: string) {
  return request<{ state: GameState; steps: StepDef[]; gates: { id: string; label: string }[]; coach: string }>(`/api/session/${sessionId}`);
}
