import type { Env } from "./types";

export interface WireVizRenderResult {
  ok: boolean;
  svg?: string;
  renderer: "wireviz-cli" | "client-fallback";
  error?: string;
}

export async function renderWireViz(env: Env, yaml: string): Promise<WireVizRenderResult> {
  const bridge = (env.ANTHROPIC_BRIDGE_URL || "").replace(/\/$/, "");
  if (!bridge) return { ok: false, renderer: "client-fallback" };
  try {
    const response = await fetch(`${bridge}/wireviz`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yaml }),
    });
    const data = (await response.json()) as { ok?: boolean; svg?: string; error?: string };
    if (response.ok && data.ok && typeof data.svg === "string" && data.svg.includes("<svg")) {
      return { ok: true, svg: data.svg, renderer: "wireviz-cli" };
    }
    return { ok: false, renderer: "client-fallback", error: data.error || "wireviz not installed" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "wireviz bridge unavailable";
    return { ok: false, renderer: "client-fallback", error: message };
  }
}
