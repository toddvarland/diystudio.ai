import {
  advance,
  answerQuiz,
  askCoach,
  completeQuiz,
  confirmGate,
  createSession,
  explainScience,
  health,
  loadIntake,
  loadQuiz,
  refreshSession,
  sendEvent,
  setPhase,
  submitIntake,
  topUp,
} from "./api";
import { mountSimulator, type SimulatorHandle } from "./simulator";
import { modelFor } from "./models";
import { mountModelsUi } from "./modelsUi";
import type { GameState, GuideProject, StepDef } from "./types";

const DEFAULT_PROJECT = "esphome-midea-xye";

export async function bootGuide() {
  const root = document.querySelector("[data-guide]") as HTMLElement | null;
  if (!root) return;
  mountModelsUi(root);

  const els = {
    offline: root.querySelector("[data-offline]") as HTMLElement,
    credits: root.querySelector("[data-credits]") as HTMLElement,
    coachMode: root.querySelector("[data-coach-mode]") as HTMLElement,
    hero: root.querySelector("[data-hero]") as HTMLElement,
    intake: root.querySelector("[data-intake]") as HTMLElement,
    intakeTitle: root.querySelector("[data-intake-title]") as HTMLElement,
    intakeGreeting: root.querySelector("[data-intake-greeting]") as HTMLElement,
    intakeMeta: root.querySelector("[data-intake-meta]") as HTMLElement,
    intakeQuestion: root.querySelector("[data-intake-question]") as HTMLElement,
    intakeChips: root.querySelector("[data-intake-chips]") as HTMLElement,
    intakeInput: root.querySelector("[data-intake-input]") as HTMLInputElement,
    workspace: root.querySelector("[data-workspace]") as HTMLElement,
    steps: root.querySelector("[data-steps]") as HTMLElement,
    title: root.querySelector("[data-step-title]") as HTMLElement,
    instruction: root.querySelector("[data-step-instruction]") as HTMLElement,
    simNote: root.querySelector("[data-sim-note]") as HTMLElement,
    gates: root.querySelector("[data-gates]") as HTMLElement,
    coach: root.querySelector("[data-coach]") as HTMLElement,
    events: root.querySelector("[data-events]") as HTMLElement,
    science: root.querySelector("[data-science]") as HTMLElement,
    quiz: root.querySelector("[data-quiz]") as HTMLElement,
    message: root.querySelector("[data-message]") as HTMLInputElement,
    status: root.querySelector("[data-flow-status]") as HTMLElement,
    sim: root.querySelector("[data-sim]") as HTMLElement,
  };

  const requested = new URLSearchParams(window.location.search).get("project") || DEFAULT_PROJECT;
  let state: GameState | null = null;
  let steps: StepDef[] = [];
  let gates: { id: string; label: string }[] = [];
  let project: GuideProject | null = null;
  let greeting = "";
  let questions: { id: string; prompt: string; chips: string[] }[] = [];
  let questionIndex = 0;
  const answers: Record<string, string> = {};
  let coachBusy = false;
  let simulator: SimulatorHandle | null = null;
  const eventLines: string[] = [];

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

  const intake = await loadIntake(requested);
  project = intake.project;
  greeting = intake.greeting;
  questions = intake.questions;
  const savedId = localStorage.getItem("diystudio-guide-session");
  let started;
  try {
    started = savedId ? await refreshSession(savedId) : null;
  } catch {
    started = null;
  }
  if (!started || started.state.projectSlug !== project.slug) {
    const created = await createSession("first-build", project.slug);
    started = { state: created.state, steps: created.steps, gates: created.gates };
  }
  state = started.state;
  steps = started.steps;
  gates = started.gates;
  localStorage.setItem("diystudio-guide-session", state.sessionId);
  els.hero.textContent = `${project.title}: ${project.summary} Hardware context: ${project.hardware}`;
  if (state.phase !== "intake") openWorkspace();
  else {
    renderIntake(intake.greeting);
    els.coach.textContent = intake.greeting;
  }

  root.querySelector("[data-intake-send]")?.addEventListener("click", () => {
    void answerIntake(els.intakeInput.value);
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
    if (!canOpenLearning()) {
      els.status.textContent = "Finish the guided workspace, or choose Learn the underlying science at intake.";
      return;
    }
    void openScience();
  });
  root.querySelector("[data-quiz-open]")?.addEventListener("click", () => {
    if (!canOpenLearning()) {
      els.status.textContent = "Finish the guided workspace before Quiz Me.";
      return;
    }
    void openQuiz();
  });

  function renderIntake(greeting: string) {
    if (!project) return;
    els.intake.hidden = false;
    els.workspace.hidden = true;
    els.intakeTitle.textContent = project.title;
    els.intakeGreeting.textContent = greeting;
    els.intakeMeta.textContent = `${project.hardware} Tags: ${project.tags.join(", ")}.`;
    const question = questions[questionIndex];
    els.intakeQuestion.innerHTML = `<p><strong>${question.prompt}</strong></p><p>Question ${questionIndex + 1} of ${questions.length}</p>`;
    els.intakeChips.innerHTML = "";
    for (const chip of question.chips) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "guide-btn ghost";
      button.textContent = chip;
      button.addEventListener("click", () => {
        void answerIntake(chip);
      });
      els.intakeChips.append(button);
    }
    els.intakeInput.value = "";
  }

  async function answerIntake(raw: string) {
    const value = raw.trim();
    if (!value || !state) return;
    const question = questions[questionIndex];
    answers[question.id] = value;
    questionIndex += 1;
    if (questionIndex < questions.length) {
      renderIntake(`${greeting} You said: ${value}`);
      return;
    }
    const result = await submitIntake(state.sessionId, answers);
    state = result.state;
    steps = result.steps;
    gates = result.gates;
    project = result.project;
    openWorkspace();
    els.coach.textContent = `Goal: ${answers.outcome}. Readiness: ${answers.readiness}. Start path: ${answers.path}. ${
      project.hasBenchSimulator
        ? "The bench workspace is ready. Start with the current step."
        : "This card uses a guided plan. The full bench simulator is currently built for ESPHome Midea XYE."
    }`;
  }

  function openWorkspace() {
    if (!project || !state) return;
    els.intake.hidden = true;
    els.workspace.hidden = false;
    if (project.hasBenchSimulator) {
      simulator = mountSimulator(els.sim);
      simulator.onChange(onCircuitChange);
      simulator.setCircuit(state.circuit);
      simulator.restoreBench({
        components: (state.components ?? {}) as Record<string, { name: string; specs?: Record<string, unknown> }>,
        layout: state.layout,
        dualBoard: state.dualBoard,
        helpers: (state.helpers ?? []) as { id: string; name: string; kind: string; pins: { id: string; label: string; col: number; row: string }[] }[],
        removed: state.removed ?? [],
      });
    } else {
      els.sim.innerHTML = "";
      els.simNote.hidden = false;
      els.simNote.innerHTML = `The full bench dry-run simulator is currently built for <a href="/guide-prototype/?project=esphome-midea-xye">ESPHome Midea XYE</a>. This card uses a guided plan, safety gates, coach, science, and quiz.`;
    }
    render();
    if (state.scienceUnlocked) void openScience();
  }

  async function onCircuitChange(
    circuit: GameState["circuit"],
    report: { faults: string[] },
    eventType: string,
  ) {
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
      const result = await sendEvent(state.sessionId, eventType, circuit, { report }, simulator?.getComponents(), simulator?.getBench());
      state = result.state;
      if (els.status.textContent === "Step saved.") els.status.textContent = "";
      renderCredits();
    } catch (error) {
      els.status.textContent = error instanceof Error ? error.message : "Could not save the bench event.";
    }
  }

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
      const modelUsed = await askCoach(state.sessionId, message, intent, (token) => {
        els.coach.textContent += token;
      }, modelFor("guide"));
      if (modelUsed) els.coachMode.textContent = `Coach model: ${modelUsed}`;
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

  function canOpenLearning() {
    return Boolean(state && (state.scienceUnlocked || ["complete", "science", "quiz", "wrapup"].includes(state.phase)));
  }

  async function openScience() {
    if (!state) return;
    await setPhase(state.sessionId, "science");
    els.science.hidden = false;
    const first = project?.hasBenchSimulator ? "led-current" : "";
    const data = await explainScience(first, "plain", state.sessionId);
    renderScience(data.topics, data.topics[0]?.id || first, "plain", data.explanation);
  }

  function renderScience(
    topics: { id: string; title: string }[],
    topic: string,
    depth: string,
    explanation: { title: string; prediction: string; hint: string; text: string },
  ) {
    els.science.innerHTML = `
      <h2>Explain the Science</h2>
      <p>Optional. Tailored to ${project?.title ?? "this card"}. Plain English stays free.</p>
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
        const next = await explainScience(item.id, depth, state!.sessionId);
        renderScience(topics, item.id, depth, next.explanation);
      });
      topicRow.append(button);
    }
    els.science.querySelectorAll("[data-depth]").forEach((button) => {
      button.addEventListener("click", async () => {
        const nextDepth = (button as HTMLElement).dataset.depth || "plain";
        const next = await explainScience(topic, nextDepth, state!.sessionId);
        renderScience(topics, topic, nextDepth, next.explanation);
      });
    });
  }

  async function openQuiz() {
    if (!state || !project) return;
    await setPhase(state.sessionId, "quiz");
    els.quiz.hidden = false;
    const { questions: quizQuestions } = await loadQuiz(project.slug);
    const solved = new Set<string>();
    els.quiz.innerHTML = `<h2>Quiz Me</h2><p>Retrieval check for ${project.title}. Wrong answers get a hint and a retry.</p>`;
    for (const question of quizQuestions) {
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
      const result = await completeQuiz(state!.sessionId, solved.size, quizQuestions.length);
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
        const gate = gates.find((item) => item.id === id);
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
        simulator?.setLockedHvac(!state.confirmedGates.includes("ac-isolated"));
        els.status.textContent = "Safety gate recorded.";
        render();
      });
    });
    if (simulator) {
      simulator.setCircuit(state.circuit);
      simulator.setLockedHvac(!state.confirmedGates.includes("ac-isolated"));
    }
    renderCredits();
    if (canOpenLearning()) {
      els.science.hidden = false;
    }
  }

  function renderCredits() {
    if (!state) return;
    els.credits.textContent = `${state.credits} local credits`;
  }
}
