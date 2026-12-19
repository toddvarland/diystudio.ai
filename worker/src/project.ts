export const PROJECT_SLUG = "esphome-midea-xye";

export const STEPS = [
  {
    id: "preflight",
    phase: "preflight" as const,
    title: "Pre-flight",
    instruction:
      "Confirm this is a first bench dry-run of the ESPHome Midea XYE hardware: ESP32, breadboard, LED, resistor, and MAX485 adapter.",
    requiredGates: [] as string[],
  },
  {
    id: "safety",
    phase: "safety" as const,
    title: "Safety briefing",
    instruction:
      "Read the hazards. The indoor unit is mains equipment. Bench work stays at USB and 3.3 V.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "bom",
    phase: "bom" as const,
    title: "Parts on the bench",
    instruction: "Check the bill of materials. The LED and 220 Ω resistor are the first proof that a GPIO can drive a load.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "place-esp32",
    phase: "build" as const,
    title: "Place the ESP32",
    instruction: "Seat the ESP32 DevKit on the breadboard. Leave USB unplugged.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "place-led",
    phase: "build" as const,
    title: "Place the LED and resistor",
    instruction: "Place the LED and the 220 Ω resistor. The resistor is the current limit.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "wire-led",
    phase: "build" as const,
    title: "Wire the LED circuit",
    instruction:
      "Wire GPIO2 → resistor → LED anode, and LED cathode → GND. Do not skip the resistor. Do not reverse the LED.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "power-led",
    phase: "build" as const,
    title: "USB power and LED check",
    instruction: "Plug in USB only after the LED wiring is safe. The LED should light. If it stays dark or a fault appears, fix the wiring.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "place-max485",
    phase: "build" as const,
    title: "Place the MAX485 module",
    instruction: "Unplug USB, then place the MAX485 RS-485 module.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "wire-max485",
    phase: "build" as const,
    title: "Wire the MAX485 adapter",
    instruction:
      "Example ESP32 map for this dry-run: 3V3→VCC, GND→GND, GPIO16→RO, GPIO17→DI, GPIO4→DE and RE. Power the module from 3.3 V, not 5 V VIN.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only"],
  },
  {
    id: "isolate-hvac",
    phase: "build" as const,
    title: "Isolate the air conditioner",
    instruction:
      "Before any XYE terminal, unplug the indoor unit or switch its breaker off and confirm it is dark.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only", "ac-isolated"],
  },
  {
    id: "wire-xye",
    phase: "build" as const,
    title: "Land the XYE pair",
    instruction:
      "With the unit isolated, connect MAX485 A→X and B→Y. E/GND is optional on short benches. Never do this on a live unit.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only", "ac-isolated"],
  },
  {
    id: "complete",
    phase: "complete" as const,
    title: "Bench dry-run complete",
    instruction: "The low-voltage assembly checks passed. Science and Quiz Me are optional.",
    requiredGates: ["understand-hvac-mains", "bench-usb-only", "ac-isolated"],
  },
];

export const GATE_IDS = ["understand-hvac-mains", "bench-usb-only", "ac-isolated"] as const;

export function stepIndex(stepId: string, steps = STEPS): number {
  return steps.findIndex((step) => step.id === stepId);
}

export function nextStepId(stepId: string, steps = STEPS): string | null {
  const index = stepIndex(stepId, steps);
  if (index < 0 || index >= steps.length - 1) return null;
  return steps[index + 1].id;
}

export function stepById(stepId: string, steps = STEPS) {
  return steps.find((step) => step.id === stepId) ?? steps[0];
}
