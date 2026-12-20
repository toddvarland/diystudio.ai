import { renderWireViz } from "../src/wireviz.ts";
import type { Env } from "../src/types.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

const offline = await renderWireViz({} as Env, "connectors: {}\n");
assert(offline.ok === false && offline.renderer === "client-fallback", "missing bridge must fall back to the client SVG");

const originalFetch = globalThis.fetch;
globalThis.fetch = (async () =>
  new Response(JSON.stringify({ ok: true, svg: "<svg xmlns='http://www.w3.org/2000/svg'></svg>", renderer: "wireviz-cli" }), {
    status: 200,
  })) as typeof fetch;
try {
  const rendered = await renderWireViz({ ANTHROPIC_BRIDGE_URL: "http://127.0.0.1:8788" } as Env, "connectors: {}\n");
  assert(rendered.ok === true && rendered.renderer === "wireviz-cli" && rendered.svg?.includes("<svg"), "bridge SVG must be returned");
} finally {
  globalThis.fetch = originalFetch;
}

console.log("wireviz api unit ok");
