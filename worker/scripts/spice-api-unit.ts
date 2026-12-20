import { simulateSpice } from "../src/spice.ts";
import type { Env } from "../src/types.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const offline = await simulateSpice({} as Env, "* empty\n.end\n");
assert(offline.ok === false && offline.simulator === "client-fallback", "missing bridge must fall back to the analytical preview");

const originalFetch = globalThis.fetch;
globalThis.fetch = (async () =>
  new Response(
    JSON.stringify({
      ok: true,
      simulator: "ngspice",
      points: [{ time: 0, v5: 5, v3v3: 3.3, uartRx: 3.3 }],
      rawLog: "ok",
    }),
    { status: 200 },
  )) as typeof fetch;
try {
  const rendered = await simulateSpice({ ANTHROPIC_BRIDGE_URL: "http://127.0.0.1:8788" } as Env, "* netlist\n.end\n");
  assert(rendered.ok === true && rendered.simulator === "ngspice" && rendered.points?.[0]?.v5 === 5, "bridge ngspice points must be returned");
} finally {
  globalThis.fetch = originalFetch;
}

console.log("spice api unit ok");
