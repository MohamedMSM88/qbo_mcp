import { ROUTER_PROMPT } from "@/lib/prompt";

export type ToolRequest = {
  tool: string;
  arguments: Record<string, unknown>;
};

function getOpenAiConfig() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY");
  }

  return {
    apiKey,
    model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
  };
}

function extractOutputText(payload: any) {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const parts = payload?.output ?? [];
  const text = parts
    .flatMap((item: any) => item?.content ?? [])
    .filter((item: any) => item?.type === "output_text")
    .map((item: any) => item.text)
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("OpenAI response did not include output text");
  }

  return text;
}

export async function buildToolRequest(message: string): Promise<ToolRequest> {
  const { apiKey, model } = getOpenAiConfig();
  const currentDate = new Date().toISOString().slice(0, 10);

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: ROUTER_PROMPT }],
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Current date: ${currentDate}\nUser question: ${message}`,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_object",
        },
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI request failed (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  const text = extractOutputText(payload);
  const parsed = JSON.parse(text) as ToolRequest;

  if (!parsed || typeof parsed.tool !== "string" || typeof parsed.arguments !== "object" || parsed.arguments === null) {
    throw new Error("LLM returned invalid tool request JSON");
  }

  return parsed;
}
