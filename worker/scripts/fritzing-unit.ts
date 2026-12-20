import { buildFritzingFzzBytes, buildFritzingModel, generateFritzingFz, renderFritzingSvg } from "../../src/scripts/guide/fritzing.ts";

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
    { from: "esp32.gpio17", to: "max.di" },
    { from: "esp32.gpio16", to: "max.ro" },
    { from: "max.a", to: "hvac.x" },
    { from: "max.b", to: "hvac.y" },
    { from: "esp32.gpio2", to: "res.a" },
    { from: "led.cathode", to: "esp32.gnd" },
  ],
  safetyNotes: ["Do not plug USB in while CN403 5 V is feeding VIN."],
};

const model = buildFritzingModel(bench);
const fz = generateFritzingFz(bench);
const svg = renderFritzingSvg(bench);
const fzz = buildFritzingFzzBytes(fz, "bench.fz");
const zipText = new TextDecoder().decode(fzz);

assert(fz.includes("<module") && fz.includes("BreadboardModuleID") && fz.includes("WireModuleID"), "fz must be a Fritzing sketch with breadboard and wires");
assert(fz.includes("HUZZAH32") && fz.includes("HW-519") && fz.includes("TXD"), "placed parts and auto-direction labels must appear");
assert(model.parts.some((part) => part.id === "max485" && part.pins.some((pin) => pin.label === "TXD")), "auto-direction module must expose TXD");
assert(fz.includes("CN403") && fz.includes("pin8W") && fz.includes("pin8X"), "wired CN403 and breadboard rails must appear");
assert(fz.includes("1000") && fz.includes("cap-1000u") || fz.includes("DiyStudiocap1000uModuleID"), "added bulk cap helper must appear");
assert(!fz.includes(">LED<") && !fz.includes("DiyStudioledModuleID") && !fz.includes("DiyStudioresistorModuleID"), "removed LED and resistor must stay out of the sketch");
assert(!model.wires.some((wire) => wire.from.startsWith("led") || wire.to.startsWith("res")), "wires to removed parts must be omitted");
assert(fz.includes("#cc1414") && fz.includes("#1c1916") && fz.includes("#7c3aed") && fz.includes("#15803d"), "jumper colors must follow the Fritzing palette");
assert(fz.includes("Do not plug USB in while CN403 5 V is feeding VIN."), "safety notes must be stored on the sketch");
assert(svg.includes("<svg") && svg.includes("HUZZAH32") && svg.includes("CN403") && svg.includes("63") === false || svg.includes("Breadboard") || svg.includes("rect"), "SVG preview must render the breadboard scene");
assert(svg.includes("HUZZAH32") && svg.includes("CN403") && !svg.includes(">LED<"), "SVG preview must include live parts and omit removed ones");
assert(fzz[0] === 0x50 && fzz[1] === 0x4b && fzz[2] === 0x03 && fzz[3] === 0x04, "fzz must start with ZIP local-file magic bytes");
assert(zipText.includes("bench.fz"), "fzz must contain the bench.fz entry");
assert(zipText.includes("part.DiyStudioesp32ModuleID.fzp"), "fzz must bundle custom part definitions");

console.log("fritzing unit ok");
