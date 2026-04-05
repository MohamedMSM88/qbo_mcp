import "./load-env.mjs";
import http from "node:http";
import { spawn } from "node:child_process";
import process from "node:process";

const HTTP_PORT = Number(process.env.QBO_HTTP_PORT ?? "8787");
const HTTP_HOST = process.env.QBO_HTTP_HOST ?? "127.0.0.1";
const HTTP_API_KEY = process.env.QBO_HTTP_API_KEY?.trim();
const MCP_SERVER_COMMAND = process.execPath;
const MCP_SERVER_ARGS = ["./src/server.mjs"];
const MCP_PROTOCOL_VERSION = "2024-11-05";

function createJsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
    body: JSON.stringify(payload, null, 2),
  };
}

function writeResponse(res, response) {
  res.writeHead(response.statusCode, response.headers);
  res.end(response.body);
}

function isAuthorized(req) {
  if (!HTTP_API_KEY) {
    return true;
  }

  const authHeader = req.headers.authorization ?? "";
  return authHeader === `Bearer ${HTTP_API_KEY}`;
}

function safeJsonParse(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asObject(value, label) {
  if (!isPlainObject(value)) {
    throw new Error(`${label} must be an object`);
  }

  return value;
}

function asString(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label} must be a non-empty string`);
  }

  return value.trim();
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("Request body exceeds 1 MB"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function nextIdFactory() {
  let current = 1;
  return () => current++;
}

async function callMcp(messages, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000;

  return new Promise((resolve, reject) => {
    const child = spawn(MCP_SERVER_COMMAND, MCP_SERVER_ARGS, {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    const responses = [];
    let stdoutBuffer = "";
    let stderrBuffer = "";
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill();
      reject(new Error(`MCP call timed out after ${timeoutMs} ms`));
    }, timeoutMs);

    function finish(fn) {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      fn();
    }

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdoutBuffer += chunk;

      while (stdoutBuffer.includes("\n")) {
        const newlineIndex = stdoutBuffer.indexOf("\n");
        const rawLine = stdoutBuffer.slice(0, newlineIndex).trim();
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);

        if (!rawLine) {
          continue;
        }

        try {
          responses.push(JSON.parse(rawLine));
        } catch (error) {
          finish(() => reject(new Error(`Invalid MCP response JSON: ${error.message}`)));
          child.kill();
          return;
        }

        if (responses.length >= messages.length) {
          child.stdin.end();
          finish(() => resolve(responses));
          child.kill();
          return;
        }
      }
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderrBuffer += chunk;
    });

    child.on("error", (error) => {
      finish(() => reject(error));
    });

    child.on("close", (code) => {
      if (!settled && responses.length < messages.length) {
        finish(() => {
          reject(
            new Error(
              `MCP server exited before responding (code ${code ?? "unknown"}): ${stderrBuffer.trim() || "no stderr"}`,
            ),
          );
        });
      }
    });

    for (const message of messages) {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    }
  });
}

async function getTools() {
  const nextId = nextIdFactory();
  const responses = await callMcp([
    {
      jsonrpc: "2.0",
      id: nextId(),
      method: "initialize",
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: "qbo-http-bridge",
          version: "0.1.0",
        },
      },
    },
    {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/list",
      params: {},
    },
  ]);

  const listResponse = responses[1];
  if (listResponse?.error) {
    throw new Error(listResponse.error.message ?? "Failed to list tools");
  }

  return listResponse?.result?.tools ?? [];
}

async function callTool(toolName, args) {
  const nextId = nextIdFactory();
  const responses = await callMcp([
    {
      jsonrpc: "2.0",
      id: nextId(),
      method: "initialize",
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: "qbo-http-bridge",
          version: "0.1.0",
        },
      },
    },
    {
      jsonrpc: "2.0",
      id: nextId(),
      method: "tools/call",
      params: {
        name: toolName,
        arguments: args,
      },
    },
  ]);

  const callResponse = responses[1];
  if (callResponse?.error) {
    throw new Error(callResponse.error.message ?? "Tool call failed");
  }

  const result = callResponse?.result ?? {};
  let parsedContent = null;
  if (Array.isArray(result.content) && result.content[0]?.type === "text") {
    parsedContent = safeJsonParse(result.content[0].text);
  }

  return {
    isError: result.isError === true,
    raw: result,
    parsed: parsedContent,
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `${HTTP_HOST}:${HTTP_PORT}`}`);

    if (req.method === "OPTIONS") {
      writeResponse(res, createJsonResponse(204, { ok: true }));
      return;
    }

    if ((req.method === "GET" || req.method === "POST") && url.pathname !== "/health" && !isAuthorized(req)) {
      writeResponse(res, createJsonResponse(401, { ok: false, error: "Unauthorized" }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/health") {
      writeResponse(
        res,
        createJsonResponse(200, {
          ok: true,
          service: "qbo-http-bridge",
          port: HTTP_PORT,
        }),
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/tools") {
      const tools = await getTools();
      writeResponse(res, createJsonResponse(200, { ok: true, tools }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/tools/call") {
      const rawBody = await readRequestBody(req);
      const payload = asObject(safeJsonParse(rawBody), "request body");
      const toolName = asString(payload.tool, "tool");
      const args = payload.arguments === undefined ? {} : asObject(payload.arguments, "arguments");
      const result = await callTool(toolName, args);

      writeResponse(
        res,
        createJsonResponse(result.isError ? 400 : 200, {
          ok: !result.isError,
          tool: toolName,
          arguments: args,
          result: result.parsed,
          mcp: result.raw,
        }),
      );
      return;
    }

    writeResponse(res, createJsonResponse(404, { ok: false, error: "Not found" }));
  } catch (error) {
    writeResponse(res, createJsonResponse(500, { ok: false, error: error.message }));
  }
});

server.listen(HTTP_PORT, HTTP_HOST, () => {
  process.stdout.write(`QBO HTTP bridge listening on http://${HTTP_HOST}:${HTTP_PORT}\n`);
});
