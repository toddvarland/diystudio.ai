import { spawn } from "node:child_process";
import { createServer } from "node:http";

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
