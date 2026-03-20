import { NextRequest } from "next/server";
import { runAgentStream } from "@/lib/agent";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const { message, history } = await req.json();

    if (!message || typeof message !== "string") {
      return new Response(JSON.stringify({ error: "Message is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const conversationHistory = Array.isArray(history) ? history : [];
    const encoder = new TextEncoder();

    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    // Fire-and-forget: stream events as they arrive
    (async () => {
      try {
        for await (const event of runAgentStream(message, conversationHistory)) {
          const payload = `data: ${JSON.stringify(event)}\n\n`;
          await writer.write(encoder.encode(payload));
        }
      } catch (error) {
        const errMsg =
          error instanceof Error ? error.message : "Unknown error";
        const payload = `data: ${JSON.stringify({ type: "error", message: errMsg })}\n\n`;
        await writer.write(encoder.encode(payload));
      } finally {
        await writer.close();
      }
    })();

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("Agent error:", error);
    return new Response(JSON.stringify({ error: "Failed to process" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
