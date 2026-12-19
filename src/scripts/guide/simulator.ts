import { evaluateCircuit } from "./circuit";
import { LabAudio } from "./lab/audio";
import { createLab, hasWebGL, type LabHandle } from "./lab/world";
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
}

export function mountSimulator(root: HTMLElement): SimulatorHandle {
  let circuit: CircuitState = { placed: [], wires: [], usbPowered: false, acMarkedLive: false };
  let selectedPin: string | null = null;
  let hvacLocked = true;
  let wiringMode = false;
  let repositionMode = false;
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
        <button type="button" class="guide-btn sim-clear" data-reset>Clear Wires</button>
        <button type="button" class="guide-btn ghost" data-preset="lab">Full Lab</button>
        <button type="button" class="guide-btn ghost" data-preset="overhead">Overhead</button>
        <button type="button" class="guide-btn ghost" data-preset="esp32">ESP32</button>
        <button type="button" class="guide-btn ghost" data-preset="max485">MAX485</button>
        <button type="button" class="guide-btn ghost" data-preset="meter">Meter</button>
        <button type="button" class="guide-btn ghost" data-usb>Plug in USB</button>
        <button type="button" class="guide-btn ghost" data-live-menu>Mark AC live</button>
        <button type="button" class="guide-btn ghost" data-mute>Sound on</button>
        <button type="button" class="guide-btn ghost" data-coach-drawer>Step / Coach</button>
        <span class="sim-pill" data-pill>Bench idle</span>
      </div>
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
      <div class="sim-coach-drawer" data-coach-panel hidden></div>
      <div class="sim-toolbar">
        <div class="sim-parts" role="group" aria-label="Parts tray"></div>
        <div class="sim-actions">
          <button type="button" class="guide-btn ghost" data-live>Mark AC live</button>
        </div>
      </div>
      <p class="sim-help">Orbit with drag, zoom with scroll. Use Add Wiring to snap jumpers. Esc exits expanded view.</p>
      <div class="sim-stage">
        <canvas class="sim-canvas" data-canvas></canvas>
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
  const repositionPalette = root.querySelector("[data-reposition-palette]") as HTMLElement;
  const palette = root.querySelector("[data-wire-palette]") as HTMLElement;
  const wireActions = root.querySelector("[data-wire-actions]") as HTMLElement;
  const coachPanel = root.querySelector("[data-coach-panel]") as HTMLElement;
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
  root.querySelector("[data-rotate]")?.addEventListener("click", () => {
    lab?.rotateSelected();
  });
  root.querySelectorAll("[data-nudge]").forEach((button) => {
    button.addEventListener("click", () => {
      const [dx, dz] = ((button as HTMLElement).dataset.nudge || "0,0").split(",").map(Number);
      lab?.nudgeSelected(dx, dz);
    });
  });
  root.querySelector("[data-reset-layout]")?.addEventListener("click", () => lab?.resetLayout());
  root.querySelector("[data-coach-drawer]")?.addEventListener("click", () => {
    coachPanel.hidden = !coachPanel.hidden;
    refreshCoachDrawer();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (wiringMode) setWiringMode(false);
    else if (repositionMode) setRepositionMode(false);
    else if (expanded) setExpanded(false);
  });
  window.addEventListener("resize", () => lab?.resize());

  if (hasWebGL()) {
    lab = createLab(
      canvas,
      {
        onPin: handlePin,
        onPart: (partId) => {
          if (partId === "hvac") return;
          if (repositionMode) {
            lab?.selectPart(partId);
            statusEl.textContent = `Selected ${partId}. Drag it, click the breadboard, or use Rotate / nudge.`;
            return;
          }
          placePart(partId);
        },
        onLayout: (layout) => {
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
    requestAnimationFrame(() => lab?.resize());
  }

  function setWiringMode(next: boolean) {
    wiringMode = next;
    if (next) setRepositionMode(false);
    selectedPin = null;
    palette.hidden = !wiringMode;
    wireBtn.textContent = wiringMode ? "Done Wiring" : "Add Wiring";
    sync();
  }

  function setRepositionMode(next: boolean) {
    repositionMode = next;
    if (next && wiringMode) {
      wiringMode = false;
      palette.hidden = true;
      wireBtn.textContent = "Add Wiring";
      selectedPin = null;
    }
    repositionPalette.hidden = !repositionMode;
    repositionBtn.textContent = repositionMode ? "Done Repositioning" : "Reposition Component";
    lab?.setRepositionMode(repositionMode);
    sync();
  }

  function placePart(partId: string) {
    if (!circuit.placed.includes(partId)) {
      circuit.placed = [...circuit.placed, partId];
      audio.snap();
      emit("place-part");
    }
  }

  function handlePin(pin: string) {
    const part = pin.startsWith("esp32")
      ? "esp32"
      : pin.startsWith("res")
        ? "resistor"
        : pin.startsWith("led")
          ? "led"
          : pin.startsWith("max")
            ? "max485"
            : "hvac";
    if (part !== "hvac" && !circuit.placed.includes(part)) return;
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
  };
}
