import {
  analyzeLtspiceBench,
  generateLtspiceAsc,
  generateLtspiceCir,
  renderLtspiceWaveformSvg,
  simulateLtspiceFallback,
  summarizeLtspice,
} from "../../src/scripts/guide/ltspice.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const safeBench = {
  components: {
    esp32: { name: "HUZZAH32", specs: { logicVoltage: "3.3V" } },
    max485: { name: "HW-519 auto-direction", specs: { logicVoltage: "3.3V", autoDirection: true } },
    resistor: { name: "220 Ω", specs: { resistanceOhms: 220 } },
    led: { name: "LED", specs: { ledColor: "red" } },
  },
  helpers: [
    { id: "cap-1000u", name: "1000 µF", kind: "bulk-cap", pins: [] },
    { id: "cap-100n", name: "100 nF", kind: "decoupling", pins: [] },
    { id: "term-120", name: "120 Ω", kind: "termination", pins: [] },
  ],
  placed: ["esp32", "max485", "cap-1000u", "cap-100n", "term-120"],
  removed: ["led", "resistor"],
  wires: [
    { from: "hvac.5v", to: "rail.pos" },
    { from: "esp32.gpio16", to: "max.ro" },
  ],
};

const unsafeBench = {
  components: {
    esp32: { name: "HUZZAH32", specs: { logicVoltage: "3.3V" } },
    max485: { name: "MAX485", specs: { logicVoltage: "5V" } },
    resistor: { name: "220 Ω", specs: { resistanceOhms: 220 } },
    led: { name: "LED", specs: { ledColor: "red" } },
  },
  helpers: [],
  placed: ["esp32", "max485", "resistor", "led"],
  removed: [],
  wires: [{ from: "esp32.gpio16", to: "max.ro" }],
};

const safeAsc = generateLtspiceAsc(safeBench);
const safeCir = generateLtspiceCir(safeBench);
const unsafeAsc = generateLtspiceAsc(unsafeBench);
const unsafeCir = generateLtspiceCir(unsafeBench);
const withBulk = simulateLtspiceFallback(safeBench);
const withoutBulk = simulateLtspiceFallback({ ...safeBench, helpers: [], placed: ["esp32", "max485"] });
const safeSummary = summarizeLtspice(safeBench, withBulk);
const unsafeSummary = summarizeLtspice(unsafeBench, simulateLtspiceFallback(unsafeBench));
const svg = renderLtspiceWaveformSvg(safeBench, withBulk);

assert(safeAsc.startsWith("Version 4") && safeAsc.includes("SHEET") && safeAsc.includes(".tran 0 20m 0 10u"), "asc must be a Version 4 LTspice sheet with the requested tran");
assert(safeAsc.includes("V_CN403") && safeAsc.includes("R_SRC") && safeAsc.includes("C_BULK") && safeAsc.includes("C_DEC") && safeAsc.includes("R_TERM"), "asc must include supply, bulk, decoupling, and termination");
assert(!safeAsc.includes("R_LED") && !safeAsc.includes("D_LED") && !safeCir.includes("R_LED"), "removed LED loop must be omitted");
assert(safeCir.includes(".tran 100u 20m") && safeCir.includes(".print tran v(v5_rail) v(v3v3) v(uart_rx)"), "cir must include ngspice tran print");
assert(unsafeAsc.includes("R_LED") && unsafeCir.includes("D_LED"), "LED loop must appear when resistor and LED remain");
assert(analyzeLtspiceBench(safeBench).rxVolts === 3.3 && safeSummary.rxSafe, "3.3 V transceiver must keep RX safe");
assert(analyzeLtspiceBench(unsafeBench).rxVolts === 5 && !unsafeSummary.rxSafe && unsafeAsc.includes("3.6 V"), "5 V MAX485 wired to ESP32 RX must warn");
assert(summarizeLtspice(safeBench, withBulk).min5 > summarizeLtspice(safeBench, withoutBulk).min5, "bulk capacitor must reduce 5 V rail droop");
assert(svg.includes("<svg") && svg.includes("3.6 V ESP32 GPIO Max") && svg.includes("4.5 V Brownout Warning"), "waveform SVG must plot the warning lines");

console.log("ltspice unit ok");
