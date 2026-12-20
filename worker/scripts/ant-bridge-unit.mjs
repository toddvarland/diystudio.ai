import { spawn } from "node:child_process";
import { once } from "node:events";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const port = 8798;
const child = spawn(process.execPath, ["./scripts/ant-bridge.mjs"], {
  env: { ...process.env, ANT_BRIDGE_PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
});

await once(child.stdout, "data");
const health = await fetch(`http://127.0.0.1:${port}/health`);
const healthBody = await health.json();
assert(health.status === 200 && healthBody.ok === true && healthBody.mode === "ant-cli", "ant bridge health failed");

const missing = await fetch(`http://127.0.0.1:${port}/v1/messages`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ model: "claude-opus-5-5", max_tokens: 16, messages: [{ role: "user", content: "hi" }] }),
});
const missingBody = await missing.json();
assert(missing.status === 502 || missing.status === 400 || missing.status === 402, "missing ant CLI must return an error status");
assert(typeof missingBody?.error?.message === "string" && missingBody.error.message.length > 0, "ant bridge error must include a message");

const wireviz = await fetch(`http://127.0.0.1:${port}/wireviz`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    yaml: "connectors:\n  X1:\n    pinlabels: [A]\n  X2:\n    pinlabels: [A]\ncables:\n  W1:\n    wirecount: 1\n    colors: [BK]\nconnections:\n  -\n    - X1: [1]\n    - W1: [1]\n    - X2: [1]\n",
  }),
});
const wirevizBody = await wireviz.json();
if (wireviz.status === 501) {
  assert(wirevizBody.ok === false && wirevizBody.error === "wireviz not installed", "missing wireviz must return 501");
} else {
  assert(wireviz.status === 200 && wirevizBody.ok === true && String(wirevizBody.svg).includes("<svg"), "wireviz CLI must return SVG");
}

child.kill();
console.log("ant bridge unit ok");
