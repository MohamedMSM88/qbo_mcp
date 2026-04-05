import { formatAnswer } from "@/lib/format-answer";
import { buildToolRequest } from "@/lib/openai";
import { executeQboTool } from "@/lib/qbo";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { message?: string };
    const message = body?.message?.trim();

    if (!message) {
      return Response.json({ error: "message is required" }, { status: 400 });
    }

    const toolRequest = await buildToolRequest(message);
    if (toolRequest.tool === "unsupported") {
      return Response.json(
        {
          answer: `That request is not supported yet. ${String(toolRequest.arguments.reason ?? "")}`.trim(),
          tool: toolRequest.tool,
          arguments: toolRequest.arguments,
          result: null,
        },
        { status: 200 },
      );
    }

    const execution = await executeQboTool(toolRequest);
    return Response.json({
      answer: formatAnswer(execution),
      tool: execution.tool,
      arguments: execution.arguments,
      result: execution.result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
