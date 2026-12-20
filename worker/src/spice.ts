import type { Env } from "./types";

export interface SpiceSimResult {
  ok: boolean;
  simulator: "ngspice" | "client-fallback";
  points?: Array<{ time: number; v5: number; v3v3: number; uartRx: number }>;
  rawLog?: string;
  error?: string;
}

export async function simulateSpice(env: Env, netlist: string): Promise<SpiceSimResult> {
  const bridge = (env.ANTHROPIC_BRIDGE_URL || "").replace(/\/$/, "");
  if (!bridge) return { ok: false, simulator: "client-fallback" };
  try {
    const response = await fetch(`${bridge}/spice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ netlist }),
    });
    const data = (await response.json()) as SpiceSimResult & { error?: string };
    if (response.ok && data.ok && Array.isArray(data.points) && data.points.length > 0) {
      return { ok: true, simulator: "ngspice", points: data.points, rawLog: data.rawLog };
    }
    return { ok: false, simulator: "client-fallback", error: data.error || "ngspice not installed" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "spice bridge unavailable";
    return { ok: false, simulator: "client-fallback", error: message };
  }
}
