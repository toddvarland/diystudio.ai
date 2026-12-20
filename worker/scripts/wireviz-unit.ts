import { buildWireVizModel, generateWireVizYaml, renderWireVizFallbackSvg } from "../../src/scripts/guide/wireviz.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const bench = {
  projectGoal: "esphome-midea-xye",
  components: {
    esp32: { name: "HUZZAH32", specs: { logicVoltage: "3.3V" } },
    max485: { name: "HW-519 auto-direction", specs: { logicVoltage: "3.3V", autoDirection: true } },
    resistor: { name: "220 Ω", specs: { resistanceOhms: 220 } },
    led: { name: "LED", specs: { ledColor: "red" } },
  },
  helpers: [
    {
      id: "cap-1000u",
      name: "1000 µF 16 V Bulk Capacitor",
      kind: "bulk-cap",
      pins: [
        { id: "cap1000.pos", label: "+", col: 36, row: "c" },
        { id: "cap1000.neg", label: "−", col: 37, row: "c" },
      ],
    },
  ],
  placed: ["esp32", "max485", "cap-1000u"],
  removed: ["led", "resistor"],
  wires: [
    { from: "hvac.5v", to: "rail.pos" },
    { from: "rail.pos", to: "esp32.vin" },
    { from: "rail.pos", to: "cap1000.pos" },
    { from: "hvac.e", to: "rail.neg" },
    { from: "rail.neg", to: "esp32.gnd" },
    { from: "rail.neg", to: "cap1000.neg" },
    { from: "esp32.3v3", to: "max.vcc" },
    { from: "esp32.gnd", to: "max.gnd" },
    { from: "esp32.gpio17", to: "max.di" },
    { from: "esp32.gpio16", to: "max.ro" },
    { from: "max.a", to: "hvac.x" },
    { from: "max.b", to: "hvac.y" },
    { from: "esp32.gpio2", to: "res.a" },
    { from: "led.cathode", to: "esp32.gnd" },
  ],
  safetyNotes: ["Do not plug USB in while CN403 5 V is feeding VIN."],
};

const model = buildWireVizModel(bench);
const yaml = generateWireVizYaml(bench);
const svg = renderWireVizFallbackSvg(bench);

assert(yaml.includes("connectors:") && yaml.includes("cables:") && yaml.includes("connections:") && yaml.includes("metadata:"), "YAML must include the WireViz top-level keys");
assert(model.connectors.some((item) => item.id === "ESP32" && item.name === "HUZZAH32"), "placed ESP32 must appear with its display name");
assert(model.connectors.some((item) => item.id === "MAX485" && item.pins.some((pin) => pin.label === "TXD") && item.notes.includes("auto-direction")), "auto-direction RS-485 must use TXD/RXD labels");
assert(model.connectors.some((item) => item.id === "CAP_1000U" && item.notes.includes("1000 uF 16 V bulk cap")), "added bulk cap helper must appear");
assert(model.connectors.some((item) => item.id === "CN403"), "wired CN403 must appear");
assert(model.connectors.some((item) => item.id === "RAIL_POS") && model.connectors.some((item) => item.id === "RAIL_NEG"), "wired breadboard rails must appear");
assert(!model.connectors.some((item) => item.id === "LED" || item.id === "RESISTOR"), "removed LED and resistor must stay out of the diagram");
assert(!model.cables.some((cable) => cable.wires.some((wire) => wire.from.startsWith("led") || wire.to.startsWith("led") || wire.from.startsWith("res") || wire.to.startsWith("res"))), "wires to removed parts must not be exported");
assert(yaml.includes("RD") && yaml.includes("BK") && yaml.includes("VT") && yaml.includes("GN") && yaml.includes("YE") && yaml.includes("BU"), "standard WireViz colors must be used");
assert(yaml.includes("Do not plug USB in while CN403 5 V is feeding VIN."), "safety notes must be included");
assert(svg.includes("<svg") && svg.includes("HUZZAH32") && svg.includes("TXD") && svg.includes("CN403"), "fallback SVG must draw the live connectors");
assert(!svg.includes(">LED<") && !svg.includes(">220"), "fallback SVG must omit removed parts");

console.log("wireviz unit ok");
