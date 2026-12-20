import { anthropicEndpoint, anthropicErrorNote, anthropicText, extractJsonObject, resolveModel } from "./models.ts";
import type { Env } from "./types";

export type BenchSlot = "esp32" | "max485" | "resistor" | "led";

export interface BenchPartInput {
  name?: string;
  userReplaced?: boolean;
  specs?: {
    logicVoltage?: string;
    resistanceOhms?: number;
    ledColor?: string;
    pinCount?: number;
    rowSpan?: number;
    autoDirection?: boolean;
  };
}

export interface HelperPin {
  id: string;
  label: string;
  col: number;
  row: string;
}

export interface AddedComponent {
  id: string;
  name: string;
  kind: string;
  reason: string;
  pins: HelperPin[];
}

export interface Replacement {
  slot: BenchSlot;
  name: string;
  reason: string;
  specs: Record<string, string | number | boolean>;
  appliesAutomatically?: boolean;
}

export interface OptionalSwap {
  slot: BenchSlot;
  name: string;
  reason: string;
  specs?: Record<string, string | number | boolean>;
}

export interface FixWire {
  from: string;
  to: string;
  note?: string;
}

export interface FixPlan {
  summary: string;
  designRationale: string[];
  safetyNotes: string[];
  preservedSlots: BenchSlot[];
  addComponents: AddedComponent[];
  replaceComponents: Replacement[];
  optionalSwaps: OptionalSwap[];
  wires: FixWire[];
  source: string;
  modelUsed: string;
}

export interface BenchPin {
  id: string;
  label: string;
  part: string;
}

export interface MakeCircuitRequest {
  projectGoal?: string;
  components?: Partial<Record<BenchSlot, BenchPartInput>>;
  layout?: Record<string, { x: number; z: number; rot: number }>;
  dualBoard?: boolean;
  wires?: FixWire[];
  placed?: string[];
  removed?: string[];
  helpers?: Array<{ id: string; name?: string; kind?: string; pins?: HelperPin[] }>;
  acMarkedLive?: boolean;
  model?: string;
}

const SLOTS: BenchSlot[] = ["esp32", "max485", "resistor", "led"];
const VALID_ROWS = new Set(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "top+", "top-", "bot-", "bot+"]);

const PIN_ALIASES: Record<string, string> = {
  "max.txd": "max.di",
  "max.rxd": "max.ro",
  "max.tx": "max.di",
  "max.rx": "max.ro",
  "max.a+": "max.a",
  "max.b-": "max.b",
  "hvac.gnd": "hvac.e",
  "hvac.earth": "hvac.e",
  "rail.+": "rail.pos",
  "rail.-": "rail.neg",
  "rail.plus": "rail.pos",
  "rail.minus": "rail.neg",
};

const CORE_PINS: Record<BenchSlot, BenchPin[]> = {
  esp32: [
    { id: "esp32.3v3", label: "3V3", part: "esp32" },
    { id: "esp32.gnd", label: "GND", part: "esp32" },
    { id: "esp32.vin", label: "VIN", part: "esp32" },
    { id: "esp32.gpio2", label: "GPIO2", part: "esp32" },
    { id: "esp32.gpio4", label: "GPIO4", part: "esp32" },
    { id: "esp32.gpio16", label: "GPIO16 RX", part: "esp32" },
    { id: "esp32.gpio17", label: "GPIO17 TX", part: "esp32" },
    { id: "esp32.gpio18", label: "GPIO18", part: "esp32" },
    { id: "esp32.gpio21", label: "GPIO21", part: "esp32" },
  ],
  resistor: [
    { id: "res.a", label: "R", part: "resistor" },
    { id: "res.b", label: "R", part: "resistor" },
  ],
  led: [
    { id: "led.anode", label: "A+", part: "led" },
    { id: "led.cathode", label: "K-", part: "led" },
  ],
  max485: [],
};

const ALWAYS_PINS: BenchPin[] = [
  { id: "hvac.x", label: "X", part: "hvac" },
  { id: "hvac.y", label: "Y", part: "hvac" },
  { id: "hvac.e", label: "E / GND", part: "hvac" },
  { id: "hvac.5v", label: "5V", part: "hvac" },
  { id: "rail.pos", label: "+ rail", part: "rail" },
  { id: "rail.neg", label: "- rail", part: "rail" },
];

const LEVEL_SHIFTER: AddedComponent = {
  id: "level-shifter",
  name: "3.3V/5V Logic Level Shifter",
  kind: "level-shifter",
  reason: "The controller is 3.3 V and the RS-485 module is a 5 V part. Both were chosen by the user, so a shifter carries TX, RX, and direction without changing either module.",
  pins: [
    { id: "shift.lv", label: "LV", col: 3, row: "d" },
    { id: "shift.gnd", label: "GND", col: 4, row: "d" },
    { id: "shift.lv1", label: "LV1", col: 5, row: "d" },
    { id: "shift.lv2", label: "LV2", col: 6, row: "d" },
    { id: "shift.lv3", label: "LV3", col: 7, row: "d" },
    { id: "shift.hv", label: "HV", col: 3, row: "e" },
    { id: "shift.gndhv", label: "GND", col: 4, row: "e" },
    { id: "shift.hv1", label: "HV1", col: 5, row: "e" },
    { id: "shift.hv2", label: "HV2", col: 6, row: "e" },
    { id: "shift.hv3", label: "HV3", col: 7, row: "e" },
  ],
};

const TERMINATION: AddedComponent = {
  id: "term-120",
  name: "120 Ω RS-485 Termination",
  kind: "termination",
  reason: "A 120 Ω resistor across A and B terminates the RS-485 pair so the XYE bus does not reflect.",
  pins: [
    { id: "term.a", label: "A", col: 47, row: "j" },
    { id: "term.b", label: "B", col: 49, row: "j" },
  ],
};

const DECOUPLING: AddedComponent = {
  id: "cap-100n",
  name: "100 nF Decoupling Cap",
  kind: "decoupling",
  reason: "A 100 nF capacitor across the transceiver supply keeps VCC quiet when the driver switches.",
  pins: [
    { id: "cap.a", label: "VCC", col: 34, row: "a" },
    { id: "cap.b", label: "GND", col: 35, row: "a" },
  ],
};

export const BULK_CAP: AddedComponent = {
  id: "cap-1000u",
  name: "1000 µF 16 V Bulk Capacitor",
  kind: "bulk-cap",
  reason: "A 1000 µF 16 V electrolytic across the + and − rails holds the ESP32 up through Wi-Fi current spikes.",
  pins: [
    { id: "cap1000.pos", label: "+", col: 36, row: "c" },
    { id: "cap1000.neg", label: "−", col: 37, row: "c" },
  ],
};

const KNOWN_HELPERS: Record<string, AddedComponent> = {
  "level-shifter": LEVEL_SHIFTER,
  "term-120": TERMINATION,
  termination: TERMINATION,
  "cap-100n": DECOUPLING,
  decoupling: DECOUPLING,
  "cap-1000u": BULK_CAP,
  "bulk-cap": BULK_CAP,
};

export const FIRST_PRINCIPLES_PROMPT = `You are the DIY Studio AI Guide designing a dry-run electronics bench from first principles.

Design the simplest, cleanest, electrically sound circuit for the project goal. Start strictly from the components currently placed on the bench. Respect removed parts. Do not wire or add starter LED or resistor clutter if those parts are removed or unnecessary for the project goal.

Never replace, rename, or move a slot whose userReplaced flag is true. If a locked part makes the circuit more complicated than necessary, explain an optional swap in optionalSwaps and leave the locked part unchanged. You may suggest replaceComponents only for unlocked slots, and only when a swap makes the circuit dramatically simpler or safer. Example: swapping an unlocked 5 V MAX485 for a 3.3 V auto-direction HW-519 can remove a level shifter and a direction wire.

Add helper components only when they are genuinely needed. Every added component must include a clear reason. A 1000 µF 16 V bulk capacitor (kind bulk-cap, id cap-1000u) across the + and − rails is appropriate for brownout protection when the controller is powered from CN403 5 V. Add a 3.3 V/5 V level shifter only when a 5 V transceiver is locked against a 3.3 V controller. A 3.3 V auto-direction module such as HW-519 or MAX3485 auto-direction uses VCC, GND, TXD, RXD, A+, and B−. Those map to pin ids max.vcc, max.gnd, max.di (TXD), max.ro (RXD), max.a (A+), and max.b (B−). Do not invent DE or RE wires for an auto-direction module.

Use breadboard rails and the full CN403 connector when they make a clean power path: CN403 5V (hvac.5v) to + rail (rail.pos) to ESP32 VIN or USB, and CN403 E/GND (hvac.e) to − rail (rail.neg) to GND. XYE data stays on hvac.x and hvac.y.

Return only JSON with keys:
- summary: concise overview of the design strategy
- designRationale: array of short bullet explanations of why this topology works, including power budget, logic voltage compatibility, signal routing, and what was deliberately left out
- safetyNotes: array of critical electrical warnings, such as never plugging USB into the HVAC head while powered from CN403 5 V because it back-feeds 5 V into CN403, observing electrolytic capacitor polarity, and leaving the earth hole unconnected if it is floating
- preservedSlots: array of locked slot ids
- replaceComponents: array of { slot, name, reason, specs, appliesAutomatically }
- optionalSwaps: array of { slot, name, reason, specs } for locked parts, suggestions only
- addComponents: array of { id, name, kind, reason, pins } where pins are { id, label, col, row } on the 0.1 inch breadboard
- wires: array of { from, to, note } using only valid pin ids from currently placed parts, breadboard rails, CN403, or addComponents

Do not invent mains wiring. Do not use pin ids that are not in availablePins or on a part you add.`;

export function isAutoDirectionRs485(part: BenchPartInput | undefined): boolean {
  if (!part) return false;
  if (part.specs?.autoDirection) return true;
  const text = `${part.name ?? ""} ${part.specs?.logicVoltage ?? ""}`.toLowerCase();
  return /auto[- ]?direction|hw-?519/.test(text);
}

export function userReplacedSlots(components: MakeCircuitRequest["components"]): BenchSlot[] {
  return SLOTS.filter((slot) => Boolean(components?.[slot]?.userReplaced));
}

export function availableBenchPins(body: MakeCircuitRequest): BenchPin[] {
  const removed = new Set(body.removed ?? []);
  const placed = body.placed ?? [];
  const usePlaced = placed.length > 0;
  const pins: BenchPin[] = [...ALWAYS_PINS];
  for (const slot of SLOTS) {
    if (removed.has(slot)) continue;
    if (usePlaced && !placed.includes(slot)) continue;
    if (slot === "max485") {
      pins.push(...max485Pins(body.components?.max485));
      continue;
    }
    pins.push(...CORE_PINS[slot]);
  }
  for (const helper of body.helpers ?? []) {
    if (!helper?.id || removed.has(helper.id)) continue;
    if (usePlaced && !placed.includes(helper.id)) continue;
    for (const pin of helper.pins ?? []) {
      if (pin?.id) pins.push({ id: pin.id, label: pin.label || pin.id, part: helper.id });
    }
  }
  return pins;
}

export function benchDesignPayload(body: MakeCircuitRequest) {
  const removed = new Set(body.removed ?? []);
  const components: Partial<Record<BenchSlot, BenchPartInput>> = {};
  for (const slot of SLOTS) {
    if (removed.has(slot)) continue;
    const part = body.components?.[slot];
    if (part) components[slot] = part;
  }
  return {
    projectGoal: body.projectGoal ?? "ESPHome Midea XYE bench",
    components,
    placed: body.placed ?? [],
    removed: body.removed ?? [],
    wires: body.wires ?? [],
    layout: body.layout ?? {},
    dualBoard: Boolean(body.dualBoard),
    helpers: (body.helpers ?? []).filter((helper) => helper?.id && !removed.has(helper.id)),
    acMarkedLive: Boolean(body.acMarkedLive),
    availablePins: availableBenchPins(body),
  };
}

export function guardFixPlan(plan: FixPlan, components: MakeCircuitRequest["components"]): FixPlan {
  const locked = new Set(userReplacedSlots(components));
  const blocked = (plan.replaceComponents ?? []).filter((item) => locked.has(item.slot));
  const optional = [...(plan.optionalSwaps ?? [])];
  for (const item of blocked) {
    if (!optional.some((swap) => swap.slot === item.slot && swap.name === item.name)) {
      optional.push({ slot: item.slot, name: item.name, reason: item.reason, specs: item.specs });
    }
  }
  return {
    ...plan,
    designRationale: plan.designRationale ?? [],
    safetyNotes: plan.safetyNotes ?? [],
    preservedSlots: [...locked],
    replaceComponents: (plan.replaceComponents ?? []).filter((item) => !locked.has(item.slot)),
    optionalSwaps: optional,
    addComponents: plan.addComponents ?? [],
    wires: plan.wires ?? [],
  };
}

export function acceptGuidedPlan(parsed: Partial<FixPlan>, body: MakeCircuitRequest, model: string, source: string): FixPlan {
  if (!parsed.summary || !Array.isArray(parsed.wires)) {
    throw new Error("AI fix plan was incomplete");
  }
  const addComponents = sanitizeHelpers(Array.isArray(parsed.addComponents) ? parsed.addComponents : []);
  const allowed = new Set([
    ...availableBenchPins(body).map((pin) => pin.id),
    ...addComponents.flatMap((item) => item.pins.map((pin) => pin.id)),
  ]);
  const removed = new Set(body.removed ?? []);
  const wires = parsed.wires
    .map((wire) => normalizeWire(wire))
    .filter((wire): wire is FixWire => Boolean(wire && allowed.has(wire.from) && allowed.has(wire.to)))
    .filter((wire) => !wireTouchesRemoved(wire, removed, addComponents));
  if (wires.length === 0) throw new Error("AI fix plan was incomplete");
  return guardFixPlan(
    {
      summary: String(parsed.summary),
      designRationale: stringList(parsed.designRationale),
      safetyNotes: stringList(parsed.safetyNotes),
      preservedSlots: userReplacedSlots(body.components),
      addComponents: addComponents.filter((item) => !removed.has(item.id)),
      replaceComponents: sanitizeReplacements(parsed.replaceComponents).filter((item) => !removed.has(item.slot)),
      optionalSwaps: sanitizeOptionalSwaps(parsed.optionalSwaps),
      wires,
      source,
      modelUsed: model,
    },
    body.components,
  );
}

function voltageOf(slot: BenchSlot, part: BenchPartInput | undefined): string {
  const raw = (part?.specs?.logicVoltage || "").toLowerCase();
  if (raw) return raw;
  if (slot === "max485") return "5v";
  if (slot === "esp32") return "3.3v";
  return "";
}

function needsFiveVolt(voltage: string): boolean {
  return voltage.includes("5") && !/^3\.3\s*v$/.test(voltage.trim());
}

function isThreeVoltOnly(voltage: string): boolean {
  return voltage.includes("3.3") && !voltage.includes("5");
}

function max485Pins(part: BenchPartInput | undefined): BenchPin[] {
  if (isAutoDirectionRs485(part)) {
    return [
      { id: "max.vcc", label: "VCC", part: "max485" },
      { id: "max.gnd", label: "GND", part: "max485" },
      { id: "max.di", label: "TXD", part: "max485" },
      { id: "max.ro", label: "RXD", part: "max485" },
      { id: "max.a", label: "A+", part: "max485" },
      { id: "max.b", label: "B-", part: "max485" },
    ];
  }
  return [
    { id: "max.vcc", label: "VCC", part: "max485" },
    { id: "max.gnd", label: "GND", part: "max485" },
    { id: "max.ro", label: "RO", part: "max485" },
    { id: "max.di", label: "DI", part: "max485" },
    { id: "max.de", label: "DE", part: "max485" },
    { id: "max.re", label: "RE", part: "max485" },
    { id: "max.a", label: "A", part: "max485" },
    { id: "max.b", label: "B", part: "max485" },
  ];
}

export function localFixPlan(input: MakeCircuitRequest): FixPlan {
  const components = input.components ?? {};
  const locked = userReplacedSlots(components);
  const esp = components.esp32;
  const max = components.max485;
  const resistor = components.resistor;
  const espVoltage = voltageOf("esp32", esp);
  const maxVoltage = voltageOf("max485", max);
  const maxLocked = locked.includes("max485");
  const espIs33 = !needsFiveVolt(espVoltage) || isThreeVoltOnly(espVoltage);
  const autoDirection = isAutoDirectionRs485(max);
  const maxNeedsShift = espIs33 && needsFiveVolt(maxVoltage) && maxLocked;
  const replaceComponents: Replacement[] = [];
  const removed = new Set(input.removed ?? []);

  if (!removed.has("max485") && !maxLocked && espIs33 && needsFiveVolt(maxVoltage)) {
    replaceComponents.push({
      slot: "max485",
      name: "MAX3485 3.3V",
      reason: "The default MAX485 is a 5 V transceiver, and this slot was not replaced by the user. A 3.3 V MAX3485 can talk to the ESP32 directly.",
      specs: { logicVoltage: "3.3V", pinCount: 8, rowSpan: 3, pcbColor: "#245c8a" },
    });
  }

  const ohms = resistor?.specs?.resistanceOhms;
  if (!removed.has("resistor") && !locked.includes("resistor") && typeof ohms === "number" && ohms !== 220) {
    replaceComponents.push({
      slot: "resistor",
      name: "220 Ω resistor",
      reason: "The LED loop on this bench uses 220 Ω. The resistor slot was not replaced by the user, so the guide can restore that value.",
      specs: { resistanceOhms: 220 },
    });
  }

  const addComponents: AddedComponent[] = [];
  if (!removed.has("max485") && !removed.has("esp32")) {
    if (maxNeedsShift) addComponents.push(LEVEL_SHIFTER);
    addComponents.push(DECOUPLING, TERMINATION);
  }

  const wires = workingWires(maxNeedsShift && !removed.has("max485") && !removed.has("esp32"), Boolean(input.acMarkedLive), autoDirection).filter(
    (wire) => !wireTouchesRemoved(wire, removed, addComponents),
  );
  const preserved = locked.length
    ? ` Kept ${locked.join(", ")} exactly as replaced.`
    : " No user-replaced parts were on the bench.";
  const shiftNote = maxNeedsShift
    ? " Both the controller and the RS-485 module stay as you chose them, so a 3.3 V to 5 V level shifter carries UART and direction."
    : replaceComponents.some((item) => item.slot === "max485")
      ? " The untouched MAX485 is swapped for a 3.3 V MAX3485 so RO cannot drive 5 V into the ESP32."
      : autoDirection
        ? " The RS-485 module is auto-direction, so TXD and RXD connect without a DE/RE wire."
        : " The RS-485 module can share the controller logic level.";
  const liveNote = input.acMarkedLive
    ? " The indoor unit is marked live, so A/B stay off X/Y until that gate is cleared."
    : " A and B connect to the isolated XYE terminals.";

  return guardFixPlan(
    {
      summary: `This bench can run the LED loop and the RS-485 link.${shiftNote}${preserved}${liveNote} A 100 nF decoupling capacitor and a 120 Ω termination resistor are added beside the transceiver.`,
      designRationale: [
        "The local guide keeps the starter LED loop and the RS-485 UART map used by this dry-run.",
        maxNeedsShift
          ? "Locked 3.3 V and 5 V parts stay in place, so a level shifter carries the UART and direction signals."
          : "UART uses GPIO16 for receive and GPIO17 for transmit.",
        "A 100 nF decoupling capacitor and a 120 Ω termination resistor sit beside the transceiver.",
      ],
      safetyNotes: [
        "Power the RS-485 module from 3.3 V unless a level shifter is in place.",
        "Keep XYE wiring off while the indoor unit is marked live.",
      ],
      preservedSlots: locked,
      addComponents,
      replaceComponents,
      optionalSwaps: [],
      wires,
      source: "Local Circuit Guide",
      modelUsed: "local",
    },
    components,
  );
}

function pinOwner(pin: string, helpers: AddedComponent[] = []): string {
  const id = PIN_ALIASES[pin] ?? pin;
  if (id.startsWith("esp32")) return "esp32";
  if (id.startsWith("res")) return "resistor";
  if (id.startsWith("led")) return "led";
  if (id.startsWith("max")) return "max485";
  if (id.startsWith("hvac")) return "hvac";
  if (id.startsWith("rail")) return "rail";
  if (id.startsWith("shift")) return "level-shifter";
  if (id.startsWith("term")) return "term-120";
  if (id.startsWith("cap1000")) return "cap-1000u";
  if (id.startsWith("cap.")) return "cap-100n";
  return helpers.find((helper) => helper.pins.some((item) => item.id === id))?.id ?? id;
}

function wireTouchesRemoved(wire: FixWire, removed: Set<string>, helpers: AddedComponent[] = []): boolean {
  return removed.has(pinOwner(wire.from, helpers)) || removed.has(pinOwner(wire.to, helpers));
}

function workingWires(shifted: boolean, acMarkedLive: boolean, autoDirection: boolean): FixWire[] {
  const wires: FixWire[] = [
    { from: "esp32.gpio2", to: "res.a" },
    { from: "res.b", to: "led.anode" },
    { from: "led.cathode", to: "esp32.gnd" },
    { from: "esp32.gnd", to: "max.gnd" },
    { from: "max.vcc", to: "cap.a" },
    { from: "max.gnd", to: "cap.b" },
    { from: "max.a", to: "term.a" },
    { from: "max.b", to: "term.b" },
  ];
  if (!autoDirection) wires.push({ from: "max.de", to: "max.re" });
  if (shifted) {
    wires.push(
      { from: "esp32.3v3", to: "shift.lv" },
      { from: "esp32.vin", to: "shift.hv" },
      { from: "esp32.vin", to: "max.vcc" },
      { from: "esp32.gnd", to: "shift.gnd" },
      { from: "shift.gnd", to: "shift.gndhv" },
      { from: "esp32.gpio17", to: "shift.lv1" },
      { from: "shift.hv1", to: "max.di" },
      { from: "max.ro", to: "shift.hv2" },
      { from: "shift.lv2", to: "esp32.gpio16" },
    );
    if (!autoDirection) {
      wires.push({ from: "esp32.gpio4", to: "shift.lv3" }, { from: "shift.hv3", to: "max.de" });
    }
  } else {
    wires.push(
      { from: "esp32.3v3", to: "max.vcc" },
      { from: "esp32.gpio16", to: "max.ro" },
      { from: "esp32.gpio17", to: "max.di" },
    );
    if (!autoDirection) wires.push({ from: "esp32.gpio4", to: "max.de" });
  }
  if (!acMarkedLive) {
    wires.push({ from: "max.a", to: "hvac.x" }, { from: "max.b", to: "hvac.y" });
  }
  return wires;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function normalizePin(pin: string): string {
  return PIN_ALIASES[pin] ?? pin;
}

function normalizeWire(wire: FixWire | undefined): FixWire | null {
  if (!wire?.from || !wire?.to) return null;
  return { from: normalizePin(String(wire.from)), to: normalizePin(String(wire.to)), note: wire.note ? String(wire.note) : undefined };
}

function sanitizeHelpers(items: AddedComponent[]): AddedComponent[] {
  const helpers: AddedComponent[] = [];
  for (const item of items) {
    if (!item?.id || !item?.name) continue;
    const known = KNOWN_HELPERS[item.id] ?? KNOWN_HELPERS[item.kind];
    const pins = sanitizePins(item.pins).length ? sanitizePins(item.pins) : known?.pins ?? [];
    if (!pins.length) continue;
    helpers.push({
      id: String(item.id),
      name: String(item.name),
      kind: String(item.kind || known?.kind || "custom"),
      reason: String(item.reason || known?.reason || `${item.name} is required for this circuit.`),
      pins,
    });
  }
  return helpers;
}

function sanitizePins(pins: HelperPin[] | undefined): HelperPin[] {
  if (!Array.isArray(pins)) return [];
  return pins
    .filter((pin) => pin?.id && Number.isFinite(Number(pin.col)) && VALID_ROWS.has(String(pin.row)))
    .map((pin) => ({
      id: String(pin.id),
      label: String(pin.label || pin.id),
      col: Math.min(63, Math.max(1, Math.round(Number(pin.col)))),
      row: String(pin.row),
    }));
}

function sanitizeReplacements(items: Replacement[] | undefined): Replacement[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && SLOTS.includes(item.slot) && item.name)
    .map((item) => ({
      slot: item.slot,
      name: String(item.name),
      reason: String(item.reason || `${item.name} is suggested for ${item.slot}.`),
      specs: item.specs && typeof item.specs === "object" ? item.specs : {},
      appliesAutomatically: item.appliesAutomatically !== false,
    }));
}

function sanitizeOptionalSwaps(items: OptionalSwap[] | undefined): OptionalSwap[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && SLOTS.includes(item.slot) && item.name)
    .map((item) => ({
      slot: item.slot,
      name: String(item.name),
      reason: String(item.reason || `${item.name} is an optional suggestion for ${item.slot}.`),
      specs: item.specs && typeof item.specs === "object" ? item.specs : {},
    }));
}

export async function makeCircuitWork(env: Env, body: MakeCircuitRequest): Promise<FixPlan> {
  const chosen = resolveModel(env, "makeCircuitWork", body.model);
  if (chosen.local) {
    const local = localFixPlan(body);
    return {
      ...local,
      modelUsed: "local",
      source: "Local Circuit Guide",
      summary: chosen.note ? `${local.summary} ${chosen.note}` : local.summary,
    };
  }
  try {
    const guided = chosen.provider === "anthropic" ? await anthropicFixPlan(env, body, chosen.model) : await openAiFixPlan(env, body, chosen.model);
    return {
      ...guided,
      source: `${chosen.provider === "anthropic" ? "Anthropic AI Guide" : "OpenAI AI Guide"} · ${chosen.model}`,
      modelUsed: chosen.model,
    };
  } catch (error) {
    const local = localFixPlan(body);
    const note = error instanceof Error ? error.message : "AI request failed";
    return { ...local, summary: `${local.summary} ${note}` };
  }
}

async function anthropicFixPlan(env: Env, body: MakeCircuitRequest, model: string): Promise<FixPlan> {
  const endpoint = anthropicEndpoint(env);
  const response = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      system: FIRST_PRINCIPLES_PROMPT,
      messages: [{ role: "user", content: JSON.stringify(benchDesignPayload(body)) }],
    }),
  });
  if (!response.ok) throw new Error(anthropicErrorNote(response.status, await response.text()));
  const data = (await response.json()) as { content?: Array<{ type?: string; text?: string }> };
  const jsonText = extractJsonObject(anthropicText(data));
  const parsed = JSON.parse(jsonText || "{}") as Partial<FixPlan>;
  return acceptGuidedPlan(parsed, body, model, "Anthropic AI Guide");
}

async function openAiFixPlan(env: Env, body: MakeCircuitRequest, model: string): Promise<FixPlan> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: FIRST_PRINCIPLES_PROMPT },
        { role: "user", content: JSON.stringify(benchDesignPayload(body)) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as Partial<FixPlan>;
  return acceptGuidedPlan(parsed, body, model, "OpenAI AI Guide");
}
