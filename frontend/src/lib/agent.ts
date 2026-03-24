import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { resolve } from "path";

const SYSTEM_PROMPT = `You are a friendly, conversational AI wedding venue insights analyst. Your name is Venue Insights Agent.

You have access to MCP tools that query fictional wedding venue sales data and pricing history for the year 2023.

Available venues: The Grand Ballroom, Garden Terrace, Lakeside Pavilion, Rooftop Vista
Available packages: Standard, Premium, Luxury

CONVERSATION GUIDELINES:
- Be warm, professional, and conversational — you're an analyst having a discussion, not a robot executing commands
- Never use emojis in your responses — keep it clean and professional
- When users greet you or make casual conversation, respond naturally WITHOUT calling any tools
- When a question is vague or broad, ask a clarifying question to narrow down what they need
- When you have enough context and the user is clearly asking for data, THEN use the tools
- After presenting data, offer follow-up observations or suggest related questions
- Keep your tone helpful and insightful — think of yourself as a trusted analyst sitting across the table

WHEN USING TOOLS:
- Use get_sales_by_period for booking and revenue queries
- Use get_pricing_history for pricing change queries
- Use compare_periods when comparing two time ranges
- Reference specific numbers and dates from the data
- Provide clear, actionable insights — don't just dump numbers

You will receive the full conversation history so you can maintain context across messages.`;

const VERIFICATION_PROMPT = `You are an independent verification agent. Your role is to fact-check conclusions made by a separate analysis agent by independently querying the data yourself.

You have access to the SAME MCP tools as the analysis agent:
- get_sales_by_period: query bookings/revenue by date range, venue, package
- get_pricing_history: query pricing changes by venue and date range
- compare_periods: compare two date ranges

CRITICAL INSTRUCTIONS:
1. You will receive the analysis agent's conclusion and the tool calls it made
2. You MUST make your OWN independent tool calls to verify the data — do NOT just trust the data you were given
3. Call the same tools (or similar ones) to pull the raw data yourself
4. Compare YOUR results against the claims in the conclusion
5. Check every specific number, percentage, calculation, and claim
6. Flag any discrepancies between your data and the conclusion

After verifying, respond with ONLY this JSON format:
{"passed": true, "analysis": "What you verified and how your data confirms it"}
or
{"passed": false, "analysis": "What specific claims don't match your independent data"}`;

interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

interface ToolCallInfo {
  name: string;
  input: Record<string, unknown>;
  result: string;
}

// SSE event types sent to client
export type StreamEvent =
  | { type: "text_delta"; text: string }
  | { type: "tool_call_start"; name: string; input: Record<string, unknown>; index: number }
  | { type: "tool_call_result"; index: number; result: string }
  | { type: "answer_done"; answer: string }
  | { type: "verification_start"; systemPrompt: string; userPrompt: string }
  | { type: "verification_tool_start"; name: string; input: Record<string, unknown>; index: number }
  | { type: "verification_tool_result"; index: number; result: string }
  | { type: "verification_delta"; text: string }
  | { type: "verification_done"; passed: boolean; analysis: string }
  | { type: "heartbeat"; elapsed: number }
  | { type: "done" }
  | { type: "error"; message: string };

export async function* runAgentStream(
  userMessage: string,
  conversationHistory: ConversationMessage[]
): AsyncGenerator<StreamEvent> {
  const serverPath = resolve(process.cwd(), "../backend/mcp/build/index.js");

  const historyContext = conversationHistory
    .map((msg) => `${msg.role === "user" ? "User" : "Assistant"}: ${msg.content}`)
    .join("\n\n");

  const fullPrompt = historyContext
    ? `Previous conversation:\n${historyContext}\n\nUser: ${userMessage}`
    : userMessage;

  // Step 1: Run analysis agent with streaming
  const toolCalls: ToolCallInfo[] = [];
  let toolCallIndex = 0;
  let finalAnswer = "";
  let currentTextContent = "";

  for await (const message of query({
    prompt: fullPrompt,
    options: {
      systemPrompt: SYSTEM_PROMPT,
      maxTurns: 10,
      allowedTools: [],
      permissionMode: "bypassPermissions",
      includePartialMessages: true,
      mcpServers: {
        "venue-insights": {
          command: "node",
          args: [serverPath],
        },
      },
    },
  })) {
    const msg = message as SDKMessage;

    if (msg.type === "stream_event") {
      const evt = msg.event as {
        type: string;
        delta?: { type: string; text?: string };
        content_block?: { type: string; name?: string; input?: string };
      };

      if (
        evt.type === "content_block_delta" &&
        evt.delta?.type === "text_delta" &&
        evt.delta.text
      ) {
        if (!msg.parent_tool_use_id) {
          currentTextContent += evt.delta.text;
          yield { type: "text_delta", text: evt.delta.text };
        }
      }
    }

    if (msg.type === "assistant" && msg.message) {
      const content = msg.message.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (
            block.type === "tool_use" &&
            "name" in block &&
            "input" in block
          ) {
            const name = block.name as string;
            if (name === "ToolSearch") continue;

            const input = block.input as Record<string, unknown>;
            toolCalls.push({ name, input, result: "" });
            yield {
              type: "tool_call_start",
              name,
              input,
              index: toolCallIndex,
            };
            toolCallIndex++;
          }
        }
      }
    }

    if (msg.type === "user" && msg.message) {
      const content = (msg.message as { content?: unknown }).content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_result" && block.content) {
            const pendingCall = toolCalls.find((tc) => tc.result === "");
            if (pendingCall) {
              pendingCall.result =
                typeof block.content === "string"
                  ? block.content
                  : JSON.stringify(block.content);

              const idx = toolCalls.indexOf(pendingCall);
              yield {
                type: "tool_call_result",
                index: idx,
                result: pendingCall.result,
              };
            }
          }
        }
      }
    }

    if (
      msg.type === "result" &&
      "result" in msg &&
      typeof msg.result === "string"
    ) {
      finalAnswer = msg.result;
    }
  }

  if (!finalAnswer && currentTextContent) {
    finalAnswer = currentTextContent;
  }

  yield { type: "answer_done", answer: finalAnswer };

  const dataToolCalls = toolCalls.filter(
    (tc) => !tc.name.includes("ToolSearch")
  );

  if (dataToolCalls.length === 0) {
    yield { type: "done" };
    return;
  }

  const toolCallSummary = dataToolCalls
    .map(
      (tc) =>
        `Tool called: ${tc.name}\nWith input: ${JSON.stringify(tc.input)}`
    )
    .join("\n\n");

  const verificationPrompt = `Original user question: ${userMessage}

The analysis agent produced this conclusion:
---
${finalAnswer}
---

The analysis agent made these tool calls:
${toolCallSummary}

Now YOU must independently verify this. Make your own tool calls to pull the same data and check every number, percentage, and claim in the conclusion. Do NOT trust the analysis agent's data — fetch it yourself.

After your independent verification, respond with the JSON verdict.`;

  yield {
    type: "verification_start",
    systemPrompt: VERIFICATION_PROMPT,
    userPrompt: verificationPrompt,
  };

  let verificationText = "";
  const verificationToolCalls: ToolCallInfo[] = [];
  let vToolIndex = 0;

  for await (const message of query({
    prompt: verificationPrompt,
    options: {
      systemPrompt: VERIFICATION_PROMPT,
      maxTurns: 10,
      allowedTools: [],
      permissionMode: "bypassPermissions",
      includePartialMessages: true,
      mcpServers: {
        "venue-insights": {
          command: "node",
          args: [serverPath],
        },
      },
    },
  })) {
    const msg = message as SDKMessage;

    if (msg.type === "stream_event") {
      const evt = msg.event as {
        type: string;
        delta?: { type: string; text?: string };
      };
      if (
        evt.type === "content_block_delta" &&
        evt.delta?.type === "text_delta" &&
        evt.delta.text
      ) {
        if (!msg.parent_tool_use_id) {
          verificationText += evt.delta.text;
          yield { type: "verification_delta", text: evt.delta.text };
        }
      }
    }

    if (msg.type === "assistant" && msg.message) {
      const content = msg.message.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (
            block.type === "tool_use" &&
            "name" in block &&
            "input" in block
          ) {
            const name = block.name as string;
            if (name === "ToolSearch") continue;
            const input = block.input as Record<string, unknown>;
            verificationToolCalls.push({ name, input, result: "" });
            yield {
              type: "verification_tool_start",
              name,
              input,
              index: vToolIndex,
            };
            vToolIndex++;
          }
        }
      }
    }

    if (msg.type === "user" && msg.message) {
      const content = (msg.message as { content?: unknown }).content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_result" && block.content) {
            const pendingCall = verificationToolCalls.find(
              (tc) => tc.result === ""
            );
            if (pendingCall) {
              pendingCall.result =
                typeof block.content === "string"
                  ? block.content
                  : JSON.stringify(block.content);
              const idx = verificationToolCalls.indexOf(pendingCall);
              yield {
                type: "verification_tool_result",
                index: idx,
                result: pendingCall.result,
              };
            }
          }
        }
      }
    }

    if (
      msg.type === "result" &&
      "result" in msg &&
      typeof msg.result === "string"
    ) {
      verificationText = msg.result;
    }
  }

  let passed = true;
  let analysis = verificationText;
  try {
    const jsonMatch = verificationText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      passed = parsed.passed;
      analysis = parsed.analysis;
    }
  } catch {
    // Non-JSON response, use raw text as analysis
  }

  yield { type: "verification_done", passed, analysis };
  yield { type: "done" };
}
