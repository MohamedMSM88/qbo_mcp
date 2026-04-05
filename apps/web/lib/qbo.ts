import { ToolRequest } from "@/lib/openai";

export type ToolExecution = {
  ok: boolean;
  tool: string;
  arguments: Record<string, unknown>;
  result: unknown;
  mcp?: unknown;
  error?: string;
};

const HTTP_TIMEOUT_MS = 30000;

function getApiConfig() {
  const baseUrl = process.env.QBO_API_BASE_URL?.trim();
  if (!baseUrl) {
    throw new Error("Missing QBO_API_BASE_URL");
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey: process.env.QBO_API_KEY?.trim(),
  };
}

export async function executeQboTool(request: ToolRequest): Promise<ToolExecution> {
  const config = getApiConfig();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const response = await fetch(`${config.baseUrl}/tools/call`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      tool: request.tool,
      arguments: request.arguments,
    }),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(String(payload?.error ?? "HTTP bridge tool call failed"));
  }

  return {
    ok: payload.ok !== false,
    tool: request.tool,
    arguments: request.arguments,
    result: payload.result ?? null,
    mcp: payload.mcp,
    error: payload.ok === false ? String(payload.error ?? "Tool call failed") : undefined,
  };
}
