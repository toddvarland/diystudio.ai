import {
  advance,
  answerQuiz,
  askCoach,
  completeQuiz,
  confirmGate,
  createSession,
  explainScience,
  health,
  loadQuiz,
  refreshSession,
  sendEvent,
  setPhase,
  topUp,
} from "./api";
import { mountSimulator } from "./simulator";
import type { GameState, StepDef } from "./types";

const GATES = [
  {
    id: "understand-hvac-mains",
    label: "I understand the indoor unit has mains voltage and this dry-run stays on the bench until isolation is confirmed.",
  },
  {
    id: "bench-usb-only",
    label: "I will power the ESP32 from USB only during bench wiring.",
  },
  {
    id: "ac-isolated",
    label: "The air conditioner is unplugged or its breaker is off, and the indoor unit is dark.",
  },
];

export async function bootGuide() {
  const root = document.querySelector("[data-guide]") as HTMLElement | null;
  if (!root) return;

  const els = {
    offline: root.querySelector("[data-offline]") as HTMLElement,
    credits: root.querySelector("[data-credits]") as HTMLElement,
    coachMode: root.querySelector("[data-coach-mode]") as HTMLElement,
    steps: root.querySelector("[data-steps]") as HTMLElement,
    title: root.querySelector("[data-step-title]") as HTMLElement,
    instruction: root.querySelector("[data-step-instruction]") as HTMLElement,
    gates: root.querySelector("[data-gates]") as HTMLElement,
    coach: root.querySelector("[data-coach]") as HTMLElement,
    events: root.querySelector("[data-events]") as HTMLElement,
    science: root.querySelector("[data-science]") as HTMLElement,
    quiz: root.querySelector("[data-quiz]") as HTMLElement,
    message: root.querySelector("[data-message]") as HTMLInputElement,
    status: root.querySelector("[data-flow-status]") as HTMLElement,
  };

  let state: GameState | null = null;
  let steps: StepDef[] = [];
  let coachBusy = false;
  const eventLines: string[] = [];

  const simulator = mountSimulator(root.querySelector("[data-sim]") as HTMLElement);

  try {
    const ping = await health();
    els.coachMode.textContent = ping.coach === "mock" ? "Mock coach · no API key" : `Live coach · ${ping.coach}`;
    els.offline.hidden = true;
  } catch {
    els.offline.hidden = false;
    els.offline.textContent =
      "The local guide API is not running. In a second terminal: cd worker && npm ci && npx wrangler dev --ip 127.0.0.1 --port 8787";
    return;
  }

  const started = await createSession("first-build");
  state = started.state;
  steps = started.steps;
  render();

  simulator.onChange(async (circuit, report, eventType) => {
    if (!state) return;
    const payload = {
      type: eventType,
      at: new Date().toISOString(),
      circuit,
      report,
      stepId: state.stepId,
    };
    eventLines.unshift(JSON.stringify(payload));
    els.events.textContent = eventLines.slice(0, 12).join("\n");
    window.dispatchEvent(new CustomEvent("diystudio:gamestate", { detail: payload }));
    try {
      const result = await sendEvent(state.sessionId, eventType, circuit, { report });
      state = result.state;
      if (els.status.textContent === "Step saved.") els.status.textContent = "";
      renderCredits();
    } catch (error) {
      els.status.textContent = error instanceof Error ? error.message : "Could not save the bench event.";
    }
  });

  root.querySelector("[data-start]")?.addEventListener("click", async () => {
    if (!state) return;
    await coach("Let's start the bench dry-run.", "coach");
  });
  root.querySelector("[data-done]")?.addEventListener("click", onAdvance);
  root.querySelector("[data-why]")?.addEventListener("click", () => coach("", "why"));
  root.querySelector("[data-stuck]")?.addEventListener("click", () => coach(els.message.value, "stuck"));
  root.querySelector("[data-ask]")?.addEventListener("click", () => coach(els.message.value, "coach"));
  root.querySelector("[data-topup]")?.addEventListener("click", async () => {
    if (!state) return;
    const result = await topUp(state.sessionId);
    state = result.state;
    renderCredits();
  });
  root.querySelector("[data-science-open]")?.addEventListener("click", () => {
    if (!state || !["complete", "science", "quiz", "wrapup"].includes(state.phase)) {
      els.status.textContent = "Finish the bench dry-run before Explain the Science.";
      return;
    }
    openScience();
  });
  root.querySelector("[data-quiz-open]")?.addEventListener("click", () => {
    if (!state || !["complete", "science", "quiz", "wrapup"].includes(state.phase)) {
      els.status.textContent = "Finish the bench dry-run before Quiz Me.";
      return;
    }
    openQuiz();
  });

  async function onAdvance() {
    if (!state) return;
    const result = await advance(state.sessionId);
    state = result.state;
    if (!result.ok) {
      els.status.textContent = result.message || "This step is blocked.";
      render();
      return;
    }
    els.status.textContent = "Step saved.";
    els.coach.textContent = `Current step: ${steps.find((step) => step.id === state!.stepId)?.title ?? state.stepId}. Ask Why?, I'm stuck, or type a question.`;
    render();
    if (state.phase === "complete") {
      els.science.hidden = false;
      els.quiz.hidden = false;
    }
  }

  async function coach(message: string, intent: string) {
    if (!state || coachBusy) return;
    coachBusy = true;
    els.coach.textContent = "";
    try {
      await askCoach(state.sessionId, message, intent, (token) => {
        els.coach.textContent += token;
      });
      const refreshed = await refreshSession(state.sessionId);
      state = refreshed.state;
      renderCredits();
    } catch (error) {
      const err = error as Error & { status?: number };
      els.coach.textContent =
        err.status === 402
          ? "Credits are empty. Safety gates and the free core science stay available. Use Top up mock credits to continue coaching."
          : err.message;
    } finally {
      coachBusy = false;
    }
  }

  async function openScience() {
    if (!state) return;
    await setPhase(state.sessionId, "science");
    els.science.hidden = false;
    const data = await explainScience("led-current", "plain");
    renderScience(data.topics, "led-current", "plain", data.explanation);
  }

  function renderScience(
    topics: { id: string; title: string }[],
    topic: string,
    depth: string,
    explanation: { title: string; prediction: string; hint: string; text: string },
  ) {
    els.science.innerHTML = `
      <h2>Explain the Science</h2>
      <p>Optional. Starts from the bench you just built. Plain English stays free.</p>
      <div class="guide-row" data-topics></div>
      <div class="science-depths">
        <button type="button" class="guide-btn ghost" data-depth="plain">Plain English</button>
        <button type="button" class="guide-btn ghost" data-depth="practical">Builder's Math / How It Works</button>
        <button type="button" class="guide-btn ghost" data-depth="deep">Under the Hood / Physics</button>
      </div>
      <p><strong>Predict:</strong> ${explanation.prediction}</p>
      <p class="science-text">${explanation.text}</p>
      <p><em>Hint:</em> ${explanation.hint}</p>
    `;
    const topicRow = els.science.querySelector("[data-topics]") as HTMLElement;
    for (const item of topics) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "guide-btn ghost";
      button.textContent = item.title;
      button.addEventListener("click", async () => {
        const next = await explainScience(item.id, depth);
        renderScience(topics, item.id, depth, next.explanation);
      });
      topicRow.append(button);
    }
    els.science.querySelectorAll("[data-depth]").forEach((button) => {
      button.addEventListener("click", async () => {
        const nextDepth = (button as HTMLElement).dataset.depth || "plain";
        const next = await explainScience(topic, nextDepth);
        renderScience(topics, topic, nextDepth, next.explanation);
      });
    });
  }

  async function openQuiz() {
    if (!state) return;
    await setPhase(state.sessionId, "quiz");
    els.quiz.hidden = false;
    const { questions } = await loadQuiz();
    const solved = new Set<string>();
    els.quiz.innerHTML = `<h2>Quiz Me</h2><p>Retrieval check from this build. Wrong answers get a hint and a retry.</p>`;
    for (const question of questions) {
      const item = document.createElement("div");
      item.className = "quiz-item";
      item.innerHTML = `<p><strong>${question.safety ? "Safety · " : ""}${question.prompt}</strong></p>`;
      const feedback = document.createElement("p");
      if (question.kind === "choice") {
        const row = document.createElement("div");
        row.className = "quiz-choices";
        for (const choice of question.choices ?? []) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "guide-btn ghost";
          button.textContent = choice;
          button.addEventListener("click", async () => {
            const result = await answerQuiz(state!.sessionId, question.id, choice);
            if (result.correct) {
              solved.add(question.id);
              feedback.textContent = `Correct. ${result.explain}`;
            } else {
              feedback.textContent = `Not yet. ${result.hint}`;
            }
          });
          row.append(button);
        }
        item.append(row);
      } else {
        const input = document.createElement("input");
        input.className = "coach-input";
        input.placeholder = "Short answer";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "guide-btn";
        button.textContent = "Check";
        button.addEventListener("click", async () => {
          const result = await answerQuiz(state!.sessionId, question.id, input.value);
          if (result.correct) {
            solved.add(question.id);
            feedback.textContent = `Correct. ${result.explain}`;
          } else {
            feedback.textContent = `Not yet. ${result.hint}`;
          }
        });
        item.append(input, button);
      }
      item.append(feedback);
      els.quiz.append(item);
    }
    const finish = document.createElement("button");
    finish.type = "button";
    finish.className = "guide-btn";
    finish.textContent = "Save quiz score";
    finish.addEventListener("click", async () => {
      const result = await completeQuiz(state!.sessionId, solved.size, questions.length);
      els.status.textContent = `Quiz saved: ${result.mastery.score} / ${result.mastery.total}`;
    });
    els.quiz.append(finish);
  }

  function render() {
    if (!state) return;
    const current = steps.find((step) => step.id === state!.stepId) ?? steps[0];
    els.title.textContent = current.title;
    els.instruction.textContent = current.instruction;
    els.steps.innerHTML = steps
      .map((step) => {
        const index = steps.findIndex((item) => item.id === step.id);
        const currentIndex = steps.findIndex((item) => item.id === state!.stepId);
        const cls = index < currentIndex ? "is-done" : index === currentIndex ? "is-current" : "";
        return `<li class="${cls}">${step.title}</li>`;
      })
      .join("");
    const needed = current.requiredGates;
    els.gates.innerHTML = needed
      .map((id) => {
        const gate = GATES.find((item) => item.id === id);
        const checked = state!.confirmedGates.includes(id) ? "checked" : "";
        return `<li><label><input type="checkbox" data-gate="${id}" ${checked} ${checked ? "disabled" : ""} /> ${gate?.label ?? id}</label></li>`;
      })
      .join("");
    els.gates.querySelectorAll("[data-gate]").forEach((input) => {
      input.addEventListener("change", async (event) => {
        const target = event.target as HTMLInputElement;
        if (!target.checked || !state) return;
        const result = await confirmGate(state.sessionId, target.dataset.gate || "");
        state = result.state;
        simulator.setLockedHvac(!state.confirmedGates.includes("ac-isolated"));
        els.status.textContent = "Safety gate recorded.";
        render();
      });
    });
    simulator.setCircuit(state.circuit);
    simulator.setLockedHvac(!state.confirmedGates.includes("ac-isolated"));
    renderCredits();
    if (["complete", "science", "quiz", "wrapup"].includes(state.phase)) {
      els.science.hidden = false;
      els.quiz.hidden = false;
    }
  }

  function renderCredits() {
    if (!state) return;
    els.credits.textContent = `${state.credits} local credits`;
  }
}
