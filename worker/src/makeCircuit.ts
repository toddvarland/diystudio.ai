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
  kind: "level-shifter" | "termination" | "decoupling";
  reason: string;
  pins: HelperPin[];
}

export interface Replacement {
  slot: BenchSlot;
  name: string;
  reason: string;
  specs: Record<string, string | number>;
}

export interface FixWire {
  from: string;
  to: string;
}

export interface FixPlan {
  summary: string;
  preservedSlots: BenchSlot[];
  addComponents: AddedComponent[];
  replaceComponents: Replacement[];
  wires: FixWire[];
  source: string;
  modelUsed: string;
}

export interface MakeCircuitRequest {
  projectGoal?: string;
  components?: Partial<Record<BenchSlot, BenchPartInput>>;
  layout?: Record<string, { x: number; z: number; rot: number }>;
  dualBoard?: boolean;
  wires?: FixWire[];
  placed?: string[];
  removed?: string[];
  acMarkedLive?: boolean;
  model?: string;
}

const SLOTS: BenchSlot[] = ["esp32", "max485", "resistor", "led"];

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

export function userReplacedSlots(components: MakeCircuitRequest["components"]): BenchSlot[] {
  return SLOTS.filter((slot) => Boolean(components?.[slot]?.userReplaced));
}

export function guardFixPlan(plan: FixPlan, components: MakeCircuitRequest["components"]): FixPlan {
  const locked = new Set(userReplacedSlots(components));
  return {
    ...plan,
    preservedSlots: [...locked],
    replaceComponents: (plan.replaceComponents ?? []).filter((item) => !locked.has(item.slot)),
    addComponents: plan.addComponents ?? [],
    wires: plan.wires ?? [],
  };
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

  const wires = workingWires(maxNeedsShift && !removed.has("max485") && !removed.has("esp32"), Boolean(input.acMarkedLive)).filter(
    (wire) => !wireTouchesRemoved(wire, removed),
  );
  const preserved = locked.length
    ? ` Kept ${locked.join(", ")} exactly as replaced.`
    : " No user-replaced parts were on the bench.";
  const shiftNote = maxNeedsShift
    ? " Both the controller and the RS-485 module stay as you chose them, so a 3.3 V to 5 V level shifter carries UART and direction."
    : replaceComponents.some((item) => item.slot === "max485")
      ? " The untouched MAX485 is swapped for a 3.3 V MAX3485 so RO cannot drive 5 V into the ESP32."
      : " The RS-485 module can share the controller logic level.";
  const liveNote = input.acMarkedLive
    ? " The indoor unit is marked live, so A/B stay off X/Y until that gate is cleared."
    : " A and B connect to the isolated XYE terminals.";

  return guardFixPlan(
    {
      summary: `This bench can run the LED loop and the RS-485 link.${shiftNote}${preserved}${liveNote} A 100 nF decoupling capacitor and a 120 Ω termination resistor are added beside the transceiver.`,
      preservedSlots: locked,
      addComponents,
      replaceComponents,
      wires,
      source: "Local Circuit Guide",
      modelUsed: "local",
    },
    components,
  );
}

function pinOwner(pin: string): string {
  if (pin.startsWith("esp32")) return "esp32";
  if (pin.startsWith("res")) return "resistor";
  if (pin.startsWith("led")) return "led";
  if (pin.startsWith("max")) return "max485";
  if (pin.startsWith("shift")) return "level-shifter";
  if (pin.startsWith("term")) return "term-120";
  if (pin.startsWith("cap")) return "cap-100n";
  return pin;
}

function wireTouchesRemoved(wire: FixWire, removed: Set<string>): boolean {
  return removed.has(pinOwner(wire.from)) || removed.has(pinOwner(wire.to));
}

function workingWires(shifted: boolean, acMarkedLive: boolean): FixWire[] {
  const wires: FixWire[] = [
    { from: "esp32.gpio2", to: "res.a" },
    { from: "res.b", to: "led.anode" },
    { from: "led.cathode", to: "esp32.gnd" },
    { from: "esp32.gnd", to: "max.gnd" },
    { from: "max.de", to: "max.re" },
    { from: "max.vcc", to: "cap.a" },
    { from: "max.gnd", to: "cap.b" },
    { from: "max.a", to: "term.a" },
    { from: "max.b", to: "term.b" },
  ];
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
      { from: "esp32.gpio4", to: "shift.lv3" },
      { from: "shift.hv3", to: "max.de" },
    );
  } else {
    wires.push(
      { from: "esp32.3v3", to: "max.vcc" },
      { from: "esp32.gpio16", to: "max.ro" },
      { from: "esp32.gpio17", to: "max.di" },
      { from: "esp32.gpio4", to: "max.de" },
    );
  }
  if (!acMarkedLive) {
    wires.push({ from: "max.a", to: "hvac.x" }, { from: "max.b", to: "hvac.y" });
  }
  return wires;
}

export async function makeCircuitWork(env: Env, body: MakeCircuitRequest): Promise<FixPlan> {
  const chosen = resolveModel(env, "makeCircuitWork", body.model);
  const local = localFixPlan(body);
  if (chosen.local) {
    return {
      ...local,
      modelUsed: "local",
      source: "Local Circuit Guide",
      summary: chosen.note ? `${local.summary} ${chosen.note}` : local.summary,
    };
  }
  try {
    const guided = chosen.provider === "anthropic" ? await anthropicFixPlan(env, body, local, chosen.model) : await openAiFixPlan(env, body, local, chosen.model);
    const helpers = guided.addComponents.filter((item) => item?.id && Array.isArray(item.pins) && item.pins.length > 0);
    const removed = new Set(body.removed ?? []);
    const keptHelpers = (helpers.length ? helpers : local.addComponents).filter((item) => !removed.has(item.id));
    return guardFixPlan(
      {
        ...guided,
        addComponents: keptHelpers,
        replaceComponents: guided.replaceComponents.filter((item) => !removed.has(item.slot)),
        wires: guided.wires.filter((wire) => !wireTouchesRemoved(wire, removed)),
        source: `${chosen.provider === "anthropic" ? "Anthropic AI Guide" : "OpenAI AI Guide"} · ${chosen.model}`,
        modelUsed: chosen.model,
      },
      body.components,
    );
  } catch (error) {
    const note = error instanceof Error ? error.message : "Anthropic request failed";
    return { ...local, summary: `${local.summary} ${note}` };
  }
}

async function anthropicFixPlan(env: Env, body: MakeCircuitRequest, local: FixPlan, model: string): Promise<FixPlan> {
  const endpoint = anthropicEndpoint(env);
  const response = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      system:
        "You are the DIY Studio AI Guide for a 3.3 V ESP32 RS-485 bench. Return only JSON with keys summary, preservedSlots, addComponents, replaceComponents, wires. Never replace, rename, or move a slot whose userReplaced flag is true. If both the controller and a 5 V transceiver were user-replaced, add a 3.3V/5V logic level shifter instead of changing either part. You may replace only unlocked slots. Wires must use existing pin ids or the pin ids of added helper components. Do not invent mains wiring.",
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            projectGoal: body.projectGoal ?? "ESPHome Midea XYE bench",
            components: body.components ?? {},
            layout: body.layout ?? {},
            dualBoard: Boolean(body.dualBoard),
            wires: body.wires ?? [],
            placed: body.placed ?? [],
            removed: body.removed ?? [],
            acMarkedLive: Boolean(body.acMarkedLive),
            localPlan: local,
          }),
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(anthropicErrorNote(response.status, await response.text()));
  const data = (await response.json()) as { content?: Array<{ type?: string; text?: string }> };
  const jsonText = extractJsonObject(anthropicText(data));
  const parsed = JSON.parse(jsonText || "{}") as Partial<FixPlan>;
  if (!parsed.summary || !Array.isArray(parsed.wires) || parsed.wires.length === 0) {
    throw new Error("Anthropic fix plan was incomplete");
  }
  return {
    summary: String(parsed.summary),
    preservedSlots: local.preservedSlots,
    addComponents: Array.isArray(parsed.addComponents) ? parsed.addComponents : local.addComponents,
    replaceComponents: Array.isArray(parsed.replaceComponents) ? parsed.replaceComponents : [],
    wires: parsed.wires,
    source: "Anthropic AI Guide",
    modelUsed: model,
  };
}

async function openAiFixPlan(env: Env, body: MakeCircuitRequest, local: FixPlan, model: string): Promise<FixPlan> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are the DIY Studio AI Guide for a 3.3 V ESP32 RS-485 bench. Return only JSON with keys summary, preservedSlots, addComponents, replaceComponents, wires. Never replace, rename, or move a slot whose userReplaced flag is true. If both the controller and a 5 V transceiver were user-replaced, add a 3.3V/5V logic level shifter instead of changing either part. You may replace only unlocked slots. Wires must use existing pin ids or the pin ids of added helper components. Do not invent mains wiring.",
        },
        {
          role: "user",
          content: JSON.stringify({
            projectGoal: body.projectGoal ?? "ESPHome Midea XYE bench",
            components: body.components ?? {},
            layout: body.layout ?? {},
            dualBoard: Boolean(body.dualBoard),
            wires: body.wires ?? [],
            placed: body.placed ?? [],
            acMarkedLive: Boolean(body.acMarkedLive),
            localPlan: local,
          }),
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as Partial<FixPlan>;
  if (!parsed.summary || !Array.isArray(parsed.wires) || parsed.wires.length === 0) {
    throw new Error("OpenAI fix plan was incomplete");
  }
  return {
    summary: String(parsed.summary),
    preservedSlots: local.preservedSlots,
    addComponents: Array.isArray(parsed.addComponents) ? parsed.addComponents : local.addComponents,
    replaceComponents: Array.isArray(parsed.replaceComponents) ? parsed.replaceComponents : [],
    wires: parsed.wires,
    source: "OpenAI AI Guide",
    modelUsed: model,
  };
}
