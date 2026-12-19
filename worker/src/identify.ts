import { coachMode } from "./coach";
import type { Env } from "./types";

export type BenchSlot = "esp32" | "max485" | "resistor" | "led";
export type IdentifySource = "OpenAI Vision" | "Anthropic Vision" | "Ollama" | "URL Metadata" | "Local Heuristics";

export interface ComponentSpecs {
  logicVoltage?: string;
  pinCount?: number;
  rowSpan?: number;
  resistanceOhms?: number;
  ledColor?: string;
  pcbColor?: string;
}

export interface IdentifyResult {
  slot: BenchSlot;
  name: string;
  category: string;
  confidence: "high" | "medium" | "low";
  source: IdentifySource;
  specs: ComponentSpecs;
  warnings: string[];
  message: string;
  presets: Array<{ name: string; specs: ComponentSpecs }>;
  visionAvailable: boolean;
}

const SLOTS: BenchSlot[] = ["esp32", "max485", "resistor", "led"];

const SLOT_LABEL: Record<BenchSlot, string> = {
  esp32: "ESP32",
  max485: "MAX485",
  resistor: "220 Ω Resistor",
  led: "LED",
};

export function isBenchSlot(value: unknown): value is BenchSlot {
  return typeof value === "string" && SLOTS.includes(value as BenchSlot);
}

export function compatibilityWarnings(slot: BenchSlot, specs: ComponentSpecs): string[] {
  const warnings: string[] = [];
  const voltage = (specs.logicVoltage ?? "").toLowerCase();
  if ((slot === "esp32" || slot === "max485") && (voltage.includes("5") && !voltage.includes("3.3"))) {
    warnings.push("This part looks like a 5 V board or transceiver. The Midea bench ESP32 GPIO is 3.3 V, and 5 V on those pins can damage the controller.");
  }
  if (slot === "max485" && /max485|5\s*v/.test(`${specs.logicVoltage ?? ""}`.toLowerCase()) && !voltage.includes("3.3")) {
    warnings.push("A classic MAX485 is a 5 V transceiver. Prefer a 3.3 V part such as MAX3485 on this bench.");
  }
  if (slot === "esp32" && (specs.pinCount ?? 15) > 45) {
    warnings.push("This ESP32 is longer than a 63-column breadboard can seat with room at both ends.");
  }
  if (slot === "esp32" && (specs.rowSpan ?? 9) >= 10) {
    warnings.push(
      `This ESP32 is wide (${specs.rowSpan} pitches across). Applying it will automatically clip a second breadboard alongside the first (dual-breadboard bridge) so every pin keeps open tie points on both sides.`,
    );
  }
  if (slot === "resistor" && specs.resistanceOhms && specs.resistanceOhms !== 220) {
    const current = ((3.3 - 2) / specs.resistanceOhms) * 1000;
    warnings.push(
      `A ${specs.resistanceOhms} Ω resistor changes LED current to about ${current.toFixed(1)} mA from 3.3 V. The bench lesson uses 220 Ω, about 5.9 mA.`,
    );
  }
  if (slot === "led" && specs.ledColor && specs.ledColor !== "red") {
    warnings.push(`The LED color is ${specs.ledColor}. Forward voltage changes a little by color, so recheck brightness with the series resistor.`);
  }
  return warnings;
}

export async function identifyComponent(env: Env, body: Record<string, unknown>): Promise<IdentifyResult> {
  if (!isBenchSlot(body.slot)) throw new Error("slot must be esp32, max485, resistor, or led");
  const slot = body.slot;
  const mode = body.mode === "photo" ? "photo" : body.mode === "url" ? "url" : null;
  if (!mode) throw new Error("mode must be url or photo");
  const note = typeof body.note === "string" ? body.note.slice(0, 400) : "";
  const visionAvailable = coachMode(env) !== "mock";

  if (mode === "url") {
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const page = await readProductPage(rawUrl);
    const text = [rawUrl, page.title, page.description, page.text, note].filter(Boolean).join("\n");
    if (visionAvailable) {
      const modeled = await askModel(env, slot, text, null);
      if (modeled) return finish(slot, modeled, sourceFor(env, false), visionAvailable, page.note);
    }
    const parsed = parseElectronics(slot, text);
    return finish(
      slot,
      parsed,
      page.fetched ? "URL Metadata" : "Local Heuristics",
      visionAvailable,
      page.note || (page.fetched ? "Identified from the product URL and page metadata." : "The product page could not be fetched, so this guess uses the URL and your note."),
    );
  }

  const filename = typeof body.filename === "string" ? body.filename.slice(0, 180) : "";
  const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
  if (!imageDataUrl.startsWith("data:image/")) throw new Error("photo mode needs an image data URL");
  if (imageDataUrl.length > 1_800_000) throw new Error("photo is too large; compress it and try again");
  const hints = body.imageHints && typeof body.imageHints === "object" ? (body.imageHints as Record<string, unknown>) : {};

  if (visionAvailable) {
    const modeled = await askModel(env, slot, `${filename}\n${note}`, imageDataUrl);
    if (modeled) return finish(slot, modeled, sourceFor(env, true), true, "Identified from the attached photo.");
  }

  const parsed = parseElectronics(slot, `${filename} ${note} ${hintText(hints)}`);
  const result = finish(
    slot,
    parsed,
    "Local Heuristics",
    false,
    "No vision API key is set in worker/.dev.vars, so this is a local best guess from the filename, photo color, aspect, and your note. It is not a vision-model identification.",
  );
  result.presets = presetsFor(slot);
  if (result.confidence === "high") result.confidence = "medium";
  return result;
}

function finish(
  slot: BenchSlot,
  parsed: { name: string; confidence: "high" | "medium" | "low"; specs: ComponentSpecs },
  source: IdentifySource,
  visionAvailable: boolean,
  message: string,
): IdentifyResult {
  const specs = normalizeSpecs(slot, parsed.specs);
  return {
    slot,
    name: parsed.name,
    category: SLOT_LABEL[slot],
    confidence: parsed.confidence,
    source,
    specs,
    warnings: compatibilityWarnings(slot, specs),
    message,
    presets: [],
    visionAvailable,
  };
}

function sourceFor(env: Env, photo: boolean): IdentifySource {
  const mode = coachMode(env);
  if (mode === "openai") return photo ? "OpenAI Vision" : "OpenAI Vision";
  if (mode === "anthropic") return photo ? "Anthropic Vision" : "Anthropic Vision";
  return "Ollama";
}

function normalizeSpecs(slot: BenchSlot, specs: ComponentSpecs): ComponentSpecs {
  if (slot === "esp32") {
    const rawPins = specs.pinCount || 15;
    return {
      logicVoltage: specs.logicVoltage || "3.3V",
      pinCount: rawPins >= 24 ? Math.round(rawPins / 2) : rawPins,
      rowSpan: specs.rowSpan || 9,
      pcbColor: specs.pcbColor || "#121820",
    };
  }
  if (slot === "max485") {
    return {
      logicVoltage: specs.logicVoltage || "5V",
      pinCount: specs.pinCount || 8,
      rowSpan: specs.rowSpan || 3,
      pcbColor: specs.pcbColor || "#1f6b4a",
    };
  }
  if (slot === "resistor") return { resistanceOhms: specs.resistanceOhms || 220 };
  return { ledColor: specs.ledColor || "red" };
}

function parseElectronics(slot: BenchSlot, text: string): { name: string; confidence: "high" | "medium" | "low"; specs: ComponentSpecs } {
  const lower = text.toLowerCase();
  if (slot === "esp32") {
    const family = lower.includes("esp32-s3") || lower.includes("esp32s3")
      ? "ESP32-S3"
      : lower.includes("esp32-c3") || lower.includes("esp32c3")
        ? "ESP32-C3"
        : lower.includes("nodemcu")
          ? "NodeMCU"
          : lower.includes("wemos") || lower.includes("d1 mini")
            ? "Wemos D1"
            : lower.includes("esp32")
              ? "ESP32"
              : "ESP32 DevKit";
    const wide = family === "ESP32-S3" || lower.includes("38 pin") || lower.includes("38pin");
    const voltage = /\b5\s*v\b/.test(lower) && !lower.includes("3.3") ? "5V" : "3.3V";
    return {
      name: family,
      confidence: family === "ESP32 DevKit" ? "low" : "high",
      specs: { logicVoltage: voltage, pinCount: wide ? 19 : 15, rowSpan: wide ? 11 : 9, pcbColor: family === "ESP32-S3" ? "#1b3a4b" : "#121820" },
    };
  }
  if (slot === "max485") {
    const three = lower.includes("max3485") || lower.includes("3.3");
    const xy = lower.includes("xy-017") || lower.includes("xy017");
    return {
      name: three ? "MAX3485 3.3V" : xy ? "XY-017 MAX485" : "MAX485",
      confidence: three || xy || lower.includes("max485") ? "high" : "low",
      specs: { logicVoltage: three ? "3.3V" : "5V", pinCount: 8, rowSpan: 3, pcbColor: three ? "#245c8a" : "#1f6b4a" },
    };
  }
  if (slot === "resistor") {
    const ohms = readOhms(lower) ?? 220;
    return { name: `${formatOhms(ohms)} resistor`, confidence: readOhms(lower) ? "high" : "low", specs: { resistanceOhms: ohms } };
  }
  const color = ["green", "blue", "yellow", "white", "red"].find((item) => lower.includes(item)) ?? "red";
  return { name: `${color} LED`, confidence: color === "red" && !lower.includes("red") ? "low" : "high", specs: { ledColor: color } };
}

function readOhms(text: string): number | null {
  const kilo = text.match(/(\d+(?:\.\d+)?)\s*k(?:ω|ohm)?/);
  if (kilo) return Math.round(Number(kilo[1]) * 1000);
  const plain = text.match(/(\d+(?:\.\d+)?)\s*(?:ω|ohm|ohms|r\b)/);
  if (plain) return Math.round(Number(plain[1]));
  if (text.includes("330")) return 330;
  if (text.includes("220")) return 220;
  if (text.includes("1k") || text.includes("1000")) return 1000;
  return null;
}

function formatOhms(ohms: number): string {
  return ohms >= 1000 ? `${ohms / 1000}kΩ` : `${ohms}Ω`;
}

function hintText(hints: Record<string, unknown>): string {
  const r = Number(hints.avgR ?? 0);
  const g = Number(hints.avgG ?? 0);
  const b = Number(hints.avgB ?? 0);
  const aspect = Number(hints.aspect ?? 1);
  const bits = [`aspect ${aspect.toFixed(2)}`];
  if (g > r + 25 && g > b + 15) bits.push("green");
  else if (b > r + 25 && b > g + 10) bits.push("blue");
  else if (r > 140 && g > 120 && b < 90) bits.push("yellow");
  else if (r > 150 && g > 150 && b > 150) bits.push("white");
  else if (r > g + 30 && r > b + 30) bits.push("red");
  return bits.join(" ");
}

function presetsFor(slot: BenchSlot): Array<{ name: string; specs: ComponentSpecs }> {
  if (slot === "esp32") {
    return [
      { name: "ESP32-S3", specs: { logicVoltage: "3.3V", pinCount: 19, rowSpan: 11, pcbColor: "#1b3a4b" } },
      { name: "ESP32-C3", specs: { logicVoltage: "3.3V", pinCount: 15, rowSpan: 9, pcbColor: "#243044" } },
      { name: "NodeMCU", specs: { logicVoltage: "3.3V", pinCount: 15, rowSpan: 9, pcbColor: "#1a1a1a" } },
    ];
  }
  if (slot === "max485") {
    return [
      { name: "MAX3485 3.3V", specs: { logicVoltage: "3.3V", pinCount: 8, rowSpan: 3, pcbColor: "#245c8a" } },
      { name: "MAX485 5V", specs: { logicVoltage: "5V", pinCount: 8, rowSpan: 3, pcbColor: "#1f6b4a" } },
    ];
  }
  if (slot === "resistor") {
    return [
      { name: "330Ω resistor", specs: { resistanceOhms: 330 } },
      { name: "1kΩ resistor", specs: { resistanceOhms: 1000 } },
    ];
  }
  return [
    { name: "green LED", specs: { ledColor: "green" } },
    { name: "blue LED", specs: { ledColor: "blue" } },
    { name: "yellow LED", specs: { ledColor: "yellow" } },
  ];
}

async function readProductPage(rawUrl: string): Promise<{ fetched: boolean; title: string; description: string; text: string; note: string }> {
  const start = assertPublicHttpUrl(rawUrl);
  try {
    const html = await fetchPublic(start);
    const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? "";
    const description =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1]?.trim() ??
      html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1]?.trim() ??
      "";
    const text = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 4000);
    return { fetched: true, title, description, text, note: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "fetch failed";
    return { fetched: false, title: "", description: "", text: "", note: `Page fetch skipped: ${message}` };
  }
}

function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter a valid http or https product URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https product URLs are allowed.");
  if (isBlockedHost(url.hostname)) throw new Error("That URL points at a private or local address.");
  return url;
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host === "::1" || host === "0.0.0.0") return true;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  if (a === 10 || a === 127 || a === 0 || a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

async function fetchPublic(start: URL): Promise<string> {
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "diystudio-local-guide/0.1", Accept: "text/html" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new Error(`redirect ${response.status}`);
        current = assertPublicHttpUrl(new URL(location, current).toString());
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      return text.slice(0, 200_000);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("too many redirects");
}

async function askModel(env: Env, slot: BenchSlot, text: string, imageDataUrl: string | null): Promise<{ name: string; confidence: "high" | "medium" | "low"; specs: ComponentSpecs } | null> {
  const prompt = `Identify the electronics part for bench slot ${slot}. Return only JSON with keys name, confidence (high|medium|low), logicVoltage, pinCount, rowSpan, resistanceOhms, ledColor, pcbColor. Use null for unknown specs. For slot esp32, pinCount means pins per side, not the total of both header rows: 15 for a 30-pin DevKit, 19 for a 38-pin DevKit, and 22 for a 44-pin ESP32-S3. rowSpan is the breadboard pitch count between the two header rows. Context:\n${text.slice(0, 3500)}`;
  try {
    const raw = await complete(env, prompt, imageDataUrl);
    const jsonText = raw.match(/\{[\s\S]*\}/)?.[0];
    if (!jsonText) return null;
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const confidence = parsed.confidence === "high" || parsed.confidence === "low" ? parsed.confidence : "medium";
    return {
      name: String(parsed.name || SLOT_LABEL[slot]).slice(0, 80),
      confidence,
      specs: {
        logicVoltage: typeof parsed.logicVoltage === "string" ? parsed.logicVoltage : undefined,
        pinCount: Number(parsed.pinCount) || undefined,
        rowSpan: Number(parsed.rowSpan) || undefined,
        resistanceOhms: Number(parsed.resistanceOhms) || undefined,
        ledColor: typeof parsed.ledColor === "string" ? parsed.ledColor : undefined,
        pcbColor: typeof parsed.pcbColor === "string" ? parsed.pcbColor : undefined,
      },
    };
  } catch {
    return null;
  }
}

async function complete(env: Env, prompt: string, imageDataUrl: string | null): Promise<string> {
  const mode = coachMode(env);
  if (mode === "openai") {
    const content: unknown[] = [{ type: "text", text: prompt }];
    if (imageDataUrl) content.push({ type: "image_url", image_url: { url: imageDataUrl } });
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: env.LLM_MODEL || "gpt-4o-mini", messages: [{ role: "user", content }] }),
    });
    if (!response.ok) throw new Error(`OpenAI ${response.status}`);
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? "";
  }
  if (mode === "anthropic") {
    const content: unknown[] = [{ type: "text", text: prompt }];
    if (imageDataUrl) {
      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) content.unshift({ type: "image", source: { type: "base64", media_type: match[1], data: match[2] } });
    }
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: JSON.stringify({ model: env.LLM_MODEL || "claude-sonnet-4-5", max_tokens: 400, messages: [{ role: "user", content }] }),
    });
    if (!response.ok) throw new Error(`Anthropic ${response.status}`);
    const data = (await response.json()) as { content?: Array<{ text?: string }> };
    return data.content?.map((item) => item.text ?? "").join("\n") ?? "";
  }
  const base = (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  const images = imageDataUrl?.includes(",") ? [imageDataUrl.split(",")[1]] : undefined;
  const response = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env.LLM_MODEL || "llava",
      stream: false,
      messages: [{ role: "user", content: prompt, images }],
    }),
  });
  if (!response.ok) throw new Error(`Ollama ${response.status}`);
  const data = (await response.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}
