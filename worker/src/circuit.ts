import type { CircuitState, Wire } from "./types";

const ALIASES: Record<string, string> = {
  "esp32.3v3": "esp32.3v3",
  "esp32.gnd": "esp32.gnd",
  "esp32.vin": "esp32.vin",
  "esp32.gpio2": "esp32.gpio2",
  "esp32.gpio4": "esp32.gpio4",
  "esp32.gpio16": "esp32.gpio16",
  "esp32.gpio17": "esp32.gpio17",
  "led.anode": "led.anode",
  "led.cathode": "led.cathode",
  "res.a": "res.a",
  "res.b": "res.b",
  "max.vcc": "max.vcc",
  "max.gnd": "max.gnd",
  "max.ro": "max.ro",
  "max.di": "max.di",
  "max.de": "max.de",
  "max.re": "max.re",
  "max.a": "max.a",
  "max.b": "max.b",
  "hvac.x": "hvac.x",
  "hvac.y": "hvac.y",
  "hvac.e": "hvac.e",
  "hvac.5v": "hvac.5v",
  "rail.pos": "rail.pos",
  "rail.neg": "rail.neg",
};

function norm(pin: string): string {
  return ALIASES[pin] ?? pin;
}

export function connected(wires: Wire[], a: string, b: string): boolean {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p !== x) {
      const root = find(p);
      parent.set(x, root);
      return root;
    }
    return x;
  };
  const union = (x: string, y: string) => {
    const rx = find(x);
    const ry = find(y);
    if (rx !== ry) parent.set(rx, ry);
  };

  for (const wire of wires) union(norm(wire.from), norm(wire.to));
  // Resistor and LED are two-terminal parts: treat their own body as a path
  // only when checking electrical continuity through the resistor.
  if (find(norm(a)) === find(norm(b))) return true;
  return false;
}

export interface CircuitReport {
  mistakes: string[];
  ledLit: boolean;
  ledSafe: boolean;
  max485Safe: boolean;
  xyeSafe: boolean;
  faults: string[];
}

export function evaluateCircuit(circuit: CircuitState): CircuitReport {
  const wires = circuit.wires;
  const mistakes: string[] = [];
  const faults: string[] = [];
  const placed = new Set(circuit.placed);

  const autoDirection = Boolean(circuit.autoDirection);
  const shortPower =
    connected(wires, "esp32.3v3", "esp32.gnd") ||
    connected(wires, "max.vcc", "max.gnd") ||
    connected(wires, "esp32.vin", "esp32.gnd") ||
    connected(wires, "rail.pos", "rail.neg") ||
    connected(wires, "hvac.5v", "hvac.e");
  if (shortPower) {
    mistakes.push("power-short");
    faults.push("3.3 V or VIN is shorted to GND.");
  }

  const resistorBridges = (from: string, to: string) =>
    (connected(wires, from, "res.a") && connected(wires, "res.b", to)) ||
    (connected(wires, from, "res.b") && connected(wires, "res.a", to));
  const ledDirect =
    (connected(wires, "esp32.gpio2", "led.anode") && connected(wires, "led.cathode", "esp32.gnd")) ||
    (connected(wires, "esp32.gpio2", "led.cathode") && connected(wires, "led.anode", "esp32.gnd"));
  const ledViaResistor = resistorBridges("esp32.gpio2", "led.anode") && connected(wires, "led.cathode", "esp32.gnd");
  const ledReversed = resistorBridges("esp32.gpio2", "led.cathode") && connected(wires, "led.anode", "esp32.gnd");
  const missingResistor = placed.has("led") && ledDirect && !ledViaResistor;

  if (missingResistor) {
    mistakes.push("missing-resistor");
    faults.push("The LED is tied to GPIO2 with no current-limiting resistor.");
  }
  if (ledReversed) {
    mistakes.push("reversed-led");
    faults.push("The LED is reversed. Anode and cathode are swapped.");
  }

  const maxReversed =
    connected(wires, "esp32.3v3", "max.gnd") ||
    connected(wires, "esp32.gnd", "max.vcc") ||
    connected(wires, "rail.pos", "max.gnd") ||
    connected(wires, "rail.neg", "max.vcc");
  if (maxReversed) {
    mistakes.push("reversed-polarity");
    faults.push("MAX485 VCC and GND are reversed.");
  }

  const fiveVoltSupply =
    connected(wires, "esp32.vin", "max.vcc") ||
    connected(wires, "hvac.5v", "max.vcc") ||
    (connected(wires, "hvac.5v", "rail.pos") && connected(wires, "rail.pos", "max.vcc"));
  const maxOn5v = fiveVoltSupply && connected(wires, "max.ro", "esp32.gpio16") && !autoDirection;
  if (maxOn5v) {
    mistakes.push("five-volt-ro");
    faults.push("MAX485 is on 5 V and RO can drive about 5 V into ESP32 GPIO16.");
  }

  const usbBackfeed =
    circuit.usbPowered &&
    (connected(wires, "esp32.vin", "hvac.5v") ||
      (connected(wires, "hvac.5v", "rail.pos") && connected(wires, "rail.pos", "esp32.vin")));
  if (usbBackfeed) {
    mistakes.push("usb-backfeed");
    faults.push("USB is plugged in while CN403 5 V is feeding the ESP32, which can back-feed 5 V into the HVAC head.");
  }

  const uartSwapped =
    connected(wires, "esp32.gpio16", "max.di") && connected(wires, "esp32.gpio17", "max.ro");
  if (uartSwapped) {
    mistakes.push("uart-swapped");
    faults.push("UART is swapped. GPIO16 should meet RO, GPIO17 should meet DI.");
  }

  const wrongGpio =
    (connected(wires, "esp32.gpio2", "max.di") || connected(wires, "esp32.gpio2", "max.ro")) &&
    placed.has("max485");
  if (wrongGpio) {
    mistakes.push("wrong-pin");
    faults.push("A MAX485 UART pin landed on GPIO2, which this dry-run uses for the LED.");
  }

  const deTied =
    autoDirection ||
    connected(wires, "max.de", "max.re") ||
    (connected(wires, "esp32.gpio4", "max.de") && connected(wires, "esp32.gpio4", "max.re"));
  const maxPowered =
    (connected(wires, "esp32.3v3", "max.vcc") ||
      connected(wires, "rail.pos", "max.vcc") ||
      connected(wires, "hvac.5v", "max.vcc") ||
      connected(wires, "esp32.vin", "max.vcc")) &&
    (connected(wires, "esp32.gnd", "max.gnd") || connected(wires, "rail.neg", "max.gnd") || connected(wires, "hvac.e", "max.gnd"));
  const uartOk =
    connected(wires, "esp32.gpio16", "max.ro") && connected(wires, "esp32.gpio17", "max.di");

  if (placed.has("max485") && maxPowered && uartOk && !deTied) {
    mistakes.push("missing-direction");
    faults.push("DE and RE are not tied to the direction pin GPIO4.");
  }

  if (circuit.acMarkedLive && (connected(wires, "max.a", "hvac.x") || connected(wires, "max.b", "hvac.y"))) {
    mistakes.push("live-hvac");
    faults.push("XYE wires are landing while the indoor unit is marked live.");
  }

  const ledSafe = Boolean(placed.has("esp32") && placed.has("led") && placed.has("resistor") && ledViaResistor && !ledReversed && !shortPower);
  const ledLit = Boolean(circuit.usbPowered && ledSafe && !missingResistor);
  const max485Safe = Boolean(
    placed.has("max485") && maxPowered && uartOk && deTied && !maxReversed && !maxOn5v && !uartSwapped && !shortPower,
  );
  const xyeSafe = Boolean(
    connected(wires, "max.a", "hvac.x") &&
      connected(wires, "max.b", "hvac.y") &&
      !circuit.acMarkedLive,
  );

  return {
    mistakes: [...new Set(mistakes)],
    ledLit,
    ledSafe,
    max485Safe,
    xyeSafe,
    faults,
  };
}

export function stepCircuitReady(stepId: string, circuit: CircuitState, report: CircuitReport): boolean {
  switch (stepId) {
    case "place-esp32":
      return circuit.placed.includes("esp32") && !circuit.usbPowered;
    case "place-led":
      return circuit.placed.includes("led") && circuit.placed.includes("resistor");
    case "wire-led":
      return report.ledSafe;
    case "power-led":
      return report.ledLit;
    case "place-max485":
      return circuit.placed.includes("max485") && !circuit.usbPowered;
    case "wire-max485":
      return report.max485Safe;
    case "wire-xye":
      return report.xyeSafe;
    default:
      return true;
  }
}
