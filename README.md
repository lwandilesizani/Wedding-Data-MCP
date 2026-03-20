# AI Venue Insights Agent

A multi-agent system that analyses fictional wedding venue sales data and surfaces insights via a conversational chat interface. Built with a custom MCP server, Claude Agent SDK, and Next.js.

## Quick Start

### Prerequisites

- Node.js 18+
- Claude Code CLI authenticated with a Max plan (the Agent SDK uses your subscription)

### 1. Build the MCP Server

```bash
cd backend/mcp
npm install
npm run build
```

### 2. Start the Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Next.js Frontend                   │
│  ┌─────────┐    ┌──────────────┐    ┌────────────┐  │
│  │ Chat UI │───▶│ API Route    │───▶│ SSE Stream │  │
│  │ (React) │◀───│ /api/chat    │◀───│ to Client  │  │
│  └─────────┘    └──────┬───────┘    └────────────┘  │
│                        │                             │
│              ┌─────────▼──────────┐                  │
│              │   Agent Orchestrator│                  │
│              │   (lib/agent.ts)   │                  │
│              └──┬──────────────┬──┘                  │
│                 │              │                      │
│        ┌────────▼───┐  ┌──────▼────────┐             │
│        │  Analysis  │  │ Verification  │             │
│        │  Agent     │  │ Agent         │             │
│        │  (Agent 1) │  │ (Agent 2)     │             │
│        └────┬───────┘  └──────┬────────┘             │
│             │                 │                       │
└─────────────┼─────────────────┼───────────────────────┘
              │    stdio        │    stdio
        ┌─────▼─────────────────▼─────┐
        │      MCP Server             │
        │   (venue-insights)          │
        │                             │
        │  Tools:                     │
        │  • get_sales_by_period      │
        │  • get_pricing_history      │
        │  • compare_periods          │
        │                             │
        │  Data: hardcoded JSON       │
        │  Transport: stdio           │
        └─────────────────────────────┘
```

### Key Decisions

**Claude Agent SDK over direct API calls** — Uses `@anthropic-ai/claude-agent-sdk` which runs through Claude Code's authentication. This means the agent inherits the user's Max plan subscription rather than requiring a separate API key. The SDK also handles the MCP client lifecycle (spawning the server, connecting via stdio, tool discovery) automatically.

**Two independent agents, not one** — The verification agent has its own MCP server connection and makes independent tool calls. It doesn't just review the analysis agent's output — it re-queries the data itself and cross-checks. This catches errors that a text-only review would miss.

**Server-Sent Events for streaming** — The API route streams events as they happen (text deltas, tool calls starting/completing, verification progress). The frontend renders these incrementally so the user sees the agent thinking in real-time rather than waiting for a complete response.

**Conversation history** — Full chat history is passed with each request so the agent can maintain context ("compare that to Q3" works after a Q2 question).

**Tabbed UI for transparency** — Each response has two tabs showing the full workflow of both agents — their tool calls, inputs, responses, and reasoning. This makes the multi-agent architecture visible and debuggable.

### Project Structure

```
├── backend/
│   ├── Data/
│   │   ├── sales.json          # 42 fictional venue bookings (2023)
│   │   └── pricing.json        # 14 pricing change entries
│   └── mcp/
│       ├── src/index.ts        # MCP server with 3 tools
│       ├── tsconfig.json
│       └── package.json
├── frontend/
│   └── src/
│       ├── lib/agent.ts        # Agent orchestrator (analysis + verification)
│       └── app/
│           ├── api/chat/route.ts  # SSE streaming API route
│           ├── page.tsx           # Chat UI with tabbed agent views
│           ├── layout.tsx
│           └── globals.css
└── README.md
```

## What the Data Tells

The hardcoded dataset is designed with an interesting narrative:

- **Q1 2023** — Steady baseline, moderate bookings
- **Q2 2023** — Revenue spike driven by peak wedding season surcharges, more Luxury bookings, and Garden Terrace renovation uplift
- **Q3 2023** — Dip as prices normalized, more Standard packages
- **Q4 2023** — Recovery with autumn demand spike and holiday premiums

This gives the agent real patterns to discover when asked questions like "What drove the Q2 revenue spike?"

## What I Would Improve With More Time

- **Streaming markdown** — Currently markdown renders after each chunk, which can cause layout jumps mid-table. A buffered approach that waits for complete markdown blocks would be smoother.
- **Session persistence** — Conversation history lives in React state. Adding persistence (localStorage or a database) would allow resuming conversations.
- **More MCP tools** — Tools for cancellation analysis, guest demographics, or venue utilization rates would allow richer insights.
- **Caching** — The MCP server re-reads JSON files on every tool call. A caching layer would improve performance for repeated queries.
- **Error recovery** — If the verification agent fails or times out, the analysis should still be shown with a "verification unavailable" indicator rather than failing entirely.
- **Testing** — Unit tests for MCP tool logic, integration tests for the agent flow, and E2E tests for the chat UI.
