import type { BenchComponent, HelperPart } from "./lab/world";
import type { Wire } from "./types";

function isAutoDirectionRs485(part?: { name?: string; specs?: { autoDirection?: boolean; logicVoltage?: string } }): boolean {
  if (!part) return false;
  if (part.specs?.autoDirection) return true;
  return /auto[- ]?direction|hw-?519/i.test(`${part.name ?? ""} ${part.specs?.logicVoltage ?? ""}`);
}

export interface WireVizBench {
  components: Record<string, BenchComponent>;
  helpers: HelperPart[];
  placed: string[];
  removed: string[];
  wires: Array<Pick<Wire, "from" | "to"> & { note?: string }>;
  safetyNotes?: string[];
  projectGoal?: string;
}

export interface WireVizPin {
  id: string;
  label: string;
}

export interface WireVizConnector {
  id: string;
  name: string;
  notes: string;
  pins: WireVizPin[];
}

export interface WireVizCable {
  id: string;
  colors: string[];
  notes: string;
  wires: Array<{ from: string; to: string; color: string }>;
}

export interface WireVizModel {
  connectors: WireVizConnector[];
  cables: WireVizCable[];
  notes: string[];
}

const CORE_DEFAULTS: Record<string, { name: string; pins: WireVizPin[]; notes: string }> = {
  esp32: {
    name: "ESP32",
    notes: "3.3 V controller",
    pins: [
      { id: "esp32.3v3", label: "3V3" },
      { id: "esp32.gnd", label: "GND" },
      { id: "esp32.vin", label: "VIN" },
      { id: "esp32.gpio2", label: "GPIO2" },
      { id: "esp32.gpio4", label: "GPIO4" },
      { id: "esp32.gpio16", label: "GPIO16 RX" },
      { id: "esp32.gpio17", label: "GPIO17 TX" },
      { id: "esp32.gpio18", label: "GPIO18" },
      { id: "esp32.gpio21", label: "GPIO21" },
    ],
  },
  resistor: {
    name: "220 Ω",
    notes: "LED current limit",
    pins: [
      { id: "res.a", label: "R" },
      { id: "res.b", label: "R" },
    ],
  },
  led: {
    name: "LED",
    notes: "Indicator LED",
    pins: [
      { id: "led.anode", label: "A+" },
      { id: "led.cathode", label: "K-" },
    ],
  },
  max485: {
    name: "MAX485",
    notes: "RS-485 transceiver",
    pins: [
      { id: "max.vcc", label: "VCC" },
      { id: "max.gnd", label: "GND" },
      { id: "max.ro", label: "RO" },
      { id: "max.di", label: "DI" },
      { id: "max.de", label: "DE" },
      { id: "max.re", label: "RE" },
      { id: "max.a", label: "A" },
      { id: "max.b", label: "B" },
    ],
  },
};

const AUTO_MAX_PINS: WireVizPin[] = [
  { id: "max.vcc", label: "VCC" },
  { id: "max.gnd", label: "GND" },
  { id: "max.di", label: "TXD" },
  { id: "max.ro", label: "RXD" },
  { id: "max.a", label: "A+" },
  { id: "max.b", label: "B-" },
];

const CN403: WireVizConnector = {
  id: "CN403",
  name: "CN403",
  notes: "Indoor XYE / HVAC connector",
  pins: [
    { id: "hvac.x", label: "X" },
    { id: "hvac.y", label: "Y" },
    { id: "hvac.e", label: "E" },
    { id: "hvac.5v", label: "5V" },
  ],
};

const RAIL_POS: WireVizConnector = {
  id: "RAIL_POS",
  name: "Breadboard + rail",
  notes: "Positive power rail",
  pins: [{ id: "rail.pos", label: "+" }],
};

const RAIL_NEG: WireVizConnector = {
  id: "RAIL_NEG",
  name: "Breadboard - rail",
  notes: "Negative / GND rail",
  pins: [{ id: "rail.neg", label: "-" }],
};

const HELPER_NOTES: Record<string, string> = {
  "cap-1000u": "1000 uF 16 V bulk cap",
  "bulk-cap": "1000 uF 16 V bulk cap",
  "level-shifter": "3.3 V / 5 V logic level shifter",
  "cap-100n": "100 nF decoupling capacitor",
  decoupling: "100 nF decoupling capacitor",
  "term-120": "120 ohm RS-485 termination",
  termination: "120 ohm RS-485 termination",
};

const COLOR_HEX: Record<string, string> = {
  RD: "#c0392b",
  OG: "#e67e22",
  BK: "#1c1916",
  YE: "#c9a227",
  BU: "#2563eb",
  VT: "#7c3aed",
  GN: "#15803d",
  WH: "#d6d3d1",
  GY: "#6b7280",
};

export function wireColorCode(from: string, to: string): string {
  const key = `${from} ${to}`.toLowerCase();
  if (/(^|[^a-z])(5v|vin|rail\.pos|hvac\.5v|cap1000\.pos|\+)([^a-z]|$)/.test(key) || key.includes("rail.pos") || key.includes("hvac.5v")) {
    return "RD";
  }
  if (key.includes("3v3") || key.includes("3.3")) return "OG";
  if (key.includes("gnd") || key.includes("rail.neg") || key.includes("hvac.e") || key.includes("cap1000.neg") || key.includes("cathode")) {
    return "BK";
  }
  if (key.includes("hvac.x") || key.includes("max.a") || key.includes("term.a")) return "YE";
  if (key.includes("hvac.y") || key.includes("max.b") || key.includes("term.b")) return "BU";
  if (key.includes("gpio17") || key.includes("max.di") || key.includes("tx")) return "VT";
  if (key.includes("gpio16") || key.includes("max.ro") || key.includes("rx")) return "GN";
  return key.includes("gpio") ? "WH" : "GY";
}

export function pinOwner(pin: string, helpers: HelperPart[] = []): string {
  if (pin.startsWith("esp32")) return "esp32";
  if (pin.startsWith("res")) return "resistor";
  if (pin.startsWith("led")) return "led";
  if (pin.startsWith("max")) return "max485";
  if (pin.startsWith("hvac")) return "hvac";
  if (pin === "rail.pos") return "rail.pos";
  if (pin === "rail.neg") return "rail.neg";
  return helpers.find((helper) => helper.pins.some((item) => item.id === pin))?.id ?? pin;
}

export function buildWireVizModel(bench: WireVizBench): WireVizModel {
  const removed = new Set(bench.removed ?? []);
  const placed = new Set(bench.placed ?? []);
  const helpers = (bench.helpers ?? []).filter((helper) => helper?.id && !removed.has(helper.id));
  const liveWires = (bench.wires ?? []).filter((wire) => {
    const from = pinOwner(wire.from, helpers);
    const to = pinOwner(wire.to, helpers);
    return !removed.has(from) && !removed.has(to);
  });
  const wired = new Set(liveWires.flatMap((wire) => [wire.from, wire.to]));
  const connectors: WireVizConnector[] = [];

  for (const slot of ["esp32", "max485", "resistor", "led"]) {
    if (removed.has(slot) || !placed.has(slot)) continue;
    connectors.push(coreConnector(slot, bench.components?.[slot]));
  }
  for (const helper of helpers) {
    if (!placed.has(helper.id) && !liveWires.some((wire) => pinOwner(wire.from, helpers) === helper.id || pinOwner(wire.to, helpers) === helper.id)) {
      continue;
    }
    connectors.push({
      id: connectorId(helper.id),
      name: helper.name || helper.id,
      notes: HELPER_NOTES[helper.id] || HELPER_NOTES[helper.kind] || helper.kind || "Helper part",
      pins: helper.pins.map((pin) => ({ id: pin.id, label: pin.label || pin.id })),
    });
  }
  if ([...wired].some((pin) => pin.startsWith("hvac."))) connectors.push(CN403);
  if (wired.has("rail.pos")) connectors.push(RAIL_POS);
  if (wired.has("rail.neg")) connectors.push(RAIL_NEG);

  const pinIndex = new Map<string, { connector: WireVizConnector; index: number }>();
  for (const connector of connectors) {
    connector.pins.forEach((pin, index) => pinIndex.set(pin.id, { connector, index: index + 1 }));
  }

  const groups = new Map<string, WireVizCable>();
  for (const wire of liveWires) {
    const from = pinIndex.get(wire.from);
    const to = pinIndex.get(wire.to);
    if (!from || !to) continue;
    const ends = [from.connector.id, to.connector.id].sort();
    const key = ends.join("__");
    const color = wireColorCode(wire.from, wire.to);
    const oriented = from.connector.id === ends[0] ? { from: wire.from, to: wire.to, color } : { from: wire.to, to: wire.from, color };
    const cable = groups.get(key) ?? {
      id: `W_${ends[0]}_${ends[1]}`.replace(/[^A-Za-z0-9_]/g, "_"),
      colors: [],
      notes: `${ends[0]} to ${ends[1]}`,
      wires: [],
    };
    cable.colors.push(color);
    cable.wires.push(oriented);
    groups.set(key, cable);
  }

  const notes = [
    bench.projectGoal ? `Project: ${bench.projectGoal}` : "DIY Studio bench dry-run",
    ...(bench.safetyNotes ?? []),
  ].filter(Boolean);

  return { connectors, cables: [...groups.values()], notes };
}

export function generateWireVizYaml(bench: WireVizBench): string {
  const model = buildWireVizModel(bench);
  const lines = ["connectors:"];
  if (!model.connectors.length) lines.push("  {}");
  for (const connector of model.connectors) {
    lines.push(`  ${connector.id}:`);
    lines.push(`    type: ${yamlQuote(connector.name)}`);
    lines.push(`    subtype: female`);
    lines.push(`    pinlabels: [${connector.pins.map((pin) => yamlQuote(pin.label)).join(", ")}]`);
    if (connector.notes) lines.push(`    notes: ${yamlQuote(connector.notes)}`);
  }
  lines.push("cables:");
  if (!model.cables.length) lines.push("  {}");
  for (const cable of model.cables) {
    lines.push(`  ${cable.id}:`);
    lines.push(`    wirecount: ${cable.wires.length}`);
    lines.push(`    colors: [${cable.colors.join(", ")}]`);
    lines.push(`    gauge: 0.25 mm2`);
    lines.push(`    length: 0.1 m`);
    lines.push(`    category: bundle`);
    if (cable.notes) lines.push(`    notes: ${yamlQuote(cable.notes)}`);
  }
  lines.push("connections:");
  if (!model.cables.length) lines.push("  []");
  const pinIndex = pinLookup(model);
  for (const cable of model.cables) {
    lines.push("  -");
    const left = cable.wires.map((wire) => pinIndex.get(wire.from));
    const right = cable.wires.map((wire) => pinIndex.get(wire.to));
    const leftId = left[0]?.connector.id ?? "UNKNOWN";
    const rightId = right[0]?.connector.id ?? "UNKNOWN";
    lines.push(`    - ${leftId}: [${left.map((item) => item?.index ?? 1).join(", ")}]`);
    lines.push(`    - ${cable.id}: [${cable.wires.map((_, index) => index + 1).join(", ")}]`);
    lines.push(`    - ${rightId}: [${right.map((item) => item?.index ?? 1).join(", ")}]`);
  }
  lines.push("metadata:");
  lines.push(`  title: ${yamlQuote("DIY Studio bench wiring")}`);
  lines.push(`  notes: ${yamlQuote(model.notes.join(" · ") || "Generated from the live bench")}`);
  return `${lines.join("\n")}\n`;
}

export function renderWireVizFallbackSvg(bench: WireVizBench): string {
  const model = buildWireVizModel(bench);
  const colW = 220;
  const pinH = 18;
  const gapX = 90;
  const gapY = 28;
  const left = model.connectors.filter((_, index) => index % 2 === 0);
  const right = model.connectors.filter((_, index) => index % 2 === 1);
  const positions = new Map<string, { x: number; y: number; w: number; h: number; side: "left" | "right" }>();
  let leftY = 36;
  let rightY = 36;
  for (const connector of left) {
    const h = 28 + connector.pins.length * pinH;
    positions.set(connector.id, { x: 24, y: leftY, w: colW, h, side: "left" });
    leftY += h + gapY;
  }
  for (const connector of right) {
    const h = 28 + connector.pins.length * pinH;
    positions.set(connector.id, { x: 24 + colW + gapX, y: rightY, w: colW, h, side: "right" });
    rightY += h + gapY;
  }
  const width = 24 + colW + gapX + colW + 24;
  const height = Math.max(leftY, rightY, 160) + 70;
  const pinPoint = (pinId: string) => {
    const found = pinLookup(model).get(pinId);
    if (!found) return null;
    const box = positions.get(found.connector.id);
    if (!box) return null;
    const y = box.y + 24 + (found.index - 1) * pinH + 8;
    const x = box.side === "left" ? box.x + box.w : box.x;
    return { x, y, side: box.side };
  };

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Bench wiring diagram">`,
    `<rect width="100%" height="100%" fill="#f7f1e8"/>`,
    `<text x="24" y="22" font-family="Georgia, serif" font-size="16" fill="#1c1916">DIY Studio bench wiring</text>`,
  ];

  model.cables.forEach((cable, cableIndex) => {
    cable.wires.forEach((wire, wireIndex) => {
      const a = pinPoint(wire.from);
      const b = pinPoint(wire.to);
      if (!a || !b) return;
      const midX = a.side === b.side ? Math.max(a.x, b.x) + 28 + cableIndex * 8 + wireIndex * 4 : (a.x + b.x) / 2 + (wireIndex - cable.wires.length / 2) * 6;
      const color = COLOR_HEX[wire.color] || COLOR_HEX.GY;
      parts.push(
        `<path d="M ${a.x} ${a.y} H ${midX} V ${b.y} H ${b.x}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>`,
      );
    });
  });

  for (const connector of model.connectors) {
    const box = positions.get(connector.id);
    if (!box) continue;
    parts.push(`<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6" fill="#fffdf8" stroke="#8a8175"/>`);
    parts.push(`<text x="${box.x + 10}" y="${box.y + 18}" font-family="Source Sans 3, sans-serif" font-size="13" font-weight="700" fill="#1c1916">${escapeXml(connector.name)}</text>`);
    connector.pins.forEach((pin, index) => {
      const y = box.y + 24 + index * pinH + 12;
      const labelX = box.side === "left" ? box.x + 12 : box.x + box.w - 12;
      const anchor = box.side === "left" ? "start" : "end";
      parts.push(`<circle cx="${box.side === "left" ? box.x + box.w : box.x}" cy="${y - 4}" r="3" fill="#c9b56a"/>`);
      parts.push(`<text x="${labelX}" y="${y}" text-anchor="${anchor}" font-family="Source Sans 3, sans-serif" font-size="11" fill="#3f3a34">${escapeXml(pin.label)}</text>`);
    });
  }

  const legend = [
    ["RD", "5V / +"],
    ["OG", "3.3V"],
    ["BK", "GND / - / E"],
    ["YE", "X / A+"],
    ["BU", "Y / B-"],
    ["VT", "TX"],
    ["GN", "RX"],
    ["WH", "GPIO"],
    ["GY", "Other"],
  ];
  legend.forEach((item, index) => {
    const x = 24 + (index % 5) * 110;
    const y = height - 36 + Math.floor(index / 5) * 16;
    parts.push(`<rect x="${x}" y="${y - 8}" width="14" height="8" fill="${COLOR_HEX[item[0]]}"/>`);
    parts.push(`<text x="${x + 18}" y="${y}" font-family="Source Sans 3, sans-serif" font-size="10" fill="#3f3a34">${item[0]} ${item[1]}</text>`);
  });
  parts.push("</svg>");
  return parts.join("");
}

function coreConnector(slot: string, part: BenchComponent | undefined): WireVizConnector {
  const defaults = CORE_DEFAULTS[slot];
  const auto = slot === "max485" && isAutoDirectionRs485(part);
  const notes = [
    auto ? "3.3 V auto-direction" : defaults.notes,
    part?.specs?.logicVoltage,
    part?.specs?.resistanceOhms ? `${part.specs.resistanceOhms} ohm` : "",
    part?.specs?.ledColor ? `${part.specs.ledColor} LED` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id: connectorId(slot),
    name: part?.name || defaults.name,
    notes,
    pins: auto ? AUTO_MAX_PINS : defaults.pins,
  };
}

function connectorId(id: string): string {
  return id.replace(/[^A-Za-z0-9_]/g, "_").replace(/^([^A-Za-z_])/, "_$1").toUpperCase();
}

function pinLookup(model: WireVizModel) {
  const map = new Map<string, { connector: WireVizConnector; index: number }>();
  for (const connector of model.connectors) {
    connector.pins.forEach((pin, index) => map.set(pin.id, { connector, index: index + 1 }));
  }
  return map;
}

function yamlQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);
}
