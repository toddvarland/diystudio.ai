import {
  FALLBACK_MODELS,
  loadModelCatalog,
  readModelConfig,
  writeModelConfig,
  type ModelCatalog,
  type ModelConfig,
  type ModelSection,
} from "./models";

const SECTIONS: Array<{ id: ModelSection; title: string; detail: string }> = [
  { id: "guide", title: "AI Guide & Coaching", detail: "Project intake questions, step guidance, and bench Q&A." },
  { id: "identifyUrl", title: "Component Identification (Product URL)", detail: "Parsing and web lookup of product links." },
  { id: "identifyPhoto", title: "Component Identification (Photo / Vision)", detail: "Identifying components from uploaded photos." },
  { id: "makeCircuitWork", title: "Make Circuit Work", detail: "Diagnosing the bench, adding helper parts, and wiring." },
];

export function mountModelsUi(root: HTMLElement) {
  const panel = root.querySelector("[data-models-panel]") as HTMLElement;
  const buttons = [...root.querySelectorAll("[data-models]"), ...document.querySelectorAll("[data-models]")];
  let catalog: ModelCatalog | null = null;

  const configOrDefaults = (): ModelConfig =>
    readModelConfig() ??
    catalog?.defaults ?? {
      guide: "gpt-6.1-terra",
      identifyUrl: "gpt-4.1",
      identifyPhoto: "gpt-4o-mini",
      makeCircuitWork: "gpt-4o-mini",
    };

  const render = () => {
    const config = configOrDefaults();
    const models = catalog?.models ?? FALLBACK_MODELS;
    const option = (model: { id: string; label: string }) => `<option value="${model.id}">${model.id} — ${model.label}</option>`;
    const group = (provider: string, label: string) =>
      `<optgroup label="${label}">${models.filter((model) => (model.provider ?? (model.id === "local" ? "local" : model.id.startsWith("claude-") ? "anthropic" : "openai")) === provider).map(option).join("")}</optgroup>`;
    const options = `${group("openai", "OpenAI")}${group("anthropic", "Anthropic (Claude)")}${group("local", "Offline")}`;
    const openai = catalog?.openaiConnected ? "Connected" : "Not set (add OPENAI_API_KEY to worker/.dev.vars)";
    const anthropic =
      catalog?.anthropicMode === "ant-cli"
        ? "Connected (ant CLI)"
        : catalog?.anthropicConnected
          ? "Connected"
          : "Not set (add ANTHROPIC_API_KEY or ANTHROPIC_BRIDGE_URL to worker/.dev.vars)";
    const status = `OpenAI: ${openai} · Anthropic: ${anthropic}. Keys stay on the local Worker and are never shown here.`;
    panel.innerHTML = `
      <p data-models-status>${status} Provider: ${catalog?.provider ?? "local"}. Worker default: ${catalog?.defaultModel ?? "gpt-4o-mini"}.</p>
      <label>Apply to All
        <select data-models-all>${options}</select>
      </label>
      ${SECTIONS.map(
        (section) => `
        <label>${section.title}
          <span>${section.detail}</span>
          <select data-model-section="${section.id}">${options}</select>
        </label>`,
      ).join("")}
      <button type="button" class="guide-btn ghost" data-models-reset>Reset to Defaults</button>
    `;
    for (const section of SECTIONS) {
      const select = panel.querySelector(`[data-model-section="${section.id}"]`) as HTMLSelectElement;
      select.value = config[section.id];
      select.addEventListener("change", () => {
        writeModelConfig({ ...configOrDefaults(), [section.id]: select.value });
      });
    }
    panel.querySelector("[data-models-all]")?.addEventListener("change", (event) => {
      const value = (event.currentTarget as HTMLSelectElement).value;
      writeModelConfig({ guide: value, identifyUrl: value, identifyPhoto: value, makeCircuitWork: value });
      render();
    });
    panel.querySelector("[data-models-reset]")?.addEventListener("click", () => {
      localStorage.removeItem("diystudio-guide-models");
      if (catalog) writeModelConfig(catalog.defaults);
      render();
    });
  };

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    for (const button of document.querySelectorAll("[data-models]")) {
      button.textContent = open ? "Done Models" : "Models";
    }
    if (open) render();
  };

  const toggle = () => setOpen(Boolean(panel.hidden));

  for (const button of buttons) button.addEventListener("click", toggle);
  window.addEventListener("diystudio:toggle-models", toggle);
  window.addEventListener("diystudio:close-models", () => setOpen(false));
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) setOpen(false);
  });
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (panel.hidden) return;
      const path = event.composedPath();
      if (path.includes(panel)) return;
      if (path.some((node) => node instanceof HTMLElement && node.matches("[data-models]"))) return;
      setOpen(false);
    },
    true,
  );

  void loadModelCatalog()
    .then((next) => {
      catalog = next;
      if (!readModelConfig()) writeModelConfig(next.defaults);
      if (!panel.hidden) render();
    })
    .catch(() => {
      catalog = null;
    });
}
