import type { BenchComponent, HelperPart } from "./lab/world";
import type { Wire } from "./types";

export interface FritzingBench {
  components: Record<string, BenchComponent>;
  helpers: HelperPart[];
  placed: string[];
  removed: string[];
  wires: Array<Pick<Wire, "from" | "to"> & { note?: string }>;
  layout?: Record<string, { x: number; z: number; rot: number }>;
  safetyNotes?: string[];
  projectGoal?: string;
}

interface PinDef {
  id: string;
  label: string;
  col: number;
  row: string;
}

interface PartDef {
  id: string;
  moduleId: string;
  name: string;
  kind: string;
  notes: string;
  pins: PinDef[];
  x: number;
  y: number;
}

const PITCH = 9;
const BOARD_X = 36;
const BOARD_Y = 36;
const COLS = 63;

const ROW_Y: Record<string, number> = {
  "top+": 18,
  "top-": 30,
  a: 48,
  b: 57,
  c: 66,
  d: 75,
  e: 84,
  f: 111,
  g: 120,
  h: 129,
  i: 138,
  j: 147,
  "bot-": 165,
  "bot+": 177,
};

const CORE_PINS: Record<string, PinDef[]> = {
  esp32: [
    { id: "esp32.3v3", label: "3V3", col: 19, row: "b" },
    { id: "esp32.gnd", label: "GND", col: 21, row: "b" },
    { id: "esp32.vin", label: "VIN", col: 23, row: "b" },
    { id: "esp32.gpio2", label: "GPIO2", col: 19, row: "i" },
    { id: "esp32.gpio4", label: "GPIO4", col: 21, row: "i" },
    { id: "esp32.gpio16", label: "GPIO16 RX", col: 23, row: "i" },
    { id: "esp32.gpio17", label: "GPIO17 TX", col: 25, row: "i" },
    { id: "esp32.gpio18", label: "GPIO18", col: 26, row: "i" },
    { id: "esp32.gpio21", label: "GPIO21", col: 28, row: "i" },
  ],
  resistor: [
    { id: "res.a", label: "R", col: 40, row: "c" },
    { id: "res.b", label: "R", col: 46, row: "c" },
  ],
  led: [
    { id: "led.anode", label: "A+", col: 50, row: "c" },
    { id: "led.cathode", label: "K-", col: 52, row: "c" },
  ],
  max485: [
    { id: "max.vcc", label: "VCC", col: 40, row: "g" },
    { id: "max.gnd", label: "GND", col: 41, row: "g" },
    { id: "max.ro", label: "RO", col: 42, row: "g" },
    { id: "max.di", label: "DI", col: 43, row: "g" },
    { id: "max.de", label: "DE", col: 40, row: "j" },
    { id: "max.re", label: "RE", col: 41, row: "j" },
    { id: "max.a", label: "A", col: 42, row: "j" },
    { id: "max.b", label: "B", col: 43, row: "j" },
  ],
};

const AUTO_MAX_PINS: PinDef[] = [
  { id: "max.vcc", label: "VCC", col: 40, row: "g" },
  { id: "max.gnd", label: "GND", col: 41, row: "g" },
  { id: "max.di", label: "TXD", col: 43, row: "g" },
  { id: "max.ro", label: "RXD", col: 42, row: "g" },
  { id: "max.a", label: "A+", col: 42, row: "j" },
  { id: "max.b", label: "B-", col: 43, row: "j" },
];

export function fritzingWireColor(from: string, to: string): string {
  const key = `${from} ${to}`.toLowerCase();
  if (key.includes("rail.pos") || key.includes("hvac.5v") || key.includes("vin") || key.includes("cap1000.pos")) return "#cc1414";
  if (key.includes("3v3") || key.includes("3.3")) return "#ff8c00";
  if (key.includes("gnd") || key.includes("rail.neg") || key.includes("hvac.e") || key.includes("cap1000.neg") || key.includes("cathode")) return "#1c1916";
  if (key.includes("hvac.x") || key.includes("max.a") || key.includes("term.a")) return "#e0b000";
  if (key.includes("hvac.y") || key.includes("max.b") || key.includes("term.b")) return "#2563eb";
  if (key.includes("gpio17") || key.includes("max.di") || key.includes("tx")) return "#7c3aed";
  if (key.includes("gpio16") || key.includes("max.ro") || key.includes("rx")) return "#15803d";
  return "#6b7280";
}

export function buildFritzingModel(bench: FritzingBench) {
  const removed = new Set(bench.removed ?? []);
  const placed = new Set(bench.placed ?? []);
  const helpers = (bench.helpers ?? []).filter((helper) => helper?.id && !removed.has(helper.id));
  const liveWires = (bench.wires ?? []).filter((wire) => {
    const from = pinOwner(wire.from, helpers);
    const to = pinOwner(wire.to, helpers);
    return !removed.has(from) && !removed.has(to);
  });
  const wired = new Set(liveWires.flatMap((wire) => [wire.from, wire.to]));
  const parts: PartDef[] = [];

  for (const slot of ["esp32", "max485", "resistor", "led"]) {
    if (removed.has(slot) || !placed.has(slot)) continue;
    parts.push(corePart(slot, bench.components?.[slot], bench.layout?.[slot]));
  }
  for (const helper of helpers) {
    if (!placed.has(helper.id) && !liveWires.some((wire) => pinOwner(wire.from, helpers) === helper.id || pinOwner(wire.to, helpers) === helper.id)) {
      continue;
    }
    const pins = helper.pins.map((pin) => ({ id: pin.id, label: pin.label || pin.id, col: pin.col, row: pin.row }));
    const origin = pins[0] ?? { col: 10, row: "d" };
    parts.push({
      id: helper.id,
      moduleId: moduleIdFor(helper.id),
      name: helper.name || helper.id,
      kind: helper.kind || "helper",
      notes: helperNote(helper),
      pins,
      ...holePoint(origin.col, origin.row),
    });
  }
  if ([...wired].some((pin) => pin.startsWith("hvac."))) {
    parts.push({
      id: "hvac",
      moduleId: "DiyStudioCN403ModuleID",
      name: "CN403",
      kind: "cn403",
      notes: "Indoor XYE / HVAC 4-pin connector",
      pins: [
        { id: "hvac.x", label: "X", col: 0, row: "cn" },
        { id: "hvac.y", label: "Y", col: 0, row: "cn" },
        { id: "hvac.e", label: "E", col: 0, row: "cn" },
        { id: "hvac.5v", label: "5V", col: 0, row: "cn" },
      ],
      x: BOARD_X + COLS * PITCH + 36,
      y: BOARD_Y + 70,
    });
  }

  return {
    parts,
    wires: liveWires,
    rails: {
      pos: wired.has("rail.pos"),
      neg: wired.has("rail.neg"),
    },
    notes: [bench.projectGoal ? `Project: ${bench.projectGoal}` : "DIY Studio bench", ...(bench.safetyNotes ?? [])].filter(Boolean),
  };
}

export function generateFritzingFz(bench: FritzingBench): string {
  const model = buildFritzingModel(bench);
  const instances: string[] = [];
  const indexByPart = new Map<string, number>();
  let nextIndex = 1000;

  instances.push(breadboardInstance(nextIndex));
  const breadboardIndex = nextIndex;
  nextIndex += 1;

  for (const part of model.parts) {
    indexByPart.set(part.id, nextIndex);
    instances.push(partInstance(part, nextIndex, model.wires, breadboardIndex, nextIndex + (model.parts.length - model.parts.indexOf(part))));
    nextIndex += 1;
  }

  model.wires.forEach((wire, wireIndex) => {
    instances.push(wireInstance(wire, nextIndex, wireIndex, model, indexByPart, breadboardIndex));
    nextIndex += 1;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<module fritzingVersion="0.9.10" icon="">
  <views>
    <view name="breadboardView" backgroundColor="#ffffff" gridSize="0.1in" showGrid="0" alignToGrid="1" viewFromBelow="0"/>
    <view name="schematicView" backgroundColor="#ffffff" gridSize="0.1in" showGrid="0" alignToGrid="1" viewFromBelow="0"/>
    <view name="pcbView" backgroundColor="#ffffff" gridSize="0.05in" showGrid="0" alignToGrid="1" viewFromBelow="0"/>
  </views>
  <instances>
${instances.join("\n")}
  </instances>
  <notes>${xmlEscape(model.notes.join(" · "))}</notes>
</module>
`;
}

export function renderFritzingSvg(bench: FritzingBench): string {
  const model = buildFritzingModel(bench);
  const width = BOARD_X + COLS * PITCH + 120;
  const height = 250;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Fritzing breadboard preview">`,
    `<rect width="100%" height="100%" fill="#f4efe6"/>`,
    `<rect x="${BOARD_X - 10}" y="${BOARD_Y}" width="${COLS * PITCH + 20}" height="190" rx="8" fill="#f7f1df" stroke="#c4b59a"/>`,
  ];

  for (let col = 1; col <= COLS; col += 1) {
    const x = holeX(col);
    parts.push(`<rect x="${x - 3}" y="${BOARD_Y + 14}" width="6" height="6" fill="#f3d0d0"/>`);
    parts.push(`<rect x="${x - 3}" y="${BOARD_Y + 26}" width="6" height="6" fill="#d0d7f3"/>`);
    for (const row of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]) {
      parts.push(`<rect x="${x - 2.4}" y="${BOARD_Y + ROW_Y[row] - 2.4}" width="4.8" height="4.8" rx="0.6" fill="#d9d0c1"/>`);
    }
  }
  parts.push(`<rect x="${BOARD_X}" y="${BOARD_Y + 92}" width="${COLS * PITCH}" height="12" fill="#efe6d2"/>`);
  parts.push(`<text x="${BOARD_X}" y="${BOARD_Y + 12}" font-size="9" fill="#b42318">+</text>`);
  parts.push(`<text x="${BOARD_X}" y="${BOARD_Y + 36}" font-size="9" fill="#1d4ed8">−</text>`);

  for (const part of model.parts) parts.push(partSvg(part));

  model.wires.forEach((wire, index) => {
    const a = endpointPoint(wire.from, model);
    const b = endpointPoint(wire.to, model);
    if (!a || !b) return;
    const midY = Math.min(a.y, b.y) - 16 - (index % 5) * 5;
    parts.push(
      `<path d="M ${a.x} ${a.y} C ${a.x} ${midY}, ${b.x} ${midY}, ${b.x} ${b.y}" fill="none" stroke="${fritzingWireColor(wire.from, wire.to)}" stroke-width="2.4" stroke-linecap="round"/>`,
    );
  });

  const legend = [
    ["#cc1414", "5V / +"],
    ["#ff8c00", "3.3V"],
    ["#1c1916", "GND / − / E"],
    ["#e0b000", "X / A+"],
    ["#2563eb", "Y / B−"],
    ["#7c3aed", "TX"],
    ["#15803d", "RX"],
  ];
  legend.forEach((item, index) => {
    const x = 24 + index * 92;
    parts.push(`<rect x="${x}" y="${height - 22}" width="14" height="8" fill="${item[0]}"/>`);
    parts.push(`<text x="${x + 18}" y="${height - 14}" font-size="10" fill="#3f3a34">${item[1]}</text>`);
  });
  parts.push("</svg>");
  return parts.join("");
}

export function buildFritzingFzzBytes(fzXml: string, filename = "bench.fz"): Uint8Array {
  const model = parsePartIds(fzXml);
  const files: Array<{ name: string; data: Uint8Array }> = [{ name: filename, data: encode(fzXml) }];
  for (const part of model) {
    files.push({ name: `part.${part.moduleId}.fzp`, data: encode(partFzp(part)) });
    files.push({ name: `svg.breadboard.${part.moduleId}.svg`, data: encode(partIconSvg(part)) });
    files.push({ name: `svg.schematic.${part.moduleId}.svg`, data: encode(partIconSvg(part)) });
    files.push({ name: `svg.pcb.${part.moduleId}.svg`, data: encode(partIconSvg(part)) });
  }
  return zipStore(files);
}

function corePart(slot: string, part: BenchComponent | undefined, pose?: { x: number; z: number; rot: number }): PartDef {
  const auto = slot === "max485" && isAutoDirection(part);
  const pins = auto ? AUTO_MAX_PINS : CORE_PINS[slot];
  const shifted = pose ? shiftPins(pins, pose) : pins;
  const origin = shifted[0];
  const notes = [
    part?.name,
    auto ? "3.3 V auto-direction" : "",
    part?.specs?.logicVoltage,
    part?.specs?.resistanceOhms ? `${part.specs.resistanceOhms} ohm` : "",
    part?.specs?.ledColor,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id: slot,
    moduleId: moduleIdFor(slot),
    name: part?.name || defaultName(slot),
    kind: slot,
    notes: notes || defaultName(slot),
    pins: shifted,
    ...holePoint(origin.col, origin.row),
  };
}

function shiftPins(pins: PinDef[], pose: { x: number; z: number }): PinDef[] {
  const origin = pins[0];
  const col = colFromX(pose.x);
  const row = rowFromZ(pose.z);
  const dCol = col - origin.col;
  const rows = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
  const dRow = rows.indexOf(row) - rows.indexOf(origin.row);
  if (!Number.isFinite(dCol) || dRow === 0 && dCol === 0) return pins;
  return pins.map((pin) => ({
    ...pin,
    col: Math.min(COLS, Math.max(1, pin.col + dCol)),
    row: rows[Math.min(rows.length - 1, Math.max(0, rows.indexOf(pin.row) + (Number.isFinite(dRow) ? dRow : 0)))] || pin.row,
  }));
}

function breadboardInstance(modelIndex: number): string {
  return `    <instance moduleIdRef="BreadboardModuleID" modelIndex="${modelIndex}" path=":/resources/parts/core/breadboard.fzp">
      <title>Breadboard 63</title>
      <property name="columns" value="63"/>
      <views>
        <breadboardView layer="breadboardbreadboard"><geometry z="1.5" x="${BOARD_X}" y="${BOARD_Y}"/></breadboardView>
        <schematicView layer="schematic"><geometry z="1.5" x="0" y="0"/></schematicView>
        <pcbView layer="copper0"><geometry z="1.5" x="0" y="0"/></pcbView>
      </views>
    </instance>`;
}

function partInstance(part: PartDef, modelIndex: number, wires: FritzingBench["wires"], breadboardIndex: number, wireStart: number): string {
  const connectors = part.pins
    .map((pin, index) => {
      const connects = wires
        .filter((wire) => wire.from === pin.id || wire.to === pin.id)
        .map((wire) => {
          const wireModel = wireStart + wires.indexOf(wire);
          const connectorId = wire.from === pin.id ? "connector0" : "connector1";
          return `            <connect connectorId="${connectorId}" modelIndex="${wireModel}" layer="breadboardWire"/>`;
        });
      if (pin.col > 0) {
        connects.push(`            <connect connectorId="${breadboardConnector(pin.col, pin.row)}" modelIndex="${breadboardIndex}" layer="breadboardbreadboard"/>`);
      }
      return `        <connector connectorId="connector${index}" layer="breadboardbreadboard">
          <connects>
${connects.join("\n")}
          </connects>
        </connector>`;
    })
    .join("\n");
  return `    <instance moduleIdRef="${part.moduleId}" modelIndex="${modelIndex}" path="part.${part.moduleId}.fzp">
      <title>${xmlEscape(part.name)}</title>
      <property name="notes" value="${xmlEscape(part.notes)}"/>
      <property name="pins" value="${xmlEscape(part.pins.map((pin) => pin.label).join(", "))}"/>
      <views>
        <breadboardView layer="breadboard"><geometry z="2.5" x="${part.x}" y="${part.y}"/></breadboardView>
        <schematicView layer="schematic"><geometry z="2.5" x="${part.x}" y="${part.y}"/></schematicView>
        <pcbView layer="copper0"><geometry z="2.5" x="${part.x}" y="${part.y}"/></pcbView>
      </views>
      <connectors>
${connectors}
      </connectors>
    </instance>`;
}

function wireInstance(
  wire: FritzingBench["wires"][number],
  modelIndex: number,
  wireIndex: number,
  model: ReturnType<typeof buildFritzingModel>,
  indexByPart: Map<string, number>,
  breadboardIndex: number,
): string {
  const from = endpointRef(wire.from, model, indexByPart, breadboardIndex);
  const to = endpointRef(wire.to, model, indexByPart, breadboardIndex);
  const a = endpointPoint(wire.from, model) ?? { x: 0, y: 0 };
  const b = endpointPoint(wire.to, model) ?? { x: 40, y: 0 };
  const color = fritzingWireColor(wire.from, wire.to);
  return `    <instance moduleIdRef="WireModuleID" modelIndex="${modelIndex}" path=":/resources/parts/core/wire.fzp">
      <title>Wire ${wireIndex + 1}</title>
      <property name="color" value="${color}"/>
      <views>
        <breadboardView layer="breadboardWire">
          <geometry z="3.5" x="${a.x}" y="${a.y}" x1="0" y1="0" x2="${b.x - a.x}" y2="${b.y - a.y}" wireFlags="64"/>
          <wireExtras mils="22.2222" color="${color}" opacity="1"/>
        </breadboardView>
      </views>
      <connectors>
        <connector connectorId="connector0" layer="breadboardWire">
          <connects>
            <connect connectorId="${from.connectorId}" modelIndex="${from.modelIndex}" layer="${from.layer}"/>
          </connects>
        </connector>
        <connector connectorId="connector1" layer="breadboardWire">
          <connects>
            <connect connectorId="${to.connectorId}" modelIndex="${to.modelIndex}" layer="${to.layer}"/>
          </connects>
        </connector>
      </connectors>
    </instance>`;
}

function endpointRef(
  pin: string,
  model: ReturnType<typeof buildFritzingModel>,
  indexByPart: Map<string, number>,
  breadboardIndex: number,
) {
  if (pin === "rail.pos") return { connectorId: "pin8W", modelIndex: breadboardIndex, layer: "breadboardbreadboard" };
  if (pin === "rail.neg") return { connectorId: "pin8X", modelIndex: breadboardIndex, layer: "breadboardbreadboard" };
  const part = model.parts.find((item) => item.pins.some((entry) => entry.id === pin));
  const index = part?.pins.findIndex((entry) => entry.id === pin) ?? 0;
  return {
    connectorId: `connector${Math.max(0, index)}`,
    modelIndex: indexByPart.get(part?.id ?? "") ?? breadboardIndex,
    layer: "breadboardbreadboard",
  };
}

function endpointPoint(pin: string, model: ReturnType<typeof buildFritzingModel>): { x: number; y: number } | null {
  if (pin === "rail.pos") return { x: holeX(8), y: BOARD_Y + ROW_Y["top+"] };
  if (pin === "rail.neg") return { x: holeX(8), y: BOARD_Y + ROW_Y["top-"] };
  const part = model.parts.find((item) => item.pins.some((entry) => entry.id === pin));
  const found = part?.pins.find((entry) => entry.id === pin);
  if (!part || !found) return null;
  if (found.col > 0) return holePoint(found.col, found.row);
  const index = part.pins.indexOf(found);
  return { x: part.x + 18, y: part.y + 16 + index * 14 };
}

function partSvg(part: PartDef): string {
  if (part.kind === "esp32") {
    return `<g><rect x="${part.x - 16}" y="${part.y - 10}" width="130" height="110" rx="4" fill="#121820"/><text x="${part.x - 8}" y="${part.y + 8}" font-size="10" fill="#f8fafc">${xmlEscape(part.name)}</text>${pinLabels(part, "#e2e8f0")}</g>`;
  }
  if (part.kind === "max485") {
    return `<g><rect x="${part.x - 10}" y="${part.y - 8}" width="52" height="48" rx="3" fill="#1d4f91"/><text x="${part.x - 6}" y="${part.y + 6}" font-size="8" fill="#eff6ff">${xmlEscape(part.name)}</text>${pinLabels(part, "#dbeafe")}</g>`;
  }
  if (part.kind === "resistor") {
    return `<g><rect x="${part.x}" y="${part.y - 4}" width="54" height="8" rx="3" fill="#d6b48a"/><rect x="${part.x + 10}" y="${part.y - 4}" width="4" height="8" fill="#b91c1c"/><rect x="${part.x + 18}" y="${part.y - 4}" width="4" height="8" fill="#b91c1c"/><rect x="${part.x + 26}" y="${part.y - 4}" width="4" height="8" fill="#92400e"/><text x="${part.x}" y="${part.y - 8}" font-size="8" fill="#3f3a34">${xmlEscape(part.name)}</text></g>`;
  }
  if (part.kind === "led") {
    return `<g><circle cx="${part.x + 9}" cy="${part.y}" r="8" fill="#dc2626"/><text x="${part.x - 4}" y="${part.y - 12}" font-size="8" fill="#3f3a34">${xmlEscape(part.name)}</text></g>`;
  }
  if (part.kind === "bulk-cap" || part.id === "cap-1000u") {
    return `<g><circle cx="${part.x + 6}" cy="${part.y}" r="12" fill="#2b2f36"/><rect x="${part.x + 12}" y="${part.y - 12}" width="5" height="24" fill="#d8dde3"/><text x="${part.x - 8}" y="${part.y - 16}" font-size="8" fill="#3f3a34">${xmlEscape(part.name)}</text></g>`;
  }
  if (part.kind === "level-shifter") {
    return `<g><rect x="${part.x - 8}" y="${part.y - 8}" width="70" height="28" rx="3" fill="#2f5f8a"/><text x="${part.x - 4}" y="${part.y + 6}" font-size="8" fill="#eff6ff">${xmlEscape(part.name)}</text></g>`;
  }
  if (part.kind === "cn403") {
    return `<g><rect x="${part.x}" y="${part.y}" width="42" height="64" rx="3" fill="#f8fafc" stroke="#94a3b8"/><text x="${part.x + 4}" y="${part.y + 12}" font-size="9" fill="#1c1916">CN403</text>${part.pins
      .map((pin, index) => `<text x="${part.x + 6}" y="${part.y + 26 + index * 12}" font-size="8" fill="#334155">${xmlEscape(pin.label)}</text>`)
      .join("")}</g>`;
  }
  return `<g><rect x="${part.x - 8}" y="${part.y - 8}" width="48" height="24" rx="3" fill="#3d6b4f"/><text x="${part.x - 4}" y="${part.y + 6}" font-size="8" fill="#ecfdf5">${xmlEscape(part.name)}</text></g>`;
}

function pinLabels(part: PartDef, color: string): string {
  return part.pins
    .map((pin) => {
      const point = holePoint(pin.col, pin.row);
      return `<text x="${point.x + 3}" y="${point.y - 3}" font-size="6" fill="${color}">${xmlEscape(pin.label)}</text>`;
    })
    .join("");
}

function parsePartIds(fzXml: string): Array<{ moduleId: string; name: string; pins: string[] }> {
  const parts: Array<{ moduleId: string; name: string; pins: string[] }> = [];
  const blocks = fzXml.split("<instance ").slice(1);
  for (const block of blocks) {
    const moduleId = block.match(/moduleIdRef="([^"]+)"/)?.[1] ?? "";
    if (!moduleId.startsWith("DiyStudio")) continue;
    const name = block.match(/<title>([^<]*)<\/title>/)?.[1] ?? moduleId;
    const pins = [...block.matchAll(/connectorId="(connector\d+)"/g)].map((match) => match[1]);
    parts.push({ moduleId, name, pins: [...new Set(pins)] });
  }
  return parts;
}

function partFzp(part: { moduleId: string; name: string; pins: string[] }): string {
  const connectors = part.pins
    .map(
      (pin, index) => `    <connector id="${pin}" type="male" name="${pin}">
      <views>
        <breadboardView><p layer="breadboard" svgId="connector${index}pin"/></breadboardView>
        <schematicView><p layer="schematic" svgId="connector${index}pin"/></schematicView>
        <pcbView><p layer="copper0" svgId="connector${index}pin"/></pcbView>
      </views>
    </connector>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<module fritzingVersion="0.9.10" moduleId="${part.moduleId}">
  <version>1</version>
  <title>${xmlEscape(part.name)}</title>
  <views>
    <breadboardView><layers image="breadboard/${part.moduleId}.svg"/></breadboardView>
    <schematicView><layers image="schematic/${part.moduleId}.svg"/></schematicView>
    <pcbView><layers image="pcb/${part.moduleId}.svg"/></pcbView>
  </views>
  <connectors>
${connectors}
  </connectors>
</module>
`;
}

function partIconSvg(part: { moduleId: string; name: string; pins: string[] }): string {
  const height = 20 + part.pins.length * 10;
  const pins = part.pins
    .map((_pin, index) => `<circle id="connector${index}pin" cx="8" cy="${16 + index * 10}" r="3" fill="#c9b56a"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="${height}" viewBox="0 0 80 ${height}"><rect width="80" height="${height}" fill="#1f2937"/><text x="16" y="12" font-size="8" fill="#f8fafc">${xmlEscape(part.name)}</text>${pins}</svg>`;
}

function zipStore(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encode(file.name);
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length + file.data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(8, 0, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, file.data.length, true);
    localView.setUint32(22, file.data.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(file.data, 30 + name.length);
    locals.push(local);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, file.data.length, true);
    centralView.setUint32(24, file.data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, item) => sum + item.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let cursor = 0;
  for (const chunk of locals) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centrals) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  out.set(end, cursor);
  return out;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pinOwner(pin: string, helpers: HelperPart[]): string {
  if (pin.startsWith("esp32")) return "esp32";
  if (pin.startsWith("res")) return "resistor";
  if (pin.startsWith("led")) return "led";
  if (pin.startsWith("max")) return "max485";
  if (pin.startsWith("hvac")) return "hvac";
  if (pin.startsWith("rail")) return pin;
  return helpers.find((helper) => helper.pins.some((item) => item.id === pin))?.id ?? pin;
}

function helperNote(helper: HelperPart): string {
  if (helper.id === "cap-1000u" || helper.kind === "bulk-cap") return "1000 uF 16 V bulk cap";
  if (helper.id === "level-shifter" || helper.kind === "level-shifter") return "3.3 V / 5 V logic level shifter";
  if (helper.id === "cap-100n" || helper.kind === "decoupling") return "100 nF decoupling capacitor";
  if (helper.id === "term-120" || helper.kind === "termination") return "120 ohm RS-485 termination";
  return helper.name || helper.kind || "Helper part";
}

function moduleIdFor(id: string): string {
  return `DiyStudio${id.replace(/[^A-Za-z0-9]/g, "")}ModuleID`;
}

function defaultName(slot: string): string {
  return { esp32: "ESP32", max485: "MAX485", resistor: "220 Ω", led: "LED" }[slot] ?? slot;
}

function isAutoDirection(part?: BenchComponent): boolean {
  if (!part) return false;
  if (part.specs?.autoDirection) return true;
  return /auto[- ]?direction|hw-?519/i.test(`${part.name ?? ""} ${part.specs?.logicVoltage ?? ""}`);
}

function holeX(col: number): number {
  return BOARD_X + (col - 1) * PITCH;
}

function holePoint(col: number, row: string): { x: number; y: number } {
  return { x: holeX(col), y: BOARD_Y + (ROW_Y[row] ?? 80) };
}

function breadboardConnector(col: number, row: string): string {
  const map: Record<string, string> = { a: "A", b: "B", c: "C", d: "D", e: "E", f: "F", g: "G", h: "H", i: "I", j: "J", "top+": "W", "top-": "X", "bot-": "Y", "bot+": "Z" };
  return `pin${col}${map[row] ?? "A"}`;
}

function colFromX(x: number): number {
  return Math.min(COLS, Math.max(1, Math.round(x / 0.0254 + 32)));
}

function rowFromZ(z: number): string {
  const rows = Object.entries(ROW_Y);
  let best = "c";
  let dist = Number.POSITIVE_INFINITY;
  const worldRows: Record<string, number> = { a: -5.5, b: -4.5, c: -3.5, d: -2.5, e: -1.5, f: 1.5, g: 2.5, h: 3.5, i: 4.5, j: 5.5 };
  for (const [row, value] of Object.entries(worldRows)) {
    const next = Math.abs(z / 0.0254 - value);
    if (next < dist) {
      dist = next;
      best = row;
    }
  }
  void rows;
  return best;
}

function xmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
