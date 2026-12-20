import { resolveProject } from "./catalog.ts";
import { stepById } from "./project.ts";
import { anthropicEndpoint, anthropicErrorNote, anthropicText } from "./models.ts";
import type { Depth, Env, GameState } from "./types.ts";

export type CoachMode = "mock" | "openai" | "anthropic" | "ollama";

export function coachMode(env: Env): CoachMode {
  if (env.OPENAI_API_KEY) return "openai";
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_BRIDGE_URL) return "anthropic";
  if (env.OLLAMA_BASE_URL) return "ollama";
  return "mock";
}

export function coachCost(mode: CoachMode): number {
  return mode === "mock" ? 1 : 2;
}

function stablePrefix(state: GameState): string {
  const project = resolveProject(state.projectSlug);
  return `You are the DIY Studio AI Guide for ${project.title}.
Card summary: ${project.summary}
Hardware context: ${project.hardware}
Tags: ${project.tags.join(", ")}
Source: ${project.sourceUrl}
You coach one step at a time. You never override safety gates.
You never invent pinouts or mains wiring.
If a safety gate is open, remind the user to complete the checkbox; do not mark it done.
Keep answers short, concrete, and honest.
Intake answers: ${JSON.stringify(state.intake ?? {})}
Bench component overrides: ${JSON.stringify(state.components ?? {})}
${project.hasBenchSimulator ? "This session can use the ESPHome Midea XYE bench dry-run. Example map: ESP32 GPIO2 LED, GPIO16 RX to RO, GPIO17 TX to DI, GPIO4 to DE+RE, 3.3 V to MAX485 VCC." : "The full bench simulator is currently built for ESPHome Midea XYE. Guide this card with its own plan, safety gates, science, and quiz."}`;
}

export function mockCoach(state: GameState, userText: string, intent: string): string {
  const project = resolveProject(state.projectSlug);
  const step = stepById(state.stepId, project.steps);
  const mistakes = state.mistakes;
  const asked = userText.trim();

  if (state.phase === "intake" || intent === "intake") {
    return `${project.greeting} ${project.questions[0].prompt} You can tap a suggested reply or type your own.`;
  }

  if (intent === "why") {
    const topic = topicForStep(state.stepId, project.slug);
    return project.science[topic]?.plain ?? Object.values(project.science)[0]?.plain ?? project.greeting;
  }

  if (!project.hasBenchSimulator) {
    if (intent === "stuck") {
      return `You are on "${step.title}" for ${project.title}. ${step.instruction} If a safety checkbox is still open, complete it yourself.`;
    }
    if (asked) {
      return `On ${project.title}, step "${step.title}": ${step.instruction} You asked: "${asked}". Stay with this card's sources: ${project.sourceUrl}`;
    }
    return `Current step for ${project.title}: ${step.title}. ${step.instruction}`;
  }

  const lower = asked.toLowerCase();
  if (lower.includes("resistor") || lower.includes("ohm")) return project.science["led-current"].plain;
  if (lower.includes("polarity") || lower.includes("reversed") || lower.includes("backwards")) {
    return project.science["led-polarity"].plain;
  }
  if (lower.includes("5 v") || lower.includes("5v") || lower.includes("3.3")) return project.science["logic-levels"].plain;
  if (lower.includes("tx") || lower.includes("rx") || lower.includes("uart")) return project.science["uart-crossover"].plain;
  if (lower.includes("xye") || lower.includes("unplug") || lower.includes("breaker")) {
    return project.science["hvac-isolation"].plain;
  }

  if (mistakes.includes("live-hvac")) {
    return "Stop. The indoor unit is marked live. Unplug it or switch the breaker off, confirm it is dark, then remove the XYE wires. I cannot clear that gate for you.";
  }
  if (mistakes.includes("missing-resistor")) {
    return "The LED is on GPIO2 with no resistor. Unplug USB, put the 220 Ω resistor in series, then try again. A GPIO is not a current limiter.";
  }
  if (mistakes.includes("reversed-led")) {
    return "The LED is in backwards, so it stays dark. The anode is the long leg: GPIO2 → resistor → anode, cathode → GND.";
  }
  if (mistakes.includes("reversed-polarity")) {
    return "MAX485 power is reversed. 3V3 must meet VCC, and GND must meet GND. Unplug USB before you swap those two wires.";
  }
  if (mistakes.includes("five-volt-ro")) {
    return "The module is on 5 V VIN and RO is headed into GPIO16. Move VCC to 3V3. ESP32 pins are not 5 V tolerant.";
  }
  if (mistakes.includes("uart-swapped")) {
    return "UART is crossed the wrong way. GPIO17 TX goes to DI. GPIO16 RX comes from RO.";
  }
  if (mistakes.includes("wrong-pin")) {
    return "A MAX485 data pin landed on GPIO2. This dry-run keeps GPIO2 for the LED. Use GPIO16 and GPIO17 for UART.";
  }
  if (mistakes.includes("missing-direction")) {
    return "DE and RE still need to meet GPIO4. Tie DE to RE, then run that pair to the direction pin so the adapter can switch between talk and listen.";
  }
  if (mistakes.includes("power-short")) {
    return "Power and ground are shorted. Unplug USB now, pull the short, and only then power the board again.";
  }

  if (intent === "stuck") {
    return `You are on "${step.title}". ${step.instruction} Check the highlighted pins, then press Done only when the bench matches the step.`;
  }

  if (state.phase === "science") {
    return "Pick a topic and a depth. I will ask a short prediction first, then explain. Quiz Me is ready when you want retrieval practice.";
  }

  if (asked) {
    const bench = state.components && Object.keys(state.components).length
      ? ` Parts on the bench now: ${JSON.stringify(state.components)}.`
      : "";
    return `On "${step.title}": ${step.instruction} You asked: "${asked}".${bench} Stay with this step. If a safety checkbox is still open, complete it on the card; I cannot tick it for you.`;
  }

  return `Current step: ${step.title}. ${step.instruction}`;
}

export function topicForStep(stepId: string, projectSlug = "esphome-midea-xye"): string {
  if (projectSlug === "car-audio-diagnosis") {
    return stepId === "confirm" ? "bearing-clue" : "sound-spectrum";
  }
  if (projectSlug === "lawnbreak") {
    return stepId === "safety" || stepId === "inspect" ? "isolation" : "local-control";
  }
  if (stepId === "wire-led" || stepId === "place-led") return "led-current";
  if (stepId === "power-led") return "led-polarity";
  if (stepId.includes("max485")) return stepId === "wire-max485" ? "uart-crossover" : "logic-levels";
  if (stepId.includes("xye") || stepId.includes("isolate")) return "hvac-isolation";
  if (stepId === "place-esp32" || stepId === "preflight" || stepId === "safety" || stepId === "bom") {
    return "hvac-isolation";
  }
  return "led-current";
}

export function buildPrompt(state: GameState, userText: string, intent: string, depth?: Depth) {
  const dynamic = {
    projectSlug: state.projectSlug,
    stepId: state.stepId,
    phase: state.phase,
    mistakes: state.mistakes,
    confirmedGates: state.confirmedGates,
    intake: state.intake,
    circuit: state.circuit,
    intent,
    depth: depth ?? null,
    userText,
  };
  return {
    prefix: stablePrefix(state),
    user: `Session state JSON:\n${JSON.stringify(dynamic)}\nReply as the coach for this exact state.`,
  };
}

export async function liveCoach(
  env: Env,
  mode: CoachMode,
  state: GameState,
  userText: string,
  intent: string,
  model?: string,
): Promise<ReadableStream<Uint8Array>> {
  const prompt = buildPrompt(state, userText, intent);
  if (mode === "openai") return streamOpenAI(env, prompt.prefix, prompt.user, model);
  if (mode === "anthropic") return streamAnthropic(env, prompt.prefix, prompt.user, model);
  return streamOllama(env, prompt.prefix, prompt.user);
}

function sseStream(chunks: AsyncIterable<string>, modelUsed?: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      try {
        if (modelUsed) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "meta", modelUsed })}\n\n`));
        for await (const text of chunks) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "token", text })}\n\n`));
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
        controller.close();
      } catch (error) {
        const message = error instanceof Error ? error.message : "coach failed";
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message })}\n\n`));
        controller.close();
      }
    },
  });
}

export function mockStream(text: string, modelUsed = "local"): ReadableStream<Uint8Array> {
  const words = text.split(/(\s+)/);
  async function* gen() {
    for (const word of words) {
      yield word;
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
  }
  return sseStream(gen(), modelUsed);
}

async function streamOpenAI(env: Env, prefix: string, user: string, requested?: string): Promise<ReadableStream<Uint8Array>> {
  const model = requested || env.LLM_MODEL || "gpt-6.1-terra";
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      stream: true,
      messages: [
        { role: "system", content: prefix },
        { role: "user", content: user },
      ],
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`OpenAI error ${response.status}`);
  }
  return sseFromOpenAI(response.body);
}

async function streamAnthropic(env: Env, prefix: string, user: string, requested?: string): Promise<ReadableStream<Uint8Array>> {
  const model = requested || env.LLM_MODEL || "claude-sonnet-5-5";
  const endpoint = anthropicEndpoint(env);
  const stream = Boolean(env.ANTHROPIC_API_KEY);
  const response = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    body: JSON.stringify({
      model,
      max_tokens: 500,
      stream,
      system: [{ type: "text", text: prefix, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!response.ok || (stream && !response.body)) {
    throw new Error(anthropicErrorNote(response.status, await response.text()));
  }
  if (!stream) {
    const data = (await response.json()) as { content?: Array<{ type?: string; text?: string }> };
    return mockStream(anthropicText(data), model);
  }
  return sseFromAnthropic(response.body!);
}

async function streamOllama(env: Env, prefix: string, user: string): Promise<ReadableStream<Uint8Array>> {
  const base = (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = env.LLM_MODEL || "llama3.2";
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: true,
      messages: [
        { role: "system", content: prefix },
        { role: "user", content: user },
      ],
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Ollama error ${response.status}`);
  }
  return sseFromOllama(response.body);
}

function sseFromOpenAI(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  return sseStream(parseSseLines(body, (json) => json.choices?.[0]?.delta?.content ?? ""));
}

function sseFromAnthropic(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  return sseStream(
    parseSseLines(body, (json) => (json.type === "content_block_delta" ? json.delta?.text ?? "" : "")),
  );
}

function sseFromOllama(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  return sseStream(parseJsonLines(body, (json) => json.message?.content ?? ""));
}

async function* parseSseLines(
  body: ReadableStream<Uint8Array>,
  pick: (json: any) => string,
): AsyncIterable<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const text = pick(JSON.parse(data));
        if (text) yield text;
      } catch {
        // Ignore malformed provider chunks.
      }
    }
  }
}

async function* parseJsonLines(
  body: ReadableStream<Uint8Array>,
  pick: (json: any) => string,
): AsyncIterable<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      if (!line.trim()) continue;
      try {
        const text = pick(JSON.parse(line));
        if (text) yield text;
      } catch {
        // Ignore malformed provider chunks.
      }
    }
  }
}
