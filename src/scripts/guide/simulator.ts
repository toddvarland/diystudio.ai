import { identifyComponent, makeCircuitWork, renderWireViz, simulateSpice } from "./api";
import { generateWireVizYaml, renderWireVizFallbackSvg, type WireVizBench } from "./wireviz";
import { buildFritzingFzzBytes, generateFritzingFz, renderFritzingSvg, type FritzingBench } from "./fritzing";
import {
  generateLtspiceAsc,
  generateLtspiceCir,
  renderLtspiceWaveformSvg,
  simulateLtspiceFallback,
  summarizeLtspice,
  type LtspiceBench,
  type SpicePoint,
} from "./ltspice";
import { modelFor } from "./models";
import { evaluateCircuit, isAutoDirectionRs485 } from "./circuit";
import { LabAudio } from "./lab/audio";
import type { Layout } from "./lab/layout";
import { createLab, hasWebGL, type BenchComponent, type HelperPart, type LabHandle } from "./lab/world";
import type { CircuitReport, CircuitState } from "./types";

const PARTS = [
  { id: "esp32", label: "ESP32" },
  { id: "resistor", label: "220 Ω" },
  { id: "led", label: "LED" },
  { id: "max485", label: "MAX485" },
];

const FALLBACK_PINS = [
  "esp32.3v3",
  "esp32.gnd",
  "esp32.vin",
  "esp32.gpio2",
  "esp32.gpio4",
  "esp32.gpio16",
  "esp32.gpio17",
  "res.a",
  "res.b",
  "led.anode",
  "led.cathode",
  "max.vcc",
  "max.gnd",
  "max.ro",
  "max.di",
  "max.de",
  "max.re",
  "max.a",
  "max.b",
  "hvac.x",
  "hvac.y",
  "hvac.e",
  "hvac.5v",
  "rail.pos",
  "rail.neg",
];

const WIRE_PRESETS: { id: string; label: string; parts: string[]; wires: [string, string][] }[] = [
  {
    id: "led-loop",
    label: "LED + 220 Ω loop",
    parts: ["esp32", "resistor", "led"],
    wires: [
      ["esp32.gpio2", "res.a"],
      ["res.b", "led.anode"],
      ["led.cathode", "esp32.gnd"],
    ],
  },
  {
    id: "max-power",
    label: "MAX485 power / GND",
    parts: ["esp32", "max485"],
    wires: [
      ["esp32.3v3", "max.vcc"],
      ["esp32.gnd", "max.gnd"],
    ],
  },
  {
    id: "uart",
    label: "UART TX/RX",
    parts: ["esp32", "max485"],
    wires: [
      ["esp32.gpio16", "max.ro"],
      ["esp32.gpio17", "max.di"],
    ],
  },
  {
    id: "direction",
    label: "DE/RE direction",
    parts: ["esp32", "max485"],
    wires: [
      ["esp32.gpio4", "max.de"],
      ["max.de", "max.re"],
    ],
  },
  {
    id: "xye",
    label: "XYE A/B",
    parts: ["max485"],
    wires: [
      ["max.a", "hvac.x"],
      ["max.b", "hvac.y"],
    ],
  },
  {
    id: "fault-resistor",
    label: "Test: missing resistor",
    parts: ["esp32", "led"],
    wires: [
      ["esp32.gpio2", "led.anode"],
      ["led.cathode", "esp32.gnd"],
    ],
  },
  {
    id: "fault-led",
    label: "Test: reversed LED",
    parts: ["esp32", "resistor", "led"],
    wires: [
      ["esp32.gpio2", "res.a"],
      ["res.b", "led.cathode"],
      ["led.anode", "esp32.gnd"],
    ],
  },
  {
    id: "fault-psu",
    label: "Test: reversed MAX485",
    parts: ["esp32", "max485"],
    wires: [
      ["esp32.3v3", "max.gnd"],
      ["esp32.gnd", "max.vcc"],
    ],
  },
  {
    id: "fault-uart",
    label: "Test: swapped UART",
    parts: ["esp32", "max485"],
    wires: [
      ["esp32.3v3", "max.vcc"],
      ["esp32.gnd", "max.gnd"],
      ["esp32.gpio16", "max.di"],
      ["esp32.gpio17", "max.ro"],
    ],
  },
];

export interface SimulatorHandle {
  getCircuit: () => CircuitState;
  setCircuit: (circuit: CircuitState) => void;
  setLockedHvac: (locked: boolean) => void;
  onChange: (handler: (circuit: CircuitState, report: CircuitReport, eventType: string) => void) => void;
  getComponents: () => Record<string, BenchComponent>;
  getBench: () => { components: Record<string, BenchComponent>; layout: Layout; dualBoard: boolean; helpers: HelperPart[]; removed: string[] };
  restoreBench: (bench: { components?: Record<string, BenchComponent>; layout?: Layout; dualBoard?: boolean; helpers?: HelperPart[]; removed?: string[] }) => void;
}

export function mountSimulator(root: HTMLElement): SimulatorHandle {
  let circuit: CircuitState = { placed: [], wires: [], usbPowered: false, acMarkedLive: false };
  let selectedPin: string | null = null;
  let hvacLocked = true;
  let wiringMode = false;
  let repositionMode = false;
  let repositionSelected = false;
  let replaceMode = false;
  let dualBoard = false;
  let dualManual = false;
  let components: Record<string, BenchComponent> = {};
  let helpers: HelperPart[] = [];
  let removed: string[] = [];
  let fixPlan: Awaited<ReturnType<typeof makeCircuitWork>> | null = null;
  let lastSafetyNotes: string[] = [];
  let wirevizYaml = "";
  let wirevizSvg = "";
  let fritzingXml = "";
  let fritzingSvg = "";
  let fritzingFzz: Uint8Array | null = null;
  let ltspiceAsc = "";
  let ltspiceCir = "";
  let ltspiceSvg = "";
  let photoPayload: { dataUrl: string; filename: string; hints: Record<string, number> } | null = null;
  let photoLoadPromise: Promise<void> | null = null;
  let selectedPhotoFile: File | null = null;
  let identified: Record<string, unknown> | null = null;
  let expanded = false;
  let changeHandler: ((circuit: CircuitState, report: CircuitReport, eventType: string) => void) | null = null;
  const audio = new LabAudio();
  let lab: LabHandle | null = null;

  root.innerHTML = `
    <div class="sim-shell" data-shell>
      <div class="sim-menu" role="toolbar" aria-label="Lab controls">
        <button type="button" class="guide-btn" data-expand>Expand Lab</button>
        <button type="button" class="guide-btn" data-wire-mode>Add Wiring</button>
        <button type="button" class="guide-btn" data-reposition>Reposition Component</button>
        <button type="button" class="guide-btn" data-replace>Replace Component</button>
        <button type="button" class="guide-btn" data-remove>Remove Component</button>
        <button type="button" class="guide-btn" data-fix>Make Circuit Work</button>
        <button type="button" class="guide-btn" data-wireviz>Create WireViz</button>
        <button type="button" class="guide-btn" data-fritzing>Create Fritzing</button>
        <button type="button" class="guide-btn" data-ltspice>Create LTspice</button>
        <button type="button" class="guide-btn" data-dual-board>Dual Board</button>
        <button type="button" class="guide-btn sim-clear" data-reset>Clear Wires</button>
        <button type="button" class="guide-btn ghost" data-preset="lab">Full Lab</button>
        <button type="button" class="guide-btn ghost" data-preset="overhead">Overhead</button>
        <button type="button" class="guide-btn ghost" data-preset="esp32">ESP32</button>
        <button type="button" class="guide-btn ghost" data-preset="max485">MAX485</button>
        <button type="button" class="guide-btn ghost" data-preset="meter">Meter</button>
        <button type="button" class="guide-btn ghost" data-usb>Plug in USB</button>
        <button type="button" class="guide-btn ghost" data-live-menu>Mark AC live</button>
        <button type="button" class="guide-btn ghost" data-mute>Sound on</button>
        <button type="button" class="guide-btn ghost" data-models>Models</button>
        <button type="button" class="guide-btn ghost" data-coach-drawer>Step / Coach</button>
        <span class="sim-pill" data-pill>Bench idle</span>
      </div>
      <div class="sim-toolbar">
        <div class="sim-parts" role="group" aria-label="Parts tray"></div>
        <div class="sim-actions">
          <button type="button" class="guide-btn ghost" data-live>Mark AC live</button>
        </div>
      </div>
      <p class="sim-help">Orbit with drag, zoom with scroll. Use Add Wiring to snap jumpers. Esc exits expanded view.</p>
      <div class="sim-stage">
        <canvas class="sim-canvas" data-canvas></canvas>
      <div class="sim-wire-palette" data-wire-palette hidden>
        <p>Wiring mode: click two pins in 3D, or add a prepared jumper set.</p>
        <div class="sim-wire-actions" data-wire-actions></div>
      </div>
      <div class="sim-wire-palette" data-reposition-palette hidden>
        <p>Reposition mode: click a placed part, then drag it, click the breadboard, rotate, or nudge.</p>
        <div class="sim-wire-actions">
          <button type="button" class="guide-btn ghost" data-rotate>Rotate 90°</button>
          <button type="button" class="guide-btn ghost" data-nudge="-0.0254,0">←</button>
          <button type="button" class="guide-btn ghost" data-nudge="0.0254,0">→</button>
          <button type="button" class="guide-btn ghost" data-nudge="0,-0.0254">↑</button>
          <button type="button" class="guide-btn ghost" data-nudge="0,0.0254">↓</button>
          <button type="button" class="guide-btn ghost" data-reset-layout>Reset Layout</button>
        </div>
      </div>
      <div class="sim-replace" data-replace-panel hidden>
        <div class="sim-replace-slots" data-replace-slots></div>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn ghost" data-replace-tab="url">Product URL</button>
          <button type="button" class="guide-btn ghost" data-replace-tab="photo">Attach Photo</button>
          <button type="button" class="guide-btn ghost" data-restore hidden>Restore Default</button>
        </div>
        <div data-replace-url>
          <label>Product page URL <input data-replace-url-input type="url" placeholder="https://www.adafruit.com/product/..." /></label>
          <label>Note <input data-replace-url-note type="text" placeholder="Optional note" /></label>
          <button type="button" class="guide-btn" data-identify-url>Identify from URL</button>
        </div>
        <div data-replace-photo hidden>
          <label class="sim-drop" data-drop>Drop a photo here, or choose an image
            <input data-replace-file type="file" accept="image/*,.heic,.heif" />
          </label>
          <img data-replace-thumb alt="Selected component photo" hidden />
          <label>Note <input data-replace-photo-note type="text" placeholder="Optional note, such as green LED" /></label>
          <button type="button" class="guide-btn" data-identify-photo>Identify from Photo</button>
        </div>
        <p class="sim-replace-status" data-replace-status></p>
        <div class="sim-replace-result" data-replace-result hidden></div>
      </div>
      <div class="sim-coach-drawer" data-coach-panel hidden></div>
      <div class="sim-fix" data-remove-panel hidden>
        <p>Remove a part from the breadboard. Its wires come off with it. Remaining parts stay where they are.</p>
        <div data-remove-list></div>
        <p><strong>Removed Components</strong></p>
        <div data-removed-list></div>
        <button type="button" class="guide-btn ghost" data-restore-all>Restore All</button>
      </div>
      <div class="sim-fix" data-fix-panel hidden>
        <p data-fix-status>Ask the AI Guide to make this bench work without changing parts you replaced.</p>
        <div data-fix-plan hidden></div>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn" data-apply-fix hidden>Apply to Bench</button>
          <button type="button" class="guide-btn ghost" data-cancel-fix>Cancel</button>
          <button type="button" class="guide-btn ghost" data-clear-helpers>Clear Added Parts</button>
        </div>
      </div>
      <div class="sim-fix sim-wireviz" data-wireviz-panel hidden>
        <p data-wireviz-status>Generate a WireViz diagram from the current bench.</p>
        <p class="sim-wireviz-badge" data-wireviz-badge hidden></p>
        <div class="sim-wireviz-svg" data-wireviz-svg hidden></div>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn ghost" data-wireviz-tab="diagram">Diagram</button>
          <button type="button" class="guide-btn ghost" data-wireviz-tab="yaml">WireViz YAML</button>
        </div>
        <pre class="sim-wireviz-yaml" data-wireviz-yaml hidden></pre>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn ghost" data-wireviz-copy>Copy YAML</button>
          <button type="button" class="guide-btn ghost" data-wireviz-yml>Download .yml</button>
          <button type="button" class="guide-btn ghost" data-wireviz-svg-dl>Download .svg</button>
          <button type="button" class="guide-btn" data-wireviz-regen>Regenerate</button>
        </div>
      </div>
      <div class="sim-fix sim-wireviz" data-fritzing-panel hidden>
        <p data-fritzing-status>Generate a Fritzing breadboard sketch from the current bench.</p>
        <div class="sim-wireviz-svg" data-fritzing-svg hidden></div>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn ghost" data-fritzing-tab="diagram">Diagram</button>
          <button type="button" class="guide-btn ghost" data-fritzing-tab="xml">Fritzing .fz XML</button>
        </div>
        <pre class="sim-wireviz-yaml" data-fritzing-xml hidden></pre>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn" data-fritzing-fzz>Download .fzz</button>
          <button type="button" class="guide-btn ghost" data-fritzing-fz>Download .fz</button>
          <button type="button" class="guide-btn ghost" data-fritzing-svg-dl>Download .svg</button>
          <button type="button" class="guide-btn ghost" data-fritzing-copy>Copy XML</button>
          <button type="button" class="guide-btn" data-fritzing-regen>Regenerate</button>
        </div>
      </div>
      <div class="sim-fix sim-wireviz" data-ltspice-panel hidden>
        <p data-ltspice-status>Generate an LTspice transient from the current bench.</p>
        <p class="sim-wireviz-badge" data-ltspice-badge hidden></p>
        <div data-ltspice-metrics></div>
        <div class="sim-wireviz-svg" data-ltspice-svg hidden></div>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn ghost" data-ltspice-tab="plot">Waveform</button>
          <button type="button" class="guide-btn ghost" data-ltspice-tab="asc">LTspice .asc</button>
          <button type="button" class="guide-btn ghost" data-ltspice-tab="cir">SPICE .cir</button>
        </div>
        <pre class="sim-wireviz-yaml" data-ltspice-asc hidden></pre>
        <pre class="sim-wireviz-yaml" data-ltspice-cir hidden></pre>
        <div class="sim-replace-tabs">
          <button type="button" class="guide-btn" data-ltspice-asc-dl>Download .asc</button>
          <button type="button" class="guide-btn ghost" data-ltspice-cir-dl>Download .cir</button>
          <button type="button" class="guide-btn ghost" data-ltspice-svg-dl>Download .svg</button>
          <button type="button" class="guide-btn ghost" data-ltspice-copy>Copy .cir</button>
          <button type="button" class="guide-btn" data-ltspice-regen>Regenerate</button>
        </div>
      </div>
        <div class="sim-tooltip" data-tooltip hidden></div>
        <p class="sim-fallback" data-fallback hidden>This browser has no WebGL, so the 3D lab cannot start. Use the HUD pin buttons below to keep wiring.</p>
        <div class="sim-fallback-pins" data-fallback-pins hidden></div>
      </div>
      <div class="sim-status" data-status></div>
    </div>
  `;

  const shell = root.querySelector("[data-shell]") as HTMLElement;
  const partsEl = root.querySelector(".sim-parts") as HTMLElement;
  const statusEl = root.querySelector("[data-status]") as HTMLElement;
  const tooltipEl = root.querySelector("[data-tooltip]") as HTMLElement;
  const usbBtn = root.querySelector("[data-usb]") as HTMLButtonElement;
  const liveBtn = root.querySelector("[data-live]") as HTMLButtonElement;
  const liveMenuBtn = root.querySelector("[data-live-menu]") as HTMLButtonElement;
  const canvas = root.querySelector("[data-canvas]") as HTMLCanvasElement;
  const expandBtn = root.querySelector("[data-expand]") as HTMLButtonElement;
  const wireBtn = root.querySelector("[data-wire-mode]") as HTMLButtonElement;
  const repositionBtn = root.querySelector("[data-reposition]") as HTMLButtonElement;
  const replaceBtn = root.querySelector("[data-replace]") as HTMLButtonElement;
  const replacePanel = root.querySelector("[data-replace-panel]") as HTMLElement;
  const fixBtn = root.querySelector("[data-fix]") as HTMLButtonElement;
  const fixPanel = root.querySelector("[data-fix-panel]") as HTMLElement;
  const wirevizBtn = root.querySelector("[data-wireviz]") as HTMLButtonElement;
  const wirevizPanel = root.querySelector("[data-wireviz-panel]") as HTMLElement;
  const fritzingBtn = root.querySelector("[data-fritzing]") as HTMLButtonElement;
  const fritzingPanel = root.querySelector("[data-fritzing-panel]") as HTMLElement;
  const ltspiceBtn = root.querySelector("[data-ltspice]") as HTMLButtonElement;
  const ltspicePanel = root.querySelector("[data-ltspice-panel]") as HTMLElement;
  const removeBtn = root.querySelector("[data-remove]") as HTMLButtonElement;
  const removePanel = root.querySelector("[data-remove-panel]") as HTMLElement;
  const repositionPalette = root.querySelector("[data-reposition-palette]") as HTMLElement;
  const palette = root.querySelector("[data-wire-palette]") as HTMLElement;
  const wireActions = root.querySelector("[data-wire-actions]") as HTMLElement;
  const coachPanel = root.querySelector("[data-coach-panel]") as HTMLElement;
  const menuEl = root.querySelector(".sim-menu") as HTMLElement;
  const pill = root.querySelector("[data-pill]") as HTMLElement;

  for (const part of PARTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "guide-btn ghost";
    button.dataset.part = part.id;
    button.textContent = `Place ${part.label}`;
    button.addEventListener("click", () => placePart(part.id));
    partsEl.append(button);
  }

  for (const preset of WIRE_PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "guide-btn ghost";
    button.textContent = preset.label;
    button.addEventListener("click", () => addPreset(preset));
    wireActions.append(button);
  }
  const paletteClear = document.createElement("button");
  paletteClear.type = "button";
  paletteClear.className = "guide-btn sim-clear";
  paletteClear.dataset.reset = "palette";
  paletteClear.textContent = "Clear Wires";
  wireActions.append(paletteClear);

  usbBtn.addEventListener("click", () => {
    circuit.usbPowered = !circuit.usbPowered;
    if (circuit.usbPowered) audio.chime();
    emit(circuit.usbPowered ? "usb-on" : "usb-off");
  });
  const toggleLive = () => {
    circuit.acMarkedLive = !circuit.acMarkedLive;
    emit(circuit.acMarkedLive ? "ac-live" : "ac-isolated");
  };
  liveBtn.addEventListener("click", toggleLive);
  liveMenuBtn.addEventListener("click", toggleLive);
  root.querySelectorAll("[data-reset]").forEach((button) => {
    button.addEventListener("click", clearWires);
  });
  root.querySelector("[data-mute]")?.addEventListener("click", (event) => {
    const muted = audio.toggle();
    (event.currentTarget as HTMLButtonElement).textContent = muted ? "Sound off" : "Sound on";
  });
  root.querySelectorAll("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => lab?.setPreset((button as HTMLElement).dataset.preset || "lab"));
  });
  expandBtn.addEventListener("click", () => setExpanded(!expanded));
  wireBtn.addEventListener("click", () => setWiringMode(!wiringMode));
  repositionBtn.addEventListener("click", () => setRepositionMode(!repositionMode));
  replaceBtn.addEventListener("click", () => setReplaceMode(!replaceMode));
  fixBtn.addEventListener("click", () => {
    if (!fixPanel.hidden) closeFixDrawer();
    else void openFixDrawer();
  });
  wirevizBtn.addEventListener("click", () => {
    if (!wirevizPanel.hidden) closeWireVizDrawer();
    else void openWireVizDrawer();
  });
  wirevizPanel.querySelectorAll("[data-wireviz-tab]").forEach((button) => {
    button.addEventListener("click", () => setWireVizTab((button as HTMLElement).dataset.wirevizTab || "diagram"));
  });
  wirevizPanel.querySelector("[data-wireviz-copy]")?.addEventListener("click", () => {
    void navigator.clipboard.writeText(wirevizYaml);
    (wirevizPanel.querySelector("[data-wireviz-status]") as HTMLElement).textContent = "Copied WireViz YAML.";
  });
  wirevizPanel.querySelector("[data-wireviz-yml]")?.addEventListener("click", () => downloadText("bench-wireviz.yml", wirevizYaml, "text/yaml"));
  wirevizPanel.querySelector("[data-wireviz-svg-dl]")?.addEventListener("click", () => downloadText("bench-wireviz.svg", wirevizSvg, "image/svg+xml"));
  wirevizPanel.querySelector("[data-wireviz-regen]")?.addEventListener("click", () => {
    void openWireVizDrawer();
  });
  fritzingBtn.addEventListener("click", () => {
    if (!fritzingPanel.hidden) closeFritzingDrawer();
    else openFritzingDrawer();
  });
  fritzingPanel.querySelectorAll("[data-fritzing-tab]").forEach((button) => {
    button.addEventListener("click", () => setFritzingTab((button as HTMLElement).dataset.fritzingTab || "diagram"));
  });
  fritzingPanel.querySelector("[data-fritzing-copy]")?.addEventListener("click", () => {
    void navigator.clipboard.writeText(fritzingXml);
    (fritzingPanel.querySelector("[data-fritzing-status]") as HTMLElement).textContent = "Copied Fritzing XML.";
  });
  fritzingPanel.querySelector("[data-fritzing-fzz]")?.addEventListener("click", () => {
    if (fritzingFzz) downloadBytes("bench-fritzing.fzz", fritzingFzz, "application/zip");
  });
  fritzingPanel.querySelector("[data-fritzing-fz]")?.addEventListener("click", () => downloadText("bench-fritzing.fz", fritzingXml, "application/xml"));
  fritzingPanel.querySelector("[data-fritzing-svg-dl]")?.addEventListener("click", () => downloadText("bench-fritzing.svg", fritzingSvg, "image/svg+xml"));
  fritzingPanel.querySelector("[data-fritzing-regen]")?.addEventListener("click", () => openFritzingDrawer());
  ltspiceBtn.addEventListener("click", () => {
    if (!ltspicePanel.hidden) closeLtspiceDrawer();
    else void openLtspiceDrawer();
  });
  ltspicePanel.querySelectorAll("[data-ltspice-tab]").forEach((button) => {
    button.addEventListener("click", () => setLtspiceTab((button as HTMLElement).dataset.ltspiceTab || "plot"));
  });
  ltspicePanel.querySelector("[data-ltspice-copy]")?.addEventListener("click", () => {
    void navigator.clipboard.writeText(ltspiceCir);
    (ltspicePanel.querySelector("[data-ltspice-status]") as HTMLElement).textContent = "Copied SPICE netlist.";
  });
  ltspicePanel.querySelector("[data-ltspice-asc-dl]")?.addEventListener("click", () => downloadText("bench-ltspice.asc", ltspiceAsc, "text/plain"));
  ltspicePanel.querySelector("[data-ltspice-cir-dl]")?.addEventListener("click", () => downloadText("bench-ltspice.cir", ltspiceCir, "text/plain"));
  ltspicePanel.querySelector("[data-ltspice-svg-dl]")?.addEventListener("click", () => downloadText("bench-ltspice.svg", ltspiceSvg, "image/svg+xml"));
  ltspicePanel.querySelector("[data-ltspice-regen]")?.addEventListener("click", () => {
    void openLtspiceDrawer();
  });
  removeBtn.addEventListener("click", () => setRemoveMode(Boolean(removePanel.hidden)));
  root.querySelector("[data-models]")?.addEventListener("click", () => {
    closeDrawers();
    window.dispatchEvent(new Event("diystudio:toggle-models"));
  });
  removePanel.querySelector("[data-restore-all]")?.addEventListener("click", () => restoreAll());
  fixPanel.querySelector("[data-cancel-fix]")?.addEventListener("click", () => closeFixDrawer());
  fixPanel.querySelector("[data-apply-fix]")?.addEventListener("click", () => applyFixPlan());
  fixPanel.querySelector("[data-clear-helpers]")?.addEventListener("click", () => clearHelpers());
  root.querySelector("button[data-dual-board]")?.addEventListener("click", () => {
    dualManual = true;
    dualBoard = !dualBoard;
    lab?.setDualBoard(dualBoard, components.esp32?.specs?.rowSpan ?? 9);
    (root.querySelector("button[data-dual-board]") as HTMLButtonElement).textContent = dualBoard ? "Single Board" : "Dual Board";
    shell.dataset.dualBoard = dualBoard ? "true" : "false";
  });
  wireReplacePanel();
  root.querySelector("[data-rotate]")?.addEventListener("click", () => {
    lab?.rotateSelected();
  });
  root.querySelectorAll("[data-nudge]").forEach((button) => {
    button.addEventListener("click", () => {
      const [dx, dz] = ((button as HTMLElement).dataset.nudge || "0,0").split(",").map(Number);
      lab?.nudgeSelected(dx, dz);
    });
  });
  root.querySelector("[data-reset-layout]")?.addEventListener("click", () => {
    lab?.resetLayout();
    clearHelpers(false);
  });
  root.querySelector("[data-coach-drawer]")?.addEventListener("click", () => {
    const opening = coachPanel.hidden;
    closeDrawers();
    if (opening) {
      coachPanel.hidden = false;
      refreshCoachDrawer();
    }
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (anyDrawerOpen()) closeDrawers();
    else if (expanded) setExpanded(false);
  });
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!anyDrawerOpen()) return;
      const path = event.composedPath();
      if (path.includes(menuEl)) return;
      if (openDrawers().some((drawer) => path.includes(drawer))) return;
      if ((wiringMode || repositionMode) && path.includes(canvas)) return;
      closeDrawers();
    },
    true,
  );
  window.addEventListener("resize", () => lab?.resize());

  if (hasWebGL()) {
    lab = createLab(
      canvas,
      {
        onPin: handlePin,
        onPart: (partId) => {
          if (partId === "hvac") return;
          if (removed.includes(partId)) return;
          if (repositionMode) {
            if (!circuit.placed.includes(partId)) return;
            repositionSelected = true;
            lab?.selectPart(partId);
            statusEl.textContent = `Selected ${partId}. Drag it, click the breadboard, or use Rotate / nudge.`;
            return;
          }
          placePart(partId);
        },
        onLayout: (layout) => {
          circuit.autoDirection = isAutoDirectionRs485(components.max485);
          changeHandler?.(structuredClone(circuit), evaluateCircuit(circuit), "reposition-part");
          const payload = { type: "reposition-part", at: new Date().toISOString(), layout, circuit };
          window.dispatchEvent(new CustomEvent("diystudio:gamestate", { detail: payload }));
        },
        onWire: (wireId) => {
          circuit.wires = circuit.wires.filter((wire) => wire.id !== wireId);
          emit("remove-wire");
        },
        onHover: (label) => {
          tooltipEl.hidden = !label;
          tooltipEl.textContent = label ?? "";
        },
        onPointerHit: (kind) => {
          if (wiringMode && kind !== "pin" && kind !== "wire") closeDrawers();
          if (repositionMode && kind !== "pin" && kind !== "part" && !(kind === "breadboard" && repositionSelected)) closeDrawers();
        },
      },
      audio,
    );
  } else {
    canvas.hidden = true;
    (root.querySelector("[data-fallback]") as HTMLElement).hidden = false;
    const pinWrap = root.querySelector("[data-fallback-pins]") as HTMLElement;
    pinWrap.hidden = false;
    for (const pin of FALLBACK_PINS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "guide-btn ghost";
      button.textContent = pin;
      button.addEventListener("click", () => handlePin(pin));
      pinWrap.append(button);
    }
  }

  function setExpanded(next: boolean) {
    expanded = next;
    shell.classList.toggle("is-expanded", expanded);
    document.body.classList.toggle("lab-expanded", expanded);
    expandBtn.textContent = expanded ? "Exit Full View" : "Expand Lab";
    requestAnimationFrame(() => {
      lab?.resize();
      if (expanded) lab?.frameBench();
      requestAnimationFrame(() => lab?.resize());
    });
  }

  function openDrawers(): HTMLElement[] {
    return [palette, repositionPalette, replacePanel, removePanel, fixPanel, wirevizPanel, fritzingPanel, ltspicePanel, coachPanel].filter((drawer) => !drawer.hidden);
  }

  function anyDrawerOpen(): boolean {
    return wiringMode || repositionMode || replaceMode || openDrawers().length > 0;
  }

  function closeDrawers() {
    if (wiringMode) setWiringMode(false);
    if (repositionMode) setRepositionMode(false);
    if (replaceMode) setReplaceMode(false);
    if (!removePanel.hidden) setRemoveMode(false);
    if (!fixPanel.hidden) closeFixDrawer();
    if (!wirevizPanel.hidden) closeWireVizDrawer();
    if (!fritzingPanel.hidden) closeFritzingDrawer();
    if (!ltspicePanel.hidden) closeLtspiceDrawer();
    coachPanel.hidden = true;
    window.dispatchEvent(new Event("diystudio:close-models"));
  }

  function setWiringMode(next: boolean) {
    wiringMode = next;
    if (next) {
      setRepositionMode(false);
      setReplaceMode(false);
      if (!removePanel.hidden) setRemoveMode(false);
      if (!fixPanel.hidden) closeFixDrawer();
      if (!wirevizPanel.hidden) closeWireVizDrawer();
    if (!fritzingPanel.hidden) closeFritzingDrawer();
    if (!ltspicePanel.hidden) closeLtspiceDrawer();
      coachPanel.hidden = true;
    }
    selectedPin = null;
    palette.hidden = !wiringMode;
    wireBtn.textContent = wiringMode ? "Done Wiring" : "Add Wiring";
    sync();
  }

  function setRepositionMode(next: boolean) {
    repositionMode = next;
    if (!next) repositionSelected = false;
    if (next && wiringMode) {
      wiringMode = false;
      palette.hidden = true;
      wireBtn.textContent = "Add Wiring";
      selectedPin = null;
    }
    if (next) {
      setReplaceMode(false);
      if (!removePanel.hidden) setRemoveMode(false);
      if (!fixPanel.hidden) closeFixDrawer();
      if (!wirevizPanel.hidden) closeWireVizDrawer();
    if (!fritzingPanel.hidden) closeFritzingDrawer();
    if (!ltspicePanel.hidden) closeLtspiceDrawer();
      coachPanel.hidden = true;
    }
    repositionPalette.hidden = !repositionMode;
    repositionBtn.textContent = repositionMode ? "Done Repositioning" : "Reposition Component";
    lab?.setRepositionMode(repositionMode);
    sync();
  }

  function pinPart(pin: string): string {
    if (pin.startsWith("esp32")) return "esp32";
    if (pin.startsWith("res")) return "resistor";
    if (pin.startsWith("led")) return "led";
    if (pin.startsWith("max")) return "max485";
    if (pin.startsWith("hvac")) return "hvac";
    if (pin.startsWith("rail")) return "rail";
    return helpers.find((helper) => helper.pins.some((item) => item.id === pin))?.id ?? pin;
  }

  function placePart(partId: string) {
    if (removed.includes(partId)) {
      restorePart(partId);
      return;
    }
    if (!circuit.placed.includes(partId)) {
      circuit.placed = [...circuit.placed, partId];
      audio.snap();
      emit("place-part");
    }
  }

  function handlePin(pin: string) {
    const part = pinPart(pin);
    if (removed.includes(part)) return;
    if (part !== "hvac" && part !== "rail" && !circuit.placed.includes(part)) return;
    if (part === "hvac" && hvacLocked) {
      statusEl.textContent = "XYE terminals stay locked until the isolation gate is confirmed.";
      return;
    }
    if (repositionMode) return;
    if (!wiringMode) setWiringMode(true);
    if (!selectedPin) {
      selectedPin = pin;
      sync();
      return;
    }
    if (selectedPin === pin) {
      selectedPin = null;
      sync();
      return;
    }
    circuit.wires = [...circuit.wires, { id: crypto.randomUUID(), from: selectedPin, to: pin }];
    selectedPin = null;
    audio.snap();
    emit("add-wire");
  }

  function addPreset(preset: (typeof WIRE_PRESETS)[number]) {
    if (preset.id === "xye" && hvacLocked) {
      statusEl.textContent = "XYE terminals stay locked until the isolation gate is confirmed.";
      return;
    }
    if (preset.parts.some((part) => removed.includes(part))) {
      statusEl.textContent = "Restore the removed parts before adding that jumper set.";
      return;
    }
    for (const part of preset.parts) {
      if (!circuit.placed.includes(part)) circuit.placed = [...circuit.placed, part];
    }
    for (const [from, to] of preset.wires) {
      const exists = circuit.wires.some(
        (item) => (item.from === from && item.to === to) || (item.from === to && item.to === from),
      );
      if (!exists) circuit.wires = [...circuit.wires, { id: crypto.randomUUID(), from, to }];
    }
    audio.snap();
    emit("add-wire");
  }

  function clearWires() {
    circuit.wires = [];
    selectedPin = null;
    emit("clear-wires");
  }

  function emit(eventType: string) {
    circuit.autoDirection = isAutoDirectionRs485(components.max485);
    const report = evaluateCircuit(circuit);
    if (report.faults.length && circuit.usbPowered) audio.buzz();
    sync();
    changeHandler?.(structuredClone(circuit), report, eventType);
  }

  function refreshCoachDrawer() {
    const step = document.querySelector("[data-step-title]")?.textContent ?? "Current step";
    const instruction = document.querySelector("[data-step-instruction]")?.textContent ?? "";
    const coach = document.querySelector("[data-coach]")?.textContent ?? "";
    coachPanel.innerHTML = `<strong>${step}</strong><p>${instruction}</p><p>${coach}</p>`;
  }

  function sync() {
    circuit.autoDirection = isAutoDirectionRs485(components.max485);
    const report = evaluateCircuit(circuit);
    usbBtn.textContent = circuit.usbPowered ? "Unplug USB" : "Plug in USB";
    liveBtn.textContent = circuit.acMarkedLive ? "Mark AC isolated" : "Mark AC live";
    liveMenuBtn.textContent = liveBtn.textContent;
    statusEl.textContent = report.faults[0]
      ? report.faults[0]
      : report.ledLit
        ? "LED is lit. GPIO2 is driving a safe current."
        : wiringMode && selectedPin
          ? "Wiring mode: click the second pin to snap the jumper."
          : wiringMode
            ? "Wiring mode: click the first pin, or pick a jumper set."
            : repositionMode
              ? "Reposition mode: click a placed part, then drag, click the breadboard, rotate, or nudge."
              : "Bench is idle. Follow the current step.";
    statusEl.dataset.tone = report.faults.length ? "fault" : report.ledLit ? "ok" : "idle";
    pill.textContent = statusEl.textContent;
    pill.dataset.tone = statusEl.dataset.tone;
    lab?.setRemoved(removed);
    lab?.sync(structuredClone(circuit), report, selectedPin, hvacLocked, wiringMode);
    if (!coachPanel.hidden) refreshCoachDrawer();
  }

  sync();

  return {
    getCircuit: () => structuredClone(circuit),
    setCircuit: (next) => {
      circuit = structuredClone(next);
      sync();
    },
    setLockedHvac: (locked) => {
      hvacLocked = locked;
      sync();
    },
    onChange: (handler) => {
      changeHandler = handler;
    },
    getComponents: () => structuredClone(components),
    getBench: () => ({
      components: structuredClone(components),
      layout: lab?.getLayout() ?? {},
      dualBoard,
      helpers: structuredClone(helpers),
      removed: [...removed],
    }),
    restoreBench: (bench) => {
      components = structuredClone(bench.components ?? {});
      helpers = structuredClone(bench.helpers ?? []);
      removed = [...(bench.removed ?? [])];
      dualBoard = Boolean(bench.dualBoard);
      lab?.setDualBoard(dualBoard, components.esp32?.specs?.rowSpan ?? 9);
      lab?.applyComponents(components);
      lab?.setHelpers(helpers, bench.layout);
      if (bench.layout) lab?.setLayout(bench.layout);
      (root.querySelector("button[data-dual-board]") as HTMLButtonElement).textContent = dualBoard ? "Single Board" : "Dual Board";
      shell.dataset.dualBoard = dualBoard ? "true" : "false";
      renderReplaceSlots();
      sync();
    },
  };

  function setReplaceMode(next: boolean) {
    replaceMode = next;
    if (next) {
      if (wiringMode) {
        wiringMode = false;
        palette.hidden = true;
        wireBtn.textContent = "Add Wiring";
      }
      if (repositionMode) {
        repositionMode = false;
        repositionPalette.hidden = true;
        repositionBtn.textContent = "Reposition Component";
        lab?.setRepositionMode(false);
      }
      if (!removePanel.hidden) setRemoveMode(false);
      if (!fixPanel.hidden) closeFixDrawer();
      if (!wirevizPanel.hidden) closeWireVizDrawer();
    if (!fritzingPanel.hidden) closeFritzingDrawer();
    if (!ltspicePanel.hidden) closeLtspiceDrawer();
      coachPanel.hidden = true;
    }
    replacePanel.hidden = !replaceMode;
    replaceBtn.textContent = replaceMode ? "Done Replacing" : "Replace Component";
    renderReplaceSlots();
  }

  function selectedSlot(): string {
    return (replacePanel.querySelector("[data-slot].is-active") as HTMLElement | null)?.dataset.slot || "esp32";
  }

  function renderReplaceSlots(activeSlot = selectedSlot()) {
    const wrap = replacePanel.querySelector("[data-replace-slots]") as HTMLElement;
    wrap.innerHTML = "";
    for (const part of PARTS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "guide-btn ghost";
      button.dataset.slot = part.id;
      const name = components[part.id]?.name || part.label;
      button.textContent = name.length > 18 ? `${name.slice(0, 16)}…` : name;
      button.title = name;
      if (part.id === activeSlot) button.classList.add("is-active");
      button.addEventListener("click", () => selectReplaceSlot(part.id));
      wrap.append(button);
    }
    (replacePanel.querySelector("[data-restore]") as HTMLElement).hidden = !components[activeSlot];
  }

  function selectReplaceSlot(slot: string) {
    replacePanel.querySelectorAll("[data-slot]").forEach((item) => {
      item.classList.toggle("is-active", (item as HTMLElement).dataset.slot === slot);
    });
    (replacePanel.querySelector("[data-restore]") as HTMLElement).hidden = !components[slot];
    clearIdentifyResult();
    (replacePanel.querySelector("[data-replace-url-input]") as HTMLInputElement).value = "";
    (replacePanel.querySelector("[data-replace-url-note]") as HTMLInputElement).value = "";
    (replacePanel.querySelector("[data-replace-photo-note]") as HTMLInputElement).value = "";
    (replacePanel.querySelector("[data-replace-status]") as HTMLElement).textContent = "";
    replacePanel.scrollTop = 0;
  }

  function wireReplacePanel() {
    renderReplaceSlots();
    replacePanel.querySelectorAll("[data-replace-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        const tab = (button as HTMLElement).dataset.replaceTab;
        (replacePanel.querySelector("[data-replace-url]") as HTMLElement).hidden = tab !== "url";
        (replacePanel.querySelector("[data-replace-photo]") as HTMLElement).hidden = tab !== "photo";
        clearIdentifyResult();
      });
    });
    replacePanel.querySelector("[data-identify-url]")?.addEventListener("click", () => {
      void runIdentify("url");
    });
    replacePanel.querySelector("[data-identify-photo]")?.addEventListener("click", () => {
      void runIdentify("photo");
    });
    replacePanel.querySelector("[data-restore]")?.addEventListener("click", () => {
      const slot = selectedSlot();
      delete components[slot];
      if (slot === "esp32" && !dualManual) dualBoard = false;
      lab?.setDualBoard(dualBoard, components.esp32?.specs?.rowSpan ?? 9);
      lab?.applyComponents(components);
      (root.querySelector("button[data-dual-board]") as HTMLButtonElement).textContent = dualBoard ? "Single Board" : "Dual Board";
      shell.dataset.dualBoard = dualBoard ? "true" : "false";
      renderReplaceSlots();
      emitReplace(slot, null);
    });
    const fileInput = replacePanel.querySelector("[data-replace-file]") as HTMLInputElement;
    const drop = replacePanel.querySelector("[data-drop]") as HTMLElement;
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (file) startPhotoLoad(file);
    });
    drop.addEventListener("dragover", (event) => event.preventDefault());
    drop.addEventListener("drop", (event) => {
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (file) startPhotoLoad(file);
    });
  }

  function startPhotoLoad(file: File) {
    selectedPhotoFile = file;
    photoPayload = null;
    photoLoadPromise = loadPhoto(file);
  }

  async function loadPhoto(file: File) {
    const status = replacePanel.querySelector("[data-replace-status]") as HTMLElement;
    status.textContent = looksLikeHeic(file) ? "Converting HEIC photo…" : "Loading photo…";
    try {
      photoPayload = await compressPhoto(file);
      const thumb = replacePanel.querySelector("[data-replace-thumb]") as HTMLImageElement;
      thumb.src = photoPayload.dataUrl;
      thumb.hidden = false;
      status.textContent = "Photo ready. Click Identify from Photo.";
    } catch (error) {
      photoPayload = null;
      const thumb = replacePanel.querySelector("[data-replace-thumb]") as HTMLImageElement;
      thumb.hidden = true;
      status.textContent = error instanceof Error ? error.message : `This browser couldn't decode ${file.name}.`;
    }
  }

  async function runIdentify(mode: "url" | "photo") {
    const status = replacePanel.querySelector("[data-replace-status]") as HTMLElement;
    try {
      if (mode === "photo") {
        if (photoLoadPromise) await photoLoadPromise;
        const fileInput = replacePanel.querySelector("[data-replace-file]") as HTMLInputElement;
        const fallbackFile = selectedPhotoFile ?? fileInput.files?.[0] ?? null;
        if (!photoPayload && fallbackFile) {
          photoLoadPromise = loadPhoto(fallbackFile);
          await photoLoadPromise;
        }
        if (!photoPayload?.dataUrl) {
          status.textContent = fallbackFile
            ? status.textContent || "This browser couldn't decode that photo."
            : "Choose or drop a photo first.";
          return;
        }
      }
      clearIdentifyResult();
      status.textContent = "Identifying…";
      const slot = selectedSlot();
      const payload =
        mode === "url"
          ? {
              slot,
              mode,
              url: (replacePanel.querySelector("[data-replace-url-input]") as HTMLInputElement).value,
              note: (replacePanel.querySelector("[data-replace-url-note]") as HTMLInputElement).value,
            }
          : {
              slot,
              mode,
              imageDataUrl: photoPayload?.dataUrl,
              filename: photoPayload?.filename,
              imageHints: photoPayload?.hints,
              note: (replacePanel.querySelector("[data-replace-photo-note]") as HTMLInputElement).value,
            };
      identified = await identifyComponent({
        ...payload,
        model: modelFor(mode === "photo" ? "identifyPhoto" : "identifyUrl"),
      });
      renderIdentifyResult(identified);
      status.textContent = String(identified.message ?? "Review the identification, then apply it.");
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Identification failed.";
    }
  }

  function renderIdentifyResult(result: Record<string, unknown>) {
    const box = replacePanel.querySelector("[data-replace-result]") as HTMLElement;
    const specs = (result.specs ?? {}) as Record<string, unknown>;
    const warnings = Array.isArray(result.warnings) ? result.warnings : [];
    const presets = Array.isArray(result.presets) ? result.presets : [];
    box.hidden = false;
    box.innerHTML = `
      <p><strong data-id-name>${escapeHtml(String(result.name ?? ""))}</strong> · ${escapeHtml(String(result.category ?? ""))}</p>
      <p>Confidence: ${escapeHtml(String(result.confidence ?? ""))} · Source: ${escapeHtml(String(result.source ?? ""))}</p>
      ${result.slotMismatch ? `<p class="sim-replace-warn" data-slot-mismatch>${escapeHtml(String(result.mismatchMessage ?? "This part belongs in a different slot."))}</p><button type="button" class="guide-btn" data-switch-slot>Apply to ${escapeHtml(String(result.category ?? "matching slot"))}</button>` : ""}
      <label>Part name <input data-edit-name value="${escapeAttr(String(result.name ?? ""))}" /></label>
      <label>Logic voltage <input data-edit-voltage value="${escapeAttr(String(specs.logicVoltage ?? ""))}" /></label>
      <label>${result.slot === "esp32" || result.slot === "max485" ? "Pins / side" : "Pin count"} <input data-edit-pins value="${escapeAttr(String(specs.pinCount ?? ""))}" /></label>
      <label>Row span <input data-edit-span value="${escapeAttr(String(specs.rowSpan ?? ""))}" /></label>
      <label>Resistance Ω <input data-edit-ohms value="${escapeAttr(String(specs.resistanceOhms ?? ""))}" /></label>
      <label>LED color <input data-edit-color value="${escapeAttr(String(specs.ledColor ?? ""))}" /></label>
      ${warnings.map((warning) => `<p class="sim-replace-warn">${escapeHtml(String(warning))}</p>`).join("")}
      <div class="sim-replace-presets">${presets
        .map((preset, index) => `<button type="button" class="guide-btn ghost" data-preset-pick="${index}">${escapeHtml(String((preset as { name?: string }).name ?? "Preset"))}</button>`)
        .join("")}</div>
      <button type="button" class="guide-btn" data-apply-replace>Apply Replacement</button>
      <button type="button" class="guide-btn ghost" data-cancel-replace>Cancel</button>
    `;
    box.querySelector("[data-apply-replace]")?.addEventListener("click", applyReplacement);
    box.querySelector("[data-switch-slot]")?.addEventListener("click", () => {
      const slot = String(result.slot ?? "");
      replacePanel.querySelectorAll("[data-slot]").forEach((item) => item.classList.toggle("is-active", (item as HTMLElement).dataset.slot === slot));
      identified = result;
      renderIdentifyResult({ ...result, slotMismatch: false });
    });
    box.querySelector("[data-cancel-replace]")?.addEventListener("click", () => {
      box.hidden = true;
      identified = null;
    });
    box.querySelectorAll("[data-preset-pick]").forEach((button) => {
      button.addEventListener("click", () => {
        const preset = presets[Number((button as HTMLElement).dataset.presetPick)] as { name: string; specs: Record<string, unknown> };
        identified = { ...result, name: preset.name, specs: preset.specs, confidence: "medium" };
        renderIdentifyResult(identified);
      });
    });
  }

  function clearIdentifyResult() {
    identified = null;
    const box = replacePanel.querySelector("[data-replace-result]") as HTMLElement;
    box.hidden = true;
    box.innerHTML = "";
  }

  function applyReplacement() {
    if (!identified) return;
    const box = replacePanel.querySelector("[data-replace-result]") as HTMLElement;
    const slot = String(identified.slot ?? selectedSlot());
    if (removed.includes(slot)) {
      (replacePanel.querySelector("[data-replace-status]") as HTMLElement).textContent = "Restore that component before replacing it.";
      return;
    }
    const name = (box.querySelector("[data-edit-name]") as HTMLInputElement).value.trim() || String(identified.name ?? slot);
    const specs = {
      logicVoltage: (box.querySelector("[data-edit-voltage]") as HTMLInputElement).value.trim() || undefined,
      pinCount: Number((box.querySelector("[data-edit-pins]") as HTMLInputElement).value) || undefined,
      rowSpan: Number((box.querySelector("[data-edit-span]") as HTMLInputElement).value) || undefined,
      resistanceOhms: Number((box.querySelector("[data-edit-ohms]") as HTMLInputElement).value) || undefined,
      ledColor: (box.querySelector("[data-edit-color]") as HTMLInputElement).value.trim() || undefined,
      pcbColor: ((identified.specs ?? {}) as { pcbColor?: string }).pcbColor,
      autoDirection: slot === "max485" ? isAutoDirectionRs485({ name, specs: { logicVoltage: (box.querySelector("[data-edit-voltage]") as HTMLInputElement).value.trim() || undefined } }) : undefined,
    };
    components[slot] = { name, specs, source: identified.source, confidence: identified.confidence, userReplaced: true };
    if (!circuit.placed.includes(slot)) circuit.placed = [...circuit.placed, slot];
    if (slot === "esp32" && (specs.rowSpan ?? 9) >= 10) dualBoard = true;
    if (slot === "esp32") lab?.setDualBoard(dualBoard, specs.rowSpan ?? 9);
    lab?.applyComponents(components);
    (root.querySelector("button[data-dual-board]") as HTMLButtonElement).textContent = dualBoard ? "Single Board" : "Dual Board";
    shell.dataset.dualBoard = dualBoard ? "true" : "false";
    renderReplaceSlots(slot);
    clearIdentifyResult();
    (replacePanel.querySelector("[data-replace-status]") as HTMLElement).textContent = `Replaced ${name}. Choose another component to replace.`;
    replacePanel.scrollTop = 0;
    emitReplace(slot, components[slot]);
  }

  function slotLocked(slot: string): boolean {
    const part = components[slot];
    return Boolean(part && part.userReplaced !== false);
  }

  function benchPayload() {
    const slots = ["esp32", "max485", "resistor", "led"] as const;
    const defaults: Record<string, { name: string; specs: BenchComponent["specs"] }> = {
      esp32: { name: "ESP32", specs: { logicVoltage: "3.3V" } },
      max485: { name: "MAX485", specs: { logicVoltage: "5V" } },
      resistor: { name: "220 Ω", specs: { resistanceOhms: 220 } },
      led: { name: "LED", specs: { ledColor: "red" } },
    };
    return {
      projectGoal: new URLSearchParams(location.search).get("project") || "esphome-midea-xye",
      components: Object.fromEntries(
        slots.map((slot) => {
          const part = components[slot];
          return [
            slot,
            {
              name: part?.name || defaults[slot].name,
              userReplaced: slotLocked(slot),
              specs: part?.specs || defaults[slot].specs,
            },
          ];
        }),
      ),
      layout: lab?.getLayout() ?? {},
      dualBoard,
      wires: circuit.wires.map((wire) => ({ from: wire.from, to: wire.to })),
      placed: circuit.placed,
      removed,
      helpers: helpers.map((helper) => ({ id: helper.id, name: helper.name, kind: helper.kind, pins: helper.pins })),
      acMarkedLive: circuit.acMarkedLive,
    };
  }

  async function openFixDrawer() {
    closeDrawers();
    fixPanel.hidden = false;
    fixBtn.textContent = "Make Circuit Work";
    const status = fixPanel.querySelector("[data-fix-status]") as HTMLElement;
    const planBox = fixPanel.querySelector("[data-fix-plan]") as HTMLElement;
    const applyBtn = fixPanel.querySelector("[data-apply-fix]") as HTMLButtonElement;
    status.textContent = "Asking the AI Guide to read this bench…";
    planBox.hidden = true;
    applyBtn.hidden = true;
    try {
      fixPlan = await makeCircuitWork({ ...benchPayload(), model: modelFor("makeCircuitWork") });
      lastSafetyNotes = fixPlan.safetyNotes ?? [];
      const locked = new Set(Object.keys(components).filter((slot) => slotLocked(slot)));
      fixPlan.replaceComponents = fixPlan.replaceComponents.filter((item) => !locked.has(item.slot));
      status.textContent = `${fixPlan.source}${fixPlan.modelUsed ? ` · ${fixPlan.modelUsed}` : ""}. ${fixPlan.summary}`;
      planBox.hidden = false;
      planBox.innerHTML = renderFixPlan(fixPlan);
      applyBtn.hidden = false;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "The AI Guide could not plan a fix.";
    }
  }

  function closeFixDrawer() {
    fixPanel.hidden = true;
    fixPlan = null;
  }

  function wirevizBench(): WireVizBench {
    return {
      components,
      helpers,
      placed: circuit.placed,
      removed,
      wires: circuit.wires.map((wire) => ({ from: wire.from, to: wire.to })),
      safetyNotes: lastSafetyNotes,
      projectGoal: new URLSearchParams(location.search).get("project") || "esphome-midea-xye",
    };
  }

  function closeWireVizDrawer() {
    wirevizPanel.hidden = true;
  }

  function setWireVizTab(tab: string) {
    const svgBox = wirevizPanel.querySelector("[data-wireviz-svg]") as HTMLElement;
    const yamlBox = wirevizPanel.querySelector("[data-wireviz-yaml]") as HTMLElement;
    svgBox.hidden = tab !== "diagram";
    yamlBox.hidden = tab !== "yaml";
  }

  async function openWireVizDrawer() {
    closeDrawers();
    wirevizPanel.hidden = false;
    const status = wirevizPanel.querySelector("[data-wireviz-status]") as HTMLElement;
    const badge = wirevizPanel.querySelector("[data-wireviz-badge]") as HTMLElement;
    const svgBox = wirevizPanel.querySelector("[data-wireviz-svg]") as HTMLElement;
    const yamlBox = wirevizPanel.querySelector("[data-wireviz-yaml]") as HTMLElement;
    status.textContent = "Generating WireViz from this bench…";
    badge.hidden = true;
    const bench = wirevizBench();
    wirevizYaml = generateWireVizYaml(bench);
    yamlBox.textContent = wirevizYaml;
    try {
      const rendered = await renderWireViz(wirevizYaml);
      if (rendered.ok && rendered.svg) {
        wirevizSvg = rendered.svg;
        badge.textContent = "Rendered by WireViz CLI";
      } else {
        wirevizSvg = renderWireVizFallbackSvg(bench);
        badge.textContent = "Local SVG Preview";
      }
    } catch {
      wirevizSvg = renderWireVizFallbackSvg(bench);
      badge.textContent = "Local SVG Preview";
    }
    svgBox.innerHTML = wirevizSvg;
    badge.hidden = false;
    setWireVizTab("diagram");
    status.textContent = "WireViz diagram ready. Regenerate after wiring or Make Circuit Work.";
  }

  function fritzingBench(): FritzingBench {
    return {
      ...wirevizBench(),
      layout: lab?.getLayout() ?? {},
    };
  }

  function closeFritzingDrawer() {
    fritzingPanel.hidden = true;
  }

  function setFritzingTab(tab: string) {
    const svgBox = fritzingPanel.querySelector("[data-fritzing-svg]") as HTMLElement;
    const xmlBox = fritzingPanel.querySelector("[data-fritzing-xml]") as HTMLElement;
    svgBox.hidden = tab !== "diagram";
    xmlBox.hidden = tab !== "xml";
  }

  function openFritzingDrawer() {
    closeDrawers();
    fritzingPanel.hidden = false;
    const status = fritzingPanel.querySelector("[data-fritzing-status]") as HTMLElement;
    const svgBox = fritzingPanel.querySelector("[data-fritzing-svg]") as HTMLElement;
    const xmlBox = fritzingPanel.querySelector("[data-fritzing-xml]") as HTMLElement;
    const bench = fritzingBench();
    fritzingXml = generateFritzingFz(bench);
    fritzingSvg = renderFritzingSvg(bench);
    fritzingFzz = buildFritzingFzzBytes(fritzingXml, "bench.fz");
    svgBox.innerHTML = fritzingSvg;
    xmlBox.textContent = fritzingXml;
    setFritzingTab("diagram");
    status.textContent = "Fritzing breadboard ready. Download the .fzz bundle to open it in Fritzing.";
  }

  function ltspiceBench(): LtspiceBench {
    return wirevizBench();
  }

  function closeLtspiceDrawer() {
    ltspicePanel.hidden = true;
  }

  function setLtspiceTab(tab: string) {
    const svgBox = ltspicePanel.querySelector("[data-ltspice-svg]") as HTMLElement;
    const ascBox = ltspicePanel.querySelector("[data-ltspice-asc]") as HTMLElement;
    const cirBox = ltspicePanel.querySelector("[data-ltspice-cir]") as HTMLElement;
    svgBox.hidden = tab !== "plot";
    ascBox.hidden = tab !== "asc";
    cirBox.hidden = tab !== "cir";
  }

  async function openLtspiceDrawer() {
    closeDrawers();
    ltspicePanel.hidden = false;
    const status = ltspicePanel.querySelector("[data-ltspice-status]") as HTMLElement;
    const badge = ltspicePanel.querySelector("[data-ltspice-badge]") as HTMLElement;
    const metrics = ltspicePanel.querySelector("[data-ltspice-metrics]") as HTMLElement;
    const svgBox = ltspicePanel.querySelector("[data-ltspice-svg]") as HTMLElement;
    const ascBox = ltspicePanel.querySelector("[data-ltspice-asc]") as HTMLElement;
    const cirBox = ltspicePanel.querySelector("[data-ltspice-cir]") as HTMLElement;
    const bench = ltspiceBench();
    ltspiceAsc = generateLtspiceAsc(bench);
    ltspiceCir = generateLtspiceCir(bench);
    ascBox.textContent = ltspiceAsc;
    cirBox.textContent = ltspiceCir;
    status.textContent = "Running the bench transient…";
    let points: SpicePoint[] = simulateLtspiceFallback(bench);
    let simulated = false;
    try {
      const result = await simulateSpice(ltspiceCir);
      if (result.ok && result.points?.length) {
        points = result.points;
        simulated = true;
      }
    } catch {
      simulated = false;
    }
    const summary = summarizeLtspice(bench, points);
    ltspiceSvg = renderLtspiceWaveformSvg(bench, points);
    svgBox.innerHTML = ltspiceSvg;
    badge.hidden = false;
    badge.textContent = simulated ? "Simulated by ngspice" : "Analytical SPICE Preview";
    metrics.innerHTML = `
      <p><strong>Min 5V Rail:</strong> ${summary.min5.toFixed(2)} V${summary.brownout ? " · brownout risk" : ""}</p>
      <p><strong>ESP32 RX Peak:</strong> ${summary.peakRx.toFixed(2)} V ${summary.rxSafe ? "(Safe)" : "(Exceeds 3.6 V max!)"}</p>
      <p><strong>Bulk cap:</strong> ${summary.model.bulk ? "present" : "absent"}</p>
      ${summary.model.ledLoop ? `<p><strong>LED current:</strong> ${(summary.ledCurrent * 1000).toFixed(1)} mA</p>` : ""}
    `;
    setLtspiceTab("plot");
    status.textContent = "LTspice transient ready. Download the .asc to open it in LTspice.";
  }

  function downloadBytes(filename: string, bytes: Uint8Array, type: string) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadText(filename: string, text: string, type: string) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function applyFixPlan() {
    if (!fixPlan) return;
    const savedLayout = lab?.getLayout() ?? {};
    const locked = ["esp32", "max485", "resistor", "led"].filter((slot) => slotLocked(slot));
    for (const replacement of fixPlan.replaceComponents) {
      if (locked.includes(replacement.slot) || slotLocked(replacement.slot)) continue;
      components[replacement.slot] = {
        name: replacement.name,
        specs: {
          ...(replacement.specs as BenchComponent["specs"]),
          autoDirection: replacement.slot === "max485" ? isAutoDirectionRs485({ name: replacement.name, specs: replacement.specs as BenchComponent["specs"] }) : undefined,
        },
        source: fixPlan.source,
        userReplaced: false,
      };
    }
    helpers = fixPlan.addComponents.map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      pins: item.pins,
    }));
    const needed = new Set(fixPlan.wires.flatMap((wire) => [pinPart(wire.from), pinPart(wire.to)]));
    for (const part of [...needed, ...helpers.map((item) => item.id)]) {
      if (part === "hvac" || part === "rail" || removed.includes(part)) continue;
      if (!circuit.placed.includes(part)) circuit.placed = [...circuit.placed, part];
    }
    lab?.applyComponents(components);
    lab?.setHelpers(helpers, savedLayout);
    const restored = { ...savedLayout };
    for (const slot of locked) {
      if (savedLayout[slot]) restored[slot] = savedLayout[slot];
    }
    lab?.setLayout({ ...(lab?.getLayout() ?? {}), ...restored });
    circuit.wires = fixPlan.wires
      .filter((wire) => !removed.includes(pinPart(wire.from)) && !removed.includes(pinPart(wire.to)))
      .map((wire, index) => ({
        id: `fix-${index}-${wire.from}-${wire.to}`,
        from: wire.from,
        to: wire.to,
      }));
    const status = fixPanel.querySelector("[data-fix-status]") as HTMLElement;
    status.textContent = `Applied. ${locked.length ? `Left ${locked.join(", ")} unchanged.` : "Unlocked parts and wiring are updated."}`;
    emit("make-circuit-work");
  }

  function setRemoveMode(next: boolean) {
    if (next) closeDrawers();
    removePanel.hidden = !next;
    removeBtn.textContent = next ? "Done Removing" : "Remove Component";
    if (next) renderRemoveDrawer();
  }

  function partLabel(id: string): string {
    const defaults: Record<string, string> = { esp32: "ESP32", resistor: "220 Ω", led: "LED", max485: "MAX485" };
    return components[id]?.name || helpers.find((helper) => helper.id === id)?.name || defaults[id] || id;
  }

  function renderRemoveDrawer() {
    const onBench = [
      ...["esp32", "resistor", "led", "max485"].filter((id) => circuit.placed.includes(id) && !removed.includes(id)),
      ...helpers.filter((helper) => circuit.placed.includes(helper.id)).map((helper) => helper.id),
    ];
    const list = removePanel.querySelector("[data-remove-list]") as HTMLElement;
    const gone = removePanel.querySelector("[data-removed-list]") as HTMLElement;
    list.innerHTML = onBench.length
      ? onBench
          .map(
            (id) =>
              `<div class="sim-remove-row"><span>${partLabel(id)}</span><button type="button" class="guide-btn ghost" data-remove-id="${id}">Remove</button></div>`,
          )
          .join("")
      : "<p>No components are on the breadboard.</p>";
    const removedCore = removed.filter((id) => ["esp32", "resistor", "led", "max485"].includes(id));
    gone.innerHTML = removedCore.length
      ? removedCore
          .map(
            (id) =>
              `<div class="sim-remove-row"><span>${partLabel(id)}</span><button type="button" class="guide-btn ghost" data-restore-id="${id}">Restore</button></div>`,
          )
          .join("")
      : "<p>No core components are removed.</p>";
    list.querySelectorAll("[data-remove-id]").forEach((button) => {
      button.addEventListener("click", () => removePart((button as HTMLElement).dataset.removeId || ""));
    });
    gone.querySelectorAll("[data-restore-id]").forEach((button) => {
      button.addEventListener("click", () => restorePart((button as HTMLElement).dataset.restoreId || ""));
    });
  }

  function removePart(id: string) {
    if (!id) return;
    const helper = helpers.find((item) => item.id === id);
    circuit.wires = circuit.wires.filter((wire) => pinPart(wire.from) !== id && pinPart(wire.to) !== id);
    circuit.placed = circuit.placed.filter((part) => part !== id);
    if (helper) {
      helpers = helpers.filter((item) => item.id !== id);
      lab?.setHelpers(helpers, lab.getLayout());
    } else if (!removed.includes(id)) {
      removed = [...removed, id];
    }
    renderRemoveDrawer();
    emit("remove-component");
  }

  function restorePart(id: string) {
    if (!["esp32", "resistor", "led", "max485"].includes(id)) return;
    removed = removed.filter((part) => part !== id);
    if (!circuit.placed.includes(id)) circuit.placed = [...circuit.placed, id];
    renderRemoveDrawer();
    emit("restore-component");
  }

  function restoreAll() {
    for (const id of [...removed]) restorePart(id);
  }

  function clearHelpers(notify = true) {
    const helperIds = new Set(helpers.map((item) => item.id));
    const helperPins = new Set(helpers.flatMap((item) => item.pins.map((pin) => pin.id)));
    helpers = [];
    lab?.setHelpers([]);
    circuit.placed = circuit.placed.filter((id) => !helperIds.has(id));
    circuit.wires = circuit.wires.filter((wire) => !helperPins.has(wire.from) && !helperPins.has(wire.to));
    if (notify) emit("clear-helpers");
    else sync();
  }

  function emitReplace(slot: string, component: BenchComponent | null) {
    circuit.autoDirection = isAutoDirectionRs485(components.max485);
    const report = evaluateCircuit(circuit);
    sync();
    changeHandler?.(structuredClone(circuit), report, "replace-component");
    window.dispatchEvent(
      new CustomEvent("diystudio:gamestate", {
        detail: { type: "replace-component", at: new Date().toISOString(), slot, component, components },
      }),
    );
  }
}

async function compressPhoto(file: File): Promise<{ dataUrl: string; filename: string; hints: Record<string, number> }> {
  if (looksLikeHeic(file)) {
    return compressHeic(file);
  }
  try {
    const bitmap = await createImageBitmap(file);
    return drawCompressed(bitmap, bitmap.width, bitmap.height, file.name);
  } catch {
    try {
      const image = await loadHtmlImage(file);
      return drawCompressed(image, image.naturalWidth, image.naturalHeight, file.name);
    } catch {
      try {
        return await compressHeic(file);
      } catch {
        if (canSendRawImage(file)) {
          return { dataUrl: await readFileDataUrl(file), filename: file.name, hints: {} };
        }
        throw new Error(`This browser couldn't decode ${file.name}. Try a JPG or PNG photo.`);
      }
    }
  }
}

function looksLikeHeic(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return name.endsWith(".heic") || name.endsWith(".heif") || type.includes("heic") || type.includes("heif");
}

async function compressHeic(file: File): Promise<{ dataUrl: string; filename: string; hints: Record<string, number> }> {
  const { heicTo } = await import("heic-to");
  const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.92 });
  const bitmap = await createImageBitmap(jpeg);
  return drawCompressed(bitmap, bitmap.width, bitmap.height, file.name);
}

function drawCompressed(
  source: CanvasImageSource,
  width: number,
  height: number,
  filename: string,
): { dataUrl: string; filename: string; hints: Record<string, number> } {
  const scale = Math.min(1, 768 / Math.max(width, height, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo.");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    r += pixels[i];
    g += pixels[i + 1];
    b += pixels[i + 2];
  }
  const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
  if (!dataUrl.startsWith("data:image/")) throw new Error("Could not compress that photo.");
  return {
    dataUrl,
    filename,
    hints: { avgR: r / count, avgG: g / count, avgB: b / count, aspect: canvas.width / canvas.height },
  };
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      if (!image.naturalWidth || !image.naturalHeight) reject(new Error("empty image"));
      else resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image decode failed"));
    };
    image.src = url;
  });
}

function canSendRawImage(file: File): boolean {
  const type = file.type.toLowerCase();
  return file.size <= 1_500_000 && ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(type);
}

function readFileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      if (result.startsWith("data:image/")) resolve(result);
      else reject(new Error("Could not read that photo."));
    };
    reader.onerror = () => reject(new Error("Could not read that photo."));
    reader.readAsDataURL(file);
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

function renderFixPlan(plan: Awaited<ReturnType<typeof makeCircuitWork>>): string {
  const list = (items: string[] | undefined, empty: string) =>
    items?.length ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : `<p>${empty}</p>`;
  const swaps = plan.replaceComponents.length
    ? `<ul>${plan.replaceComponents.map((item) => `<li><strong>${escapeHtml(item.slot)} → ${escapeHtml(item.name)}</strong> — ${escapeHtml(item.reason)}</li>`).join("")}</ul>`
    : "<p>None. Unlocked slots can stay as they are.</p>";
  const adds = plan.addComponents.length
    ? `<ul>${plan.addComponents.map((item) => `<li><strong>${escapeHtml(item.name)}</strong> — ${escapeHtml(item.reason)}</li>`).join("")}</ul>`
    : "<p>None. The placed parts are enough for this circuit.</p>";
  const optional = plan.optionalSwaps?.length
    ? `<ul>${plan.optionalSwaps.map((item) => `<li><strong>${escapeHtml(item.slot)} → ${escapeHtml(item.name)}</strong> — ${escapeHtml(item.reason)} <em>Suggestion only. This locked part stays unchanged.</em></li>`).join("")}</ul>`
    : "";
  const wires = plan.wires.length
    ? `<ul>${plan.wires.map((wire) => `<li>${escapeHtml(wire.from)} → ${escapeHtml(wire.to)}${wire.note ? ` — ${escapeHtml(wire.note)}` : ""}</li>`).join("")}</ul>`
    : "<p>No jumpers.</p>";
  return `
    <p><strong>Why this circuit</strong></p>
    ${list(plan.designRationale, "The guide did not add extra rationale.")}
    <p><strong>Suggested Swaps</strong></p>
    ${swaps}
    <p><strong>Suggested Adds</strong></p>
    ${adds}
    ${optional ? `<p><strong>Optional Swaps for Locked Parts</strong></p>${optional}` : ""}
    <p><strong>Safety Callouts</strong></p>
    ${list(plan.safetyNotes, "No extra safety callouts.")}
    <p><strong>Connections:</strong> ${plan.wires.length} jumpers</p>
    ${wires}
    <p><strong>Kept as replaced:</strong> ${escapeHtml(plan.preservedSlots.join(", ") || "none")}</p>
  `;
}

function escapeAttr(value: string): string {
  return escapeHtml(value);
}
