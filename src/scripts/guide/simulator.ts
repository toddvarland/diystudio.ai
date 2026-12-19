import { evaluateCircuit } from "./circuit";
import type { CircuitReport, CircuitState, Wire } from "./types";

const PINS: Record<string, { x: number; y: number; label: string; part: string }> = {
  "esp32.3v3": { x: 168, y: 118, label: "3V3", part: "esp32" },
  "esp32.gnd": { x: 168, y: 148, label: "GND", part: "esp32" },
  "esp32.vin": { x: 168, y: 178, label: "VIN", part: "esp32" },
  "esp32.gpio2": { x: 292, y: 118, label: "GPIO2", part: "esp32" },
  "esp32.gpio4": { x: 292, y: 148, label: "GPIO4", part: "esp32" },
  "esp32.gpio16": { x: 292, y: 178, label: "GPIO16 RX", part: "esp32" },
  "esp32.gpio17": { x: 292, y: 208, label: "GPIO17 TX", part: "esp32" },
  "res.a": { x: 430, y: 128, label: "R", part: "resistor" },
  "res.b": { x: 500, y: 128, label: "R", part: "resistor" },
  "led.anode": { x: 548, y: 118, label: "A+", part: "led" },
  "led.cathode": { x: 548, y: 168, label: "K−", part: "led" },
  "max.vcc": { x: 430, y: 268, label: "VCC", part: "max485" },
  "max.gnd": { x: 430, y: 298, label: "GND", part: "max485" },
  "max.ro": { x: 430, y: 328, label: "RO", part: "max485" },
  "max.di": { x: 430, y: 358, label: "DI", part: "max485" },
  "max.de": { x: 560, y: 268, label: "DE", part: "max485" },
  "max.re": { x: 560, y: 298, label: "RE", part: "max485" },
  "max.a": { x: 560, y: 328, label: "A", part: "max485" },
  "max.b": { x: 560, y: 358, label: "B", part: "max485" },
  "hvac.x": { x: 700, y: 268, label: "X", part: "hvac" },
  "hvac.y": { x: 700, y: 308, label: "Y", part: "hvac" },
  "hvac.e": { x: 700, y: 348, label: "E", part: "hvac" },
};

const PARTS = [
  { id: "esp32", label: "ESP32" },
  { id: "resistor", label: "220 Ω" },
  { id: "led", label: "LED" },
  { id: "max485", label: "MAX485" },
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

  root.innerHTML = `
    <div class="sim-toolbar">
      <div class="sim-parts" role="group" aria-label="Parts tray"></div>
      <div class="sim-actions">
        <button type="button" class="guide-btn" data-usb>Plug in USB</button>
        <button type="button" class="guide-btn ghost" data-live>Mark AC live</button>
        <button type="button" class="guide-btn ghost" data-reset>Clear wires</button>
      </div>
    </div>
    <p class="sim-help">Click a part to place it. Click one pin, then another, to land a jumper. Click a wire to remove it.</p>
    <div class="sim-stage">
      <svg class="sim-svg" viewBox="0 0 820 430" role="img" aria-label="ESP32 breadboard dry-run"></svg>
    </div>
    <div class="sim-status" data-status></div>
  `;

  const partsEl = root.querySelector(".sim-parts") as HTMLElement;
  const svg = root.querySelector(".sim-svg") as SVGSVGElement;
  const statusEl = root.querySelector("[data-status]") as HTMLElement;
  const usbBtn = root.querySelector("[data-usb]") as HTMLButtonElement;
  const liveBtn = root.querySelector("[data-live]") as HTMLButtonElement;

  for (const part of PARTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "guide-btn ghost";
    button.dataset.part = part.id;
    button.textContent = `Place ${part.label}`;
    button.addEventListener("click", () => {
      if (!circuit.placed.includes(part.id)) circuit.placed = [...circuit.placed, part.id];
      emit("place-part");
    });
    partsEl.append(button);
  }

  usbBtn.addEventListener("click", () => {
    circuit.usbPowered = !circuit.usbPowered;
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

  svg.addEventListener("click", (event) => {
    const target = event.target as SVGElement;
    const pin = target.closest("[data-pin]")?.getAttribute("data-pin");
    const wireId = target.closest("[data-wire]")?.getAttribute("data-wire");
    if (wireId) {
      circuit.wires = circuit.wires.filter((wire) => wire.id !== wireId);
      emit("remove-wire");
      return;
    }
    if (!pin) return;
    const meta = PINS[pin];
    if (!circuit.placed.includes(meta.part) && meta.part !== "hvac") return;
    if (meta.part === "hvac" && hvacLocked) {
      statusEl.textContent = "XYE terminals stay locked until the isolation gate is confirmed.";
      return;
    }
    if (!selectedPin) {
      selectedPin = pin;
      draw();
      return;
    }
    if (selectedPin === pin) {
      selectedPin = null;
      draw();
      return;
    }
    const wire: Wire = { id: crypto.randomUUID(), from: selectedPin, to: pin };
    circuit.wires = [...circuit.wires, wire];
    selectedPin = null;
    emit("add-wire");
  });

  function emit(eventType: string) {
    const report = evaluateCircuit(circuit);
    draw();
    changeHandler?.(structuredClone(circuit), report, eventType);
  }

  function draw() {
    const report = evaluateCircuit(circuit);
    usbBtn.textContent = circuit.usbPowered ? "Unplug USB" : "Plug in USB";
    liveBtn.textContent = circuit.acMarkedLive ? "Mark AC isolated" : "Mark AC live";
    statusEl.textContent = report.faults[0]
      ? report.faults[0]
      : report.ledLit
        ? "LED is lit. GPIO2 is driving a safe current."
        : "Bench is idle. Follow the current step.";
    statusEl.dataset.tone = report.faults.length ? "fault" : report.ledLit ? "ok" : "idle";

    const wires = circuit.wires
      .map((wire) => {
        const a = PINS[wire.from];
        const b = PINS[wire.to];
        if (!a || !b) return "";
        const mid = (a.y + b.y) / 2 - 18;
        return `<path data-wire="${wire.id}" d="M ${a.x} ${a.y} C ${a.x} ${mid}, ${b.x} ${mid}, ${b.x} ${b.y}" class="sim-wire" />`;
      })
      .join("");

    const pins = Object.entries(PINS)
      .map(([id, pin]) => {
        const visible = pin.part === "hvac" || circuit.placed.includes(pin.part);
        if (!visible) return "";
        const selected = selectedPin === id ? " is-selected" : "";
        const dark = pin.part === "esp32" || pin.part === "max485" ? " on-dark" : "";
        return `<g class="sim-pin${selected}${dark}" data-pin="${id}" transform="translate(${pin.x} ${pin.y})">
          <circle r="8"></circle>
          <text y="-12">${pin.label}</text>
        </g>`;
      })
      .join("");

    svg.innerHTML = `
      <rect x="16" y="16" width="788" height="398" rx="10" class="sim-board"></rect>
      <text x="36" y="44" class="sim-title">Breadboard dry-run · USB / 3.3 V only</text>
      ${circuit.placed.includes("esp32") ? esp32Markup(circuit.usbPowered) : ghost(150, 90, 170, 150, "ESP32")}
      ${circuit.placed.includes("resistor") ? resistorMarkup() : ghost(410, 108, 110, 40, "220 Ω")}
      ${circuit.placed.includes("led") ? ledMarkup(report.ledLit, report.mistakes.includes("missing-resistor") && circuit.usbPowered) : ghost(530, 96, 70, 90, "LED")}
      ${circuit.placed.includes("max485") ? maxMarkup() : ghost(400, 240, 190, 150, "MAX485")}
      ${hvacMarkup(hvacLocked, circuit.acMarkedLive)}
      ${wires}
      ${pins}
    `;
  }

  draw();

  return {
    getCircuit: () => structuredClone(circuit),
    setCircuit: (next) => {
      circuit = structuredClone(next);
      draw();
    },
    setLockedHvac: (locked) => {
      hvacLocked = locked;
      draw();
    },
    onChange: (handler) => {
      changeHandler = handler;
    },
  };
}

function ghost(x: number, y: number, w: number, h: number, label: string) {
  return `<g class="sim-ghost"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8"></rect><text x="${x + w / 2}" y="${y + h / 2}">${label}</text></g>`;
}

function esp32Markup(powered: boolean) {
  return `<g>
    <rect x="150" y="90" width="170" height="150" rx="8" class="sim-esp"></rect>
    <rect x="168" y="104" width="54" height="28" rx="3" class="sim-chip"></rect>
    <circle cx="300" cy="104" r="6" class="${powered ? "sim-pwr on" : "sim-pwr"}"></circle>
    <text x="176" y="250" class="sim-part-label">ESP32 DevKit</text>
  </g>`;
}

function resistorMarkup() {
  return `<g>
    <rect x="438" y="118" width="54" height="20" rx="3" class="sim-res"></rect>
    <text x="444" y="156" class="sim-part-label">220 Ω</text>
  </g>`;
}

function ledMarkup(lit: boolean, fault: boolean) {
  return `<g>
    <circle cx="548" cy="143" r="18" class="sim-led ${lit ? "lit" : ""} ${fault ? "fault" : ""}"></circle>
    <text x="530" y="196" class="sim-part-label">LED</text>
  </g>`;
}

function maxMarkup() {
  return `<g>
    <rect x="400" y="240" width="190" height="150" rx="8" class="sim-max"></rect>
    <text x="448" y="400" class="sim-part-label">MAX485</text>
  </g>`;
}

function hvacMarkup(locked: boolean, live: boolean) {
  return `<g>
    <rect x="650" y="230" width="130" height="160" rx="8" class="sim-hvac ${locked ? "locked" : ""} ${live ? "live" : ""}"></rect>
    <text x="668" y="252" class="sim-part-label">Indoor XYE</text>
    <text x="668" y="400" class="sim-part-label">${locked ? "Locked" : live ? "LIVE" : "Isolated"}</text>
  </g>`;
}
