import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const port = Number(process.env.ANT_BRIDGE_PORT || 8788);

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function parseJson(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function errorMessage(stdout, stderr, code) {
  const parsed = parseJson(stderr) || parseJson(stdout);
  const message = parsed?.error?.message || parsed?.message || stderr.trim() || stdout.trim() || `ant exited ${code}`;
  return String(message).slice(0, 400);
}

function statusFor(message) {
  const lower = message.toLowerCase();
  if (/credit|billing|balance|payment|quota/.test(lower)) return 402;
  if (/invalid|required|unknown model|max_tokens/.test(lower)) return 400;
  return 502;
}

function toolPath() {
  return ["/opt/homebrew/bin", "/usr/local/bin", join(homedir(), ".local/bin"), process.env.PATH || ""].filter(Boolean).join(":");
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PATH: toolPath() },
      ...options,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({ code: 1, stdout, stderr: error.message, missing: error.code === "ENOENT" });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr, missing: false });
    });
  });
}

async function commandExists(command) {
  const result = await runCommand(command, command === "wireviz" || command === "ngspice" ? ["--help"] : ["-V"]);
  if (result.missing) return false;
  return result.code === 0 || !/not found|ENOENT/i.test(result.stderr);
}

function parseSpicePoints(log) {
  const points = [];
  for (const line of log.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5) continue;
    const values = cols.slice(0, 5).map(Number);
    if (values.some((value) => !Number.isFinite(value))) continue;
    points.push({ time: values[1], v5: values[2], v3v3: values[3], uartRx: values[4] });
  }
  return points;
}

async function runSpice(netlist) {
  const hasNgspice = await commandExists("ngspice");
  if (!hasNgspice) return { status: 501, body: { ok: false, error: "ngspice not installed" } };
  const dir = await mkdtemp(join(tmpdir(), "diystudio-spice-"));
  const cirPath = join(dir, "bench.cir");
  try {
    await writeFile(cirPath, netlist, "utf8");
    const result = await runCommand("ngspice", ["-b", cirPath], { cwd: dir });
    if (result.missing) return { status: 501, body: { ok: false, error: "ngspice not installed" } };
    const rawLog = `${result.stdout}\n${result.stderr}`.trim();
    const points = parseSpicePoints(rawLog);
    if (result.code !== 0 || points.length === 0) {
      return { status: 502, body: { ok: false, error: (rawLog || "ngspice failed").slice(0, 400) } };
    }
    return { status: 200, body: { ok: true, simulator: "ngspice", points, rawLog: rawLog.slice(0, 4000) } };
  } catch (error) {
    const message = error instanceof Error ? error.message : "ngspice failed";
    if (/ENOENT|not found/i.test(message)) return { status: 501, body: { ok: false, error: "ngspice not installed" } };
    return { status: 502, body: { ok: false, error: message.slice(0, 400) } };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function renderWireViz(yaml) {
  const hasWireviz = await commandExists("wireviz");
  const hasDot = await commandExists("dot");
  if (!hasWireviz || !hasDot) {
    return { status: 501, body: { ok: false, error: "wireviz not installed" } };
  }
  const dir = await mkdtemp(join(tmpdir(), "diystudio-wireviz-"));
  const ymlPath = join(dir, "bench.yml");
  const svgPath = join(dir, "bench.svg");
  try {
    await writeFile(ymlPath, yaml, "utf8");
    const result = await runCommand("wireviz", ["-f", "s", ymlPath], { cwd: dir });
    if (result.missing || (/not found|ENOENT/i.test(result.stderr) && result.code !== 0)) {
      return { status: 501, body: { ok: false, error: "wireviz not installed" } };
    }
    if (result.code !== 0) {
      return { status: 502, body: { ok: false, error: (result.stderr || result.stdout || "wireviz failed").slice(0, 400) } };
    }
    const svg = await readFile(svgPath, "utf8");
    if (!svg.includes("<svg")) {
      return { status: 502, body: { ok: false, error: "wireviz did not produce SVG" } };
    }
    return { status: 200, body: { ok: true, svg, renderer: "wireviz-cli" } };
  } catch (error) {
    const message = error instanceof Error ? error.message : "wireviz failed";
    if (/ENOENT|not found/i.test(message)) return { status: 501, body: { ok: false, error: "wireviz not installed" } };
    return { status: 502, body: { ok: false, error: message.slice(0, 400) } };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function runAnt(payload) {
  return new Promise((resolve) => {
    const child = spawn("ant", ["messages", "create", "--format", "json"], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({ code: 1, stdout, stderr: error.message });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
    child.stdin.end(payload);
  });
}

const server = createServer(async (request, response) => {
  const send = (status, body) => {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(body));
  };

  if (request.method === "GET" && request.url === "/health") {
    send(200, { ok: true, mode: "ant-cli" });
    return;
  }

  if (request.method === "POST" && request.url === "/spice") {
    const payload = parseJson(await readBody(request));
    const netlist = typeof payload?.netlist === "string" ? payload.netlist : "";
    if (!netlist.trim()) {
      send(400, { ok: false, error: "netlist is required" });
      return;
    }
    const simulated = await runSpice(netlist);
    send(simulated.status, simulated.body);
    return;
  }

  if (request.method === "POST" && request.url === "/wireviz") {
    const payload = parseJson(await readBody(request));
    const yaml = typeof payload?.yaml === "string" ? payload.yaml : "";
    if (!yaml.trim()) {
      send(400, { ok: false, error: "yaml is required" });
      return;
    }
    const rendered = await renderWireViz(yaml);
    send(rendered.status, rendered.body);
    return;
  }

  if (request.method === "POST" && request.url === "/v1/messages") {
    const payload = await readBody(request);
    const result = await runAnt(payload);
    if (result.code !== 0) {
      const message = errorMessage(result.stdout, result.stderr, result.code);
      send(statusFor(message), { error: { message } });
      return;
    }
    const parsed = parseJson(result.stdout);
    if (!parsed) {
      send(502, { error: { message: "ant returned a response that was not JSON" } });
      return;
    }
    send(200, parsed);
    return;
  }

  send(404, { error: { message: "not found" } });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`ant bridge listening on http://127.0.0.1:${port}`);
});
