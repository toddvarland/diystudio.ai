import { evaluateCircuit } from "./circuit";
import { LabAudio } from "./lab/audio";
import { createLab, hasWebGL, type LabHandle } from "./lab/world";
import type { CircuitReport, CircuitState, Wire } from "./types";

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
  let changeHandler: ((circuit: CircuitState, report: CircuitReport, eventType: string) => void) | null = null;
  const audio = new LabAudio();
  let lab: LabHandle | null = null;

  root.innerHTML = `
    <div class="sim-toolbar">
      <div class="sim-parts" role="group" aria-label="Parts tray"></div>
      <div class="sim-actions">
        <button type="button" class="guide-btn" data-usb>Plug in USB</button>
        <button type="button" class="guide-btn ghost" data-live>Mark AC live</button>
        <button type="button" class="guide-btn ghost" data-reset>Clear wires</button>
        <button type="button" class="guide-btn ghost" data-mute>Sound on</button>
      </div>
    </div>
    <div class="sim-presets" role="group" aria-label="Camera presets">
      <button type="button" class="guide-btn ghost" data-preset="lab">Full Lab</button>
      <button type="button" class="guide-btn ghost" data-preset="overhead">Overhead Bench</button>
      <button type="button" class="guide-btn ghost" data-preset="esp32">ESP32 & Breadboard</button>
      <button type="button" class="guide-btn ghost" data-preset="max485">MAX485 & Bus</button>
      <button type="button" class="guide-btn ghost" data-preset="meter">Bench Meter</button>
    </div>
    <div class="sim-presets" role="group" aria-label="Quick wire and mistake tests">
      <button type="button" class="guide-btn ghost" data-quick="led-ok">Quick-wire LED</button>
      <button type="button" class="guide-btn ghost" data-quick="missing-resistor">Test missing resistor</button>
      <button type="button" class="guide-btn ghost" data-quick="reversed-led">Test reversed LED</button>
      <button type="button" class="guide-btn ghost" data-quick="reversed-psu">Test reversed MAX485</button>
      <button type="button" class="guide-btn ghost" data-quick="uart-swap">Test swapped UART</button>
    </div>
    <p class="sim-help">Orbit with drag, zoom with scroll. Click a ghost part to place it. Click one pin, then another, to snap a 3D jumper. Click a wire to remove it.</p>
    <div class="sim-stage">
      <canvas class="sim-canvas" data-canvas></canvas>
      <div class="sim-tooltip" data-tooltip hidden></div>
      <p class="sim-fallback" data-fallback hidden>This browser has no WebGL, so the 3D lab cannot start. Use the HUD pin buttons below to keep wiring.</p>
      <div class="sim-fallback-pins" data-fallback-pins hidden></div>
    </div>
    <div class="sim-status" data-status></div>
  `;

  const partsEl = root.querySelector(".sim-parts") as HTMLElement;
  const statusEl = root.querySelector("[data-status]") as HTMLElement;
  const tooltipEl = root.querySelector("[data-tooltip]") as HTMLElement;
  const usbBtn = root.querySelector("[data-usb]") as HTMLButtonElement;
  const liveBtn = root.querySelector("[data-live]") as HTMLButtonElement;
  const canvas = root.querySelector("[data-canvas]") as HTMLCanvasElement;

  for (const part of PARTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "guide-btn ghost";
    button.dataset.part = part.id;
    button.textContent = `Place ${part.label}`;
    button.addEventListener("click", () => placePart(part.id));
    partsEl.append(button);
  }

  usbBtn.addEventListener("click", () => {
    circuit.usbPowered = !circuit.usbPowered;
    if (circuit.usbPowered) audio.chime();
    emit(circuit.usbPowered ? "usb-on" : "usb-off");
  });
  liveBtn.addEventListener("click", () => {
    circuit.acMarkedLive = !circuit.acMarkedLive;
    emit(circuit.acMarkedLive ? "ac-live" : "ac-isolated");
  });
  root.querySelector("[data-reset]")?.addEventListener("click", () => {
    circuit.wires = [];
    selectedPin = null;
    emit("clear-wires");
  });
  root.querySelector("[data-mute]")?.addEventListener("click", (event) => {
    const muted = audio.toggle();
    (event.currentTarget as HTMLButtonElement).textContent = muted ? "Sound off" : "Sound on";
  });
  root.querySelectorAll("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => lab?.setPreset((button as HTMLElement).dataset.preset || "lab"));
  });
  root.querySelectorAll("[data-quick]").forEach((button) => {
    button.addEventListener("click", () => applyQuick((button as HTMLElement).dataset.quick || ""));
  });

  if (hasWebGL()) {
    lab = createLab(
      canvas,
      {
        onPin: handlePin,
        onPart: (partId) => {
          if (partId === "hvac") return;
          placePart(partId);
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

  function placePart(partId: string) {
    if (!circuit.placed.includes(partId)) {
      circuit.placed = [...circuit.placed, partId];
      audio.snap();
      emit("place-part");
    }
  }

  function handlePin(pin: string) {
    const part = pin.split(".")[0] === "esp32" || pin.startsWith("esp32")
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
    const wire: Wire = { id: crypto.randomUUID(), from: selectedPin, to: pin };
    circuit.wires = [...circuit.wires, wire];
    selectedPin = null;
    audio.snap();
    emit("add-wire");
  }

  function applyQuick(kind: string) {
    circuit.placed = ["esp32", "resistor", "led", "max485"];
    circuit.usbPowered = true;
    if (kind === "led-ok") {
      circuit.wires = [
        wire("esp32.gpio2", "res.a"),
        wire("res.b", "led.anode"),
        wire("led.cathode", "esp32.gnd"),
      ];
    } else if (kind === "missing-resistor") {
      circuit.wires = [wire("esp32.gpio2", "led.anode"), wire("led.cathode", "esp32.gnd")];
    } else if (kind === "reversed-led") {
      circuit.wires = [wire("esp32.gpio2", "res.a"), wire("res.b", "led.cathode"), wire("led.anode", "esp32.gnd")];
    } else if (kind === "reversed-psu") {
      circuit.wires = [wire("esp32.3v3", "max.gnd"), wire("esp32.gnd", "max.vcc")];
    } else if (kind === "uart-swap") {
      circuit.wires = [
        wire("esp32.3v3", "max.vcc"),
        wire("esp32.gnd", "max.gnd"),
        wire("esp32.gpio16", "max.di"),
        wire("esp32.gpio17", "max.ro"),
      ];
    }
    emit("quick-wire");
  }

  function emit(eventType: string) {
    const report = evaluateCircuit(circuit);
    if (report.faults.length && circuit.usbPowered) audio.buzz();
    sync();
    changeHandler?.(structuredClone(circuit), report, eventType);
  }

  function sync() {
    const report = evaluateCircuit(circuit);
    usbBtn.textContent = circuit.usbPowered ? "Unplug USB" : "Plug in USB";
    liveBtn.textContent = circuit.acMarkedLive ? "Mark AC isolated" : "Mark AC live";
    statusEl.textContent = report.faults[0]
      ? report.faults[0]
      : report.ledLit
        ? "LED is lit. GPIO2 is driving a safe current."
        : "Bench is idle. Follow the current step.";
    statusEl.dataset.tone = report.faults.length ? "fault" : report.ledLit ? "ok" : "idle";
    lab?.sync(structuredClone(circuit), report, selectedPin, hvacLocked);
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

function wire(from: string, to: string): Wire {
  return { id: crypto.randomUUID(), from, to };
}
