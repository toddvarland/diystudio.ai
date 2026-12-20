import type { BenchComponent, HelperPart } from "./lab/world";
import type { Wire } from "./types";

export interface LtspiceBench {
  components: Record<string, BenchComponent>;
  helpers: HelperPart[];
  placed: string[];
  removed: string[];
  wires: Array<Pick<Wire, "from" | "to">>;
}

export interface SpicePoint {
  time: number;
  v5: number;
  v3v3: number;
  uartRx: number;
}

export interface LtspiceModel {
  bulk: boolean;
  decoupling: boolean;
  termination: boolean;
  ledLoop: boolean;
  levelShifted: boolean;
  rxVolts: number;
  rxWarning: boolean;
  ledOhms: number;
  transceiver: string;
}

export function analyzeLtspiceBench(bench: LtspiceBench): LtspiceModel {
  const removed = new Set(bench.removed ?? []);
  const placed = new Set(bench.placed ?? []);
  const helpers = (bench.helpers ?? []).filter((helper) => helper?.id && !removed.has(helper.id));
  const helperIds = new Set(helpers.map((helper) => helper.id));
  const live = (id: string) => !removed.has(id) && (placed.has(id) || helperIds.has(id));
  const max = bench.components?.max485;
  const maxText = `${max?.name ?? ""} ${max?.specs?.logicVoltage ?? ""}`.toLowerCase();
  const threeVolt = Boolean(max?.specs?.autoDirection) || /3\.3|hw-?519|max3485|auto[- ]?direction/.test(maxText);
  const fiveVolt = !threeVolt && (live("max485") || /5\s*v|max485/.test(maxText) || !maxText.trim());
  const levelShifted = live("level-shifter") || helperIds.has("level-shifter");
  const rxWired = (bench.wires ?? []).some(
    (wire) =>
      (wire.from === "esp32.gpio16" && (wire.to === "max.ro" || wire.to.startsWith("shift."))) ||
      (wire.to === "esp32.gpio16" && (wire.from === "max.ro" || wire.from.startsWith("shift."))),
  );
  const rxVolts = fiveVolt && !levelShifted && (rxWired || live("max485")) ? 5 : 3.3;
  return {
    bulk: live("cap-1000u") || helpers.some((helper) => helper.kind === "bulk-cap"),
    decoupling: live("cap-100n") || helpers.some((helper) => helper.kind === "decoupling"),
    termination: live("term-120") || helpers.some((helper) => helper.kind === "termination"),
    ledLoop: live("resistor") && live("led"),
    levelShifted,
    rxVolts,
    rxWarning: rxVolts > 3.6,
    ledOhms: bench.components?.resistor?.specs?.resistanceOhms || 220,
    transceiver: max?.name || "MAX485",
  };
}

export function generateLtspiceAsc(bench: LtspiceBench): string {
  const model = analyzeLtspiceBench(bench);
  const lines = [
    "Version 4",
    "SHEET 1 980 720",
    "WIRE 80 80 200 80",
    "WIRE 200 80 320 80",
    "WIRE 320 80 480 80",
    "WIRE 80 80 80 200",
    "WIRE 80 200 80 280",
    "WIRE 480 80 480 200",
    "WIRE 480 200 480 280",
    "FLAG 80 280 0",
    "FLAG 320 80 +5V",
    "FLAG 640 80 +3V3",
    "FLAG 800 160 UART_RX",
    "SYMBOL voltage 80 80 R0",
    "SYMATTR InstName V_CN403",
    "SYMATTR Value 5",
    "SYMBOL res 200 64 R90",
    "SYMATTR InstName R_SRC",
    "SYMATTR Value 2",
    "SYMBOL current 480 200 R0",
    "SYMATTR InstName I_ESP32",
    "SYMATTR Value PULSE(80m 320m 4m 100u 100u 3m 10m)",
    "SYMBOL voltage 640 80 R0",
    "SYMATTR InstName V_3V3",
    "SYMATTR Value 3.3",
    "SYMBOL voltage 800 160 R0",
    "SYMATTR InstName V_RX",
    `SYMATTR Value ${model.rxVolts}`,
  ];
  if (model.bulk) {
    lines.push(
      "WIRE 360 80 360 160",
      "WIRE 360 200 360 280",
      "SYMBOL res 344 80 R0",
      "SYMATTR InstName R_ESR",
      "SYMATTR Value 0.1",
      "SYMBOL cap 344 160 R0",
      "SYMATTR InstName C_BULK",
      "SYMATTR Value 1000µ",
    );
  }
  if (model.decoupling) {
    lines.push("SYMBOL cap 520 160 R0", "SYMATTR InstName C_DEC", "SYMATTR Value 100n");
  }
  if (model.termination) {
    lines.push("SYMBOL res 720 240 R0", "SYMATTR InstName R_TERM", "SYMATTR Value 120");
  }
  if (model.ledLoop) {
    lines.push(
      "SYMBOL res 120 360 R90",
      "SYMATTR InstName R_LED",
      `SYMATTR Value ${model.ledOhms}`,
      "SYMBOL LED 240 360 R0",
      "SYMATTR InstName D_LED",
      "SYMATTR Value LED",
    );
  }
  lines.push(
    "TEXT 40 640 Left 2 !.tran 0 20m 0 10u",
    `TEXT 40 664 Left 2 ;${model.rxWarning ? "WARN: UART RX exceeds ESP32 3.6 V absolute max" : "UART RX is within ESP32 GPIO limits"}`,
    `TEXT 40 688 Left 2 ;Bulk cap ${model.bulk ? "present" : "absent"}; transceiver ${model.transceiver}`,
  );
  return `${lines.join("\n")}\n`;
}

export function generateLtspiceCir(bench: LtspiceBench): string {
  const model = analyzeLtspiceBench(bench);
  const lines = [
    "* DIY Studio bench transient",
    "V_CN403 cn403 0 5",
    "R_SRC cn403 v5_rail 2",
    "I_ESP32 v5_rail 0 PULSE(80m 320m 4m 100u 100u 3m 10m)",
    "V_3V3 v3v3 0 3.3",
    `V_RX uart_rx 0 ${model.rxVolts}`,
    "R_3V3 v3v3 0 1k",
    "R_RX uart_rx 0 10k",
  ];
  if (model.bulk) {
    lines.push("R_ESR v5_rail bulk 0.1", "C_BULK bulk 0 1000u");
  } else {
    lines.push("C_RAIL v5_rail 0 10u");
  }
  if (model.decoupling) lines.push("C_DEC v5_rail 0 100n");
  if (model.termination) lines.push("R_TERM rs485_a rs485_b 120", "R_A rs485_a 0 1k", "R_B rs485_b 0 1k");
  if (model.ledLoop) {
    lines.push(
      ".model DLED D(Is=2e-12 Rs=4 N=1.8)",
      `R_LED v3v3 led_a ${model.ledOhms}`,
      "D_LED led_a 0 DLED",
    );
  }
  lines.push(".tran 100u 20m", ".print tran v(v5_rail) v(v3v3) v(uart_rx)", ".end", "");
  return lines.join("\n");
}

export function simulateLtspiceFallback(bench: LtspiceBench): SpicePoint[] {
  const model = analyzeLtspiceBench(bench);
  const points: SpicePoint[] = [];
  const dt = 100e-6;
  const rSrc = 2;
  const cap = model.bulk ? 1000e-6 : 10e-6;
  const esr = model.bulk ? 0.1 : 0.4;
  let vCap = 5;
  for (let t = 0; t <= 0.02 + 1e-12; t += dt) {
    const load = pulseCurrent(t);
    const iSrc = (5 - vCap) / (rSrc + esr);
    vCap += ((iSrc - load) / cap) * dt;
    const v5 = Math.max(0, vCap - load * esr);
    const v3 = v5 < 3.6 ? Math.max(0, v5 - 0.2) : 3.3;
    points.push({ time: t, v5, v3v3: v3, uartRx: model.rxVolts });
  }
  return points;
}

export function summarizeLtspice(bench: LtspiceBench, points: SpicePoint[]) {
  const model = analyzeLtspiceBench(bench);
  const min5 = points.reduce((min, point) => Math.min(min, point.v5), Number.POSITIVE_INFINITY);
  const peakRx = points.reduce((max, point) => Math.max(max, point.uartRx), 0);
  const ledCurrent = model.ledLoop ? Math.max(0, (3.3 - 1.8) / model.ledOhms) : 0;
  return {
    model,
    min5,
    peakRx,
    ledCurrent,
    rxSafe: peakRx <= 3.6,
    brownout: min5 < 4.5,
  };
}

export function renderLtspiceWaveformSvg(bench: LtspiceBench, points = simulateLtspiceFallback(bench)): string {
  const summary = summarizeLtspice(bench, points);
  const width = 720;
  const height = 320;
  const left = 48;
  const right = 700;
  const top = 28;
  const bottom = 250;
  const xOf = (time: number) => left + (time / 0.02) * (right - left);
  const yOf = (volts: number) => bottom - (volts / 6) * (bottom - top);
  const path = (key: keyof SpicePoint, color: string) => {
    const d = points
      .map((point, index) => `${index ? "L" : "M"} ${xOf(point.time).toFixed(1)} ${yOf(Number(point[key])).toFixed(1)}`)
      .join(" ");
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2"/>`;
  };
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="LTspice transient waveform">`,
    `<rect width="100%" height="100%" fill="#f7f1e8"/>`,
    `<text x="48" y="18" font-size="14" fill="#1c1916">Bench transient 0–20 ms</text>`,
    `<line x1="${left}" y1="${top}" x2="${left}" y2="${bottom}" stroke="#8a8175"/>`,
    `<line x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}" stroke="#8a8175"/>`,
    `<line x1="${left}" y1="${yOf(3.6)}" x2="${right}" y2="${yOf(3.6)}" stroke="#b91c1c" stroke-dasharray="5 4"/>`,
    `<line x1="${left}" y1="${yOf(4.5)}" x2="${right}" y2="${yOf(4.5)}" stroke="#d97706" stroke-dasharray="5 4"/>`,
    `<text x="${right - 150}" y="${yOf(3.6) - 4}" font-size="10" fill="#b91c1c">3.6 V ESP32 GPIO Max</text>`,
    `<text x="${right - 160}" y="${yOf(4.5) - 4}" font-size="10" fill="#d97706">4.5 V Brownout Warning</text>`,
    path("v5", "#cc1414"),
    path("v3v3", "#ff8c00"),
    path("uartRx", "#2563eb"),
    `<text x="56" y="272" font-size="11" fill="#cc1414">V(5V_RAIL)</text>`,
    `<text x="150" y="272" font-size="11" fill="#ff8c00">V(3V3)</text>`,
    `<text x="220" y="272" font-size="11" fill="#2563eb">V(UART_RX)</text>`,
    `<text x="48" y="298" font-size="11" fill="#1c1916">Min 5 V rail ${summary.min5.toFixed(2)} V · Peak RX ${summary.peakRx.toFixed(2)} V ${summary.rxSafe ? "PASS" : "WARN"} · Bulk cap ${summary.model.bulk ? "present" : "absent"}${summary.model.ledLoop ? ` · LED ${ (summary.ledCurrent * 1000).toFixed(1) } mA` : ""}</text>`,
    "</svg>",
  ].join("");
}

function pulseCurrent(time: number): number {
  const period = 0.01;
  const local = time % period;
  if (local >= 0.004 && local < 0.007) return 0.32;
  return 0.08;
}
