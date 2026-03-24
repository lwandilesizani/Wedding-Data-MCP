"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// --- Types ---

interface ToolCall {
  name: string;
  input: Record<string, unknown>;
  result: string;
}

interface Verification {
  passed: boolean;
  analysis: string;
  systemPrompt: string;
  userPrompt: string;
  rawResponse: string;
  toolCalls: ToolCall[];
}

interface AgentMessage {
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCall[];
  verification?: Verification | null;
}

type StreamPhase =
  | "idle"
  | "thinking"
  | "tool_calling"
  | "streaming"
  | "verifying"
  | "done";

const SUGGESTED = [
  {
    label: "Q2 Revenue Spike",
    text: "What changed in Q2 2023 that drove the revenue spike?",
  },
  {
    label: "Compare Quarters",
    text: "Compare Q1 vs Q3 2023 performance",
  },
  {
    label: "Top Venue",
    text: "Which venue generated the most revenue in 2023?",
  },
  {
    label: "Pricing Impact",
    text: "How did pricing changes affect bookings throughout 2023?",
  },
];

// --- Markdown ---

function Markdown({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => (
          <h1 className="text-lg font-semibold mt-4 mb-2">{children}</h1>
        ),
        h2: ({ children }) => (
          <h2 className="text-base font-semibold mt-3 mb-1.5">{children}</h2>
        ),
        h3: ({ children }) => (
          <h3 className="text-sm font-semibold mt-2 mb-1">{children}</h3>
        ),
        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
        ul: ({ children }) => (
          <ul className="list-disc list-inside mb-2 space-y-0.5">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="list-decimal list-inside mb-2 space-y-0.5">
            {children}
          </ol>
        ),
        li: ({ children }) => <li>{children}</li>,
        strong: ({ children }) => (
          <strong className="font-semibold">{children}</strong>
        ),
        table: ({ children }) => (
          <div className="overflow-x-auto my-3 rounded-lg border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-xs border-collapse">
              {children}
            </table>
          </div>
        ),
        thead: ({ children }) => (
          <thead className="bg-zinc-50 dark:bg-zinc-900/50 border-b border-zinc-200 dark:border-zinc-800">
            {children}
          </thead>
        ),
        th: ({ children }) => (
          <th className="text-left py-2 px-3 font-semibold text-zinc-600 dark:text-zinc-400 text-[11px] uppercase tracking-wider">
            {children}
          </th>
        ),
        tr: ({ children }) => (
          <tr className="border-b border-zinc-100 dark:border-zinc-800/50 last:border-0">
            {children}
          </tr>
        ),
        td: ({ children }) => (
          <td className="py-2 px-3 text-zinc-800 dark:text-zinc-200">
            {children}
          </td>
        ),
        code: ({ children }) => (
          <code className="bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 rounded text-xs font-mono">
            {children}
          </code>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

function useTypewriter(content: string, charsPerTick = 3, tickMs = 16) {
  const [displayed, setDisplayed] = useState("");
  const targetRef = useRef(content);
  const displayedRef = useRef("");
  const rafRef = useRef<ReturnType<typeof setTimeout>>(null);

  targetRef.current = content;

  useEffect(() => {
    function tick() {
      const target = targetRef.current;
      const current = displayedRef.current;

      if (current.length < target.length) {
        const next = target.slice(0, current.length + charsPerTick);
        displayedRef.current = next;
        setDisplayed(next);
        rafRef.current = setTimeout(tick, tickMs);
      }
    }

    if (rafRef.current) clearTimeout(rafRef.current);
    rafRef.current = setTimeout(tick, tickMs);

    return () => {
      if (rafRef.current) clearTimeout(rafRef.current);
    };
  }, [content, charsPerTick, tickMs]);

  // When content is final (no longer streaming), show it all
  useEffect(() => {
    return () => {
      displayedRef.current = "";
    };
  }, []);

  return displayed;
}

function StreamingMarkdown({ content }: { content: string }) {
  const displayed = useTypewriter(content, 4, 12);
  return <Markdown content={displayed} />;
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
}

// --- Components ---

function ToolCallCard({ tool, index }: { tool: ToolCall; index: number }) {
  const [open, setOpen] = useState(false);
  const displayName = tool.name
    .replace("mcp__venue-insights__", "")
    .replace("mcp__venue_insights__", "");

  let parsedResult: string = tool.result;
  try {
    const arr = JSON.parse(tool.result);
    if (Array.isArray(arr) && arr[0]?.type === "text") {
      parsedResult = arr[0].text;
    }
  } catch {
    /* parse error, use raw value */
  }
  let formattedResult = parsedResult;
  try {
    formattedResult = JSON.stringify(JSON.parse(parsedResult), null, 2);
  } catch {
    /* parse error, use raw value */
  }

  const hasResult = tool.result.length > 0;

  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
      <button
        onClick={() => hasResult && setOpen(!open)}
        className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${hasResult ? "hover:bg-zinc-50 dark:hover:bg-zinc-900/50 cursor-pointer" : "cursor-default"}`}
      >
        <div className="flex items-center justify-center w-5 h-5 rounded border border-zinc-300 dark:border-zinc-700 text-[10px] font-mono text-zinc-500 shrink-0">
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
              {displayName}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 uppercase tracking-wider">
              mcp tool
            </span>
            {!hasResult && (
              <span className="flex items-center gap-1 text-[10px] text-zinc-400">
                <span className="w-1 h-1 rounded-full bg-zinc-400 animate-pulse" />
                running
              </span>
            )}
          </div>
          <div className="font-mono text-[11px] text-zinc-400 dark:text-zinc-600 truncate mt-0.5">
            {Object.entries(tool.input)
              .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
              .join("  ")}
          </div>
        </div>
        {hasResult && (
          <svg
            className={`w-4 h-4 text-zinc-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </button>
      {open && hasResult && (
        <div className="border-t border-zinc-200 dark:border-zinc-800">
          <div className="px-4 py-2.5 bg-zinc-50 dark:bg-zinc-900/30">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Input</div>
            <pre className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
              {JSON.stringify(tool.input, null, 2)}
            </pre>
          </div>
          <div className="px-4 py-2.5 border-t border-zinc-100 dark:border-zinc-800/50">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-1">Response</div>
            <pre className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap max-h-72 overflow-y-auto">
              {formattedResult}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

function CollapsibleSection({
  label,
  children,
  defaultOpen = false,
}: {
  label: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
      >
        <span className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-600">
          {label}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 px-4 py-3 bg-zinc-50 dark:bg-zinc-900/30">
          {children}
        </div>
      )}
    </div>
  );
}

// --- Analysis Agent Tab ---

function AnalysisAgentView({
  content,
  toolCalls,
  streaming,
  streamingText,
  streamingTools,
  phase,
  elapsed,
}: {
  content?: string;
  toolCalls?: ToolCall[];
  streaming: boolean;
  streamingText: string;
  streamingTools: ToolCall[];
  phase: StreamPhase;
  elapsed?: number;
}) {
  const tools = streaming ? streamingTools : toolCalls || [];
  const text = streaming ? streamingText : content || "";
  const showPhase = streaming && !streamingText && phase !== "verifying";

  return (
    <div className="space-y-3">
      {tools.length > 0 && (
        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-600">
            Data Retrieved via MCP
          </div>
          {tools.map((tc, j) => (
            <ToolCallCard key={j} tool={tc} index={j} />
          ))}
        </div>
      )}

      {text && (
        <div className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
          {streaming ? <StreamingMarkdown content={text} /> : <Markdown content={text} />}
          {streaming && phase === "streaming" && (
            <span className="inline-block w-1.5 h-4 bg-zinc-900 dark:bg-zinc-100 animate-pulse ml-0.5 -mb-0.5" />
          )}
        </div>
      )}

      {showPhase && (
        <div className="flex items-center gap-3 py-2">
          <div className="relative w-5 h-5 shrink-0">
            <div className="absolute inset-0 rounded-full border-2 border-zinc-200 dark:border-zinc-800" />
            <div className="absolute inset-0 rounded-full border-2 border-zinc-400 dark:border-zinc-500 border-t-transparent animate-spin" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {phase === "thinking"
                ? "Connecting to agent..."
                : phase === "tool_calling"
                  ? "Querying MCP server for venue data..."
                  : "Generating analysis..."}
            </span>
            {streaming && elapsed != null && elapsed > 0 && (
              <span className="text-[10px] text-zinc-400 dark:text-zinc-600 tabular-nums mt-0.5">
                Elapsed: {formatElapsed(elapsed)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// --- Verification Agent Tab ---

function VerificationAgentView({
  verification,
  streaming,
  streamText,
  systemPrompt,
  userPrompt,
  toolCalls,
  streamingTools,
}: {
  verification?: Verification | null;
  streaming: boolean;
  streamText: string;
  systemPrompt: string;
  userPrompt: string;
  toolCalls?: ToolCall[];
  streamingTools?: ToolCall[];
}) {
  const sysPrompt = verification?.systemPrompt || systemPrompt;
  const usrPrompt = verification?.userPrompt || userPrompt;
  const rawResponse = verification?.rawResponse || streamText;
  const tools = streaming ? (streamingTools || []) : (verification?.toolCalls || toolCalls || []);
  const isDone = !!verification && !streaming;

  return (
    <div className="space-y-3">
      {/* System prompt */}
      {sysPrompt && (
        <CollapsibleSection label="System Prompt">
          <pre className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap leading-relaxed">
            {sysPrompt}
          </pre>
        </CollapsibleSection>
      )}

      {/* Input context sent to verification agent */}
      {usrPrompt && (
        <CollapsibleSection label="Input Context (from Analysis Agent)">
          <pre className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap leading-relaxed max-h-96 overflow-y-auto">
            {usrPrompt}
          </pre>
        </CollapsibleSection>
      )}

      {/* Independent tool calls by verification agent */}
      {tools.length > 0 && (
        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-600">
            Independent Data Verification via MCP
          </div>
          {tools.map((tc, j) => (
            <ToolCallCard key={j} tool={tc} index={j} />
          ))}
        </div>
      )}

      {/* Streaming indicator when waiting for tools */}
      {streaming && tools.length === 0 && !rawResponse && (
        <div className="flex items-center gap-3 py-2">
          <div className="relative w-5 h-5 shrink-0">
            <div className="absolute inset-0 rounded-full border-2 border-zinc-200 dark:border-zinc-800" />
            <div className="absolute inset-0 rounded-full border-2 border-zinc-400 dark:border-zinc-500 border-t-transparent animate-spin" />
          </div>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Verification agent connecting and querying data independently...
          </span>
        </div>
      )}

      {/* Raw streaming response */}
      {(rawResponse || (streaming && tools.length > 0)) && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-600 mb-1.5">
            Verification Conclusion
          </div>
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3 bg-zinc-50 dark:bg-zinc-900/30">
            {rawResponse ? (
              <pre className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed">
                {rawResponse}
                {streaming && (
                  <span className="inline-block w-1.5 h-3.5 bg-zinc-900 dark:bg-zinc-100 animate-pulse ml-0.5 -mb-0.5" />
                )}
              </pre>
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-zinc-400 dot-pulse-1" />
                  <div className="w-1.5 h-1.5 rounded-full bg-zinc-400 dot-pulse-2" />
                  <div className="w-1.5 h-1.5 rounded-full bg-zinc-400 dot-pulse-3" />
                </div>
                <span className="text-xs text-zinc-400">Forming conclusion...</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Final verdict */}
      {isDone && (
        <div
          className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${
            verification.passed
              ? "border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/40"
              : "border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40"
          }`}
        >
          <div
            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
              verification.passed
                ? "bg-green-600 dark:bg-green-500"
                : "bg-red-600 dark:bg-red-500"
            }`}
          >
            {verification.passed ? (
              <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
          </div>
          <div>
            <div className={`text-xs font-medium ${
              verification.passed
                ? "text-green-800 dark:text-green-300"
                : "text-red-800 dark:text-red-300"
            }`}>
              {verification.passed ? "Verification Passed" : "Verification Failed"}
            </div>
            <p className={`text-[11px] mt-0.5 leading-relaxed ${
              verification.passed
                ? "text-green-700 dark:text-green-400"
                : "text-red-700 dark:text-red-400"
            }`}>
              {verification.analysis}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Tabbed Agent View ---

function AgentTabs({
  activeTab,
  onTabChange,
  hasVerification,
  verificationStreaming,
  verificationDone,
}: {
  activeTab: "analysis" | "verification";
  onTabChange: (tab: "analysis" | "verification") => void;
  hasVerification: boolean;
  verificationStreaming: boolean;
  verificationDone: boolean;
}) {
  return (
    <div className="flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800">
      <button
        onClick={() => onTabChange("analysis")}
        className={`px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
          activeTab === "analysis"
            ? "border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100"
            : "border-transparent text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
        }`}
      >
        Analysis Agent
      </button>
      {hasVerification && (
        <button
          onClick={() => onTabChange("verification")}
          className={`px-3 py-2 text-xs font-medium transition-colors border-b-2 -mb-px flex items-center gap-2 ${
            activeTab === "verification"
              ? "border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          }`}
        >
          Verification Agent
          {verificationStreaming && (
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-pulse" />
          )}
          {verificationDone && !verificationStreaming && (
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
          )}
        </button>
      )}
    </div>
  );
}

// --- Onboarding Modal ---

function OnboardingModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto border border-zinc-200 dark:border-zinc-800 shadow-xl">
        <div className="px-6 pt-6 pb-4">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center">
              <svg className="w-5 h-5 text-zinc-900 dark:text-zinc-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5m.75-9l3-1.5L12 12m0 0l3 1.5" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Welcome to Venue Insights</h2>
              <p className="text-xs text-zinc-500">Multi-Agent Wedding Venue Analysis</p>
            </div>
          </div>

          <div className="space-y-4 text-sm text-zinc-700 dark:text-zinc-300">
            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100 mb-1">How it works</h3>
              <p className="leading-relaxed">
                This system uses <strong>two independent AI agents</strong> to analyse fictional wedding venue sales data for 2023. Ask a question in natural language, and watch both agents work in real time.
              </p>
            </div>

            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-6 h-6 rounded-full border-2 border-zinc-900 dark:border-zinc-100 flex items-center justify-center mt-0.5">
                  <span className="text-[9px] font-bold text-zinc-900 dark:text-zinc-100">1</span>
                </div>
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100 text-xs">Analysis Agent</div>
                  <p className="text-xs text-zinc-500 mt-0.5">Queries the MCP server for sales data, pricing history, and period comparisons. Streams its response and tool calls live.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-6 h-6 rounded-full border-2 border-zinc-900 dark:border-zinc-100 flex items-center justify-center mt-0.5">
                  <span className="text-[9px] font-bold text-zinc-900 dark:text-zinc-100">2</span>
                </div>
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100 text-xs">Verification Agent</div>
                  <p className="text-xs text-zinc-500 mt-0.5">Independently queries the same data to cross-check the analysis. Makes its own MCP tool calls and verifies every number and claim.</p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100 mb-1">What to look for</h3>
              <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <li className="flex items-start gap-2">
                  <span className="text-zinc-400 mt-0.5">&#8226;</span>
                  <span><strong className="text-zinc-800 dark:text-zinc-200">Tabs</strong> at the top of each response let you switch between the Analysis Agent and Verification Agent views</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-zinc-400 mt-0.5">&#8226;</span>
                  <span><strong className="text-zinc-800 dark:text-zinc-200">MCP tool calls</strong> are shown as expandable cards — click to see the raw input and response data</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-zinc-400 mt-0.5">&#8226;</span>
                  <span><strong className="text-zinc-800 dark:text-zinc-200">Verification result</strong> appears as a green (passed) or red (failed) badge after independent cross-checking</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-zinc-400 mt-0.5">&#8226;</span>
                  <span>The tab <strong className="text-zinc-800 dark:text-zinc-200">auto-switches</strong> to the Verification Agent when it starts working — switch back anytime</span>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100 mb-1">Try asking</h3>
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg text-zinc-600 dark:text-zinc-400 italic">&quot;What changed in Q2 2023 that drove the revenue spike?&quot;</div>
                <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg text-zinc-600 dark:text-zinc-400 italic">&quot;Compare Garden Terrace and Rooftop Vista summer sales&quot;</div>
                <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg text-zinc-600 dark:text-zinc-400 italic">&quot;How did pricing changes affect bookings?&quot;</div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-zinc-100 dark:border-zinc-800">
          <button
            onClick={onClose}
            className="w-full py-2.5 text-sm font-medium rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-300 transition-colors"
          >
            Get Started
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Empty State ---

function EmptyState({ onSelect }: { onSelect: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-6">
      <div className="max-w-lg w-full space-y-10">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl border border-zinc-200 dark:border-zinc-800 mb-1">
            <svg className="w-6 h-6 text-zinc-900 dark:text-zinc-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5m.75-9l3-1.5L12 12m0 0l3 1.5" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">Venue Insights</h1>
          <p className="text-sm text-zinc-500 max-w-sm mx-auto leading-relaxed">
            Your AI analyst for wedding venue sales data. Ask questions, explore trends, and get verified insights for 2023.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {SUGGESTED.map((s) => (
            <button
              key={s.label}
              onClick={() => onSelect(s.text)}
              className="group text-left p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-all"
            >
              <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 mb-1">{s.label}</div>
              <div className="text-[11px] text-zinc-400 dark:text-zinc-600 leading-snug line-clamp-2">{s.text}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-center gap-6 text-[10px] uppercase tracking-widest text-zinc-300 dark:text-zinc-800">
          <div className="flex items-center gap-2">
            <div className="w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <span>MCP Server</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <span>Analysis Agent</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <span>Verification Agent</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Main ---

export default function Home() {
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<StreamPhase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [streamingText, setStreamingText] = useState("");
  const [streamingTools, setStreamingTools] = useState<ToolCall[]>([]);
  const [verificationStreaming, setVerificationStreaming] = useState(false);
  const [verificationStreamText, setVerificationStreamText] = useState("");
  const [verificationSystemPrompt, setVerificationSystemPrompt] = useState("");
  const [verificationUserPrompt, setVerificationUserPrompt] = useState("");
  const [verificationTools, setVerificationTools] = useState<ToolCall[]>([]);
  const [streamingVerification, setStreamingVerification] = useState<Verification | null>(null);
  const [showHandoff, setShowHandoff] = useState(false);

  // Per-message tab state
  const [messageTabs, setMessageTabs] = useState<Record<number, "analysis" | "verification">>({});
  const [streamTab, setStreamTab] = useState<"analysis" | "verification">("analysis");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, streamingText, streamingTools, phase, verificationStreamText]);

  const getMessageTab = (index: number) => messageTabs[index] || "analysis";
  const setMessageTab = (index: number, tab: "analysis" | "verification") => {
    setMessageTabs((prev) => ({ ...prev, [index]: tab }));
  };

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return;

      const userMessage: AgentMessage = { role: "user", content: text };
      const updatedMessages = [...messages, userMessage];
      setMessages(updatedMessages);
      setInput("");
      setLoading(true);
      setPhase("thinking");
      setElapsed(0);
      setStreamingText("");
      setStreamingTools([]);
      setVerificationStreaming(false);
      setVerificationStreamText("");
      setVerificationSystemPrompt("");
      setVerificationUserPrompt("");
      setVerificationTools([]);
      setStreamingVerification(null);
      setStreamTab("analysis");
      setShowHandoff(false);

      try {
        const history = updatedMessages
          .slice(0, -1)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, history }),
        });

        if (!res.ok || !res.body) throw new Error("Failed to get response");

        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();

        let finalAnswer = "";
        let finalTools: ToolCall[] = [];
        let finalVerification: Verification | null = null;
        let vSysPrompt = "";
        let vUsrPrompt = "";
        let vRawResponse = "";
        let vToolCalls: ToolCall[] = [];
        let sseBuffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          sseBuffer += value;
          const parts = sseBuffer.split("\n\n");
          sseBuffer = parts.pop() || "";

          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith("data: ")) continue;
            try {
              const event = JSON.parse(line.slice(6));

              switch (event.type) {
                case "text_delta":
                  setPhase("streaming");
                  setStreamingText((prev) => prev + event.text);
                  finalAnswer += event.text;
                  break;

                case "tool_call_start":
                  setPhase("tool_calling");
                  setStreamingTools((prev) => [
                    ...prev,
                    { name: event.name, input: event.input, result: "" },
                  ]);
                  finalTools = [
                    ...finalTools,
                    { name: event.name, input: event.input, result: "" },
                  ];
                  break;

                case "tool_call_result":
                  setStreamingTools((prev) =>
                    prev.map((tc, i) =>
                      i === event.index ? { ...tc, result: event.result } : tc
                    )
                  );
                  finalTools = finalTools.map((tc, i) =>
                    i === event.index ? { ...tc, result: event.result } : tc
                  );
                  setPhase("streaming");
                  break;

                case "answer_done":
                  finalAnswer = event.answer || finalAnswer;
                  setStreamingText(finalAnswer);
                  break;

                case "verification_start":
                  setPhase("verifying");
                  setVerificationStreaming(true);
                  setVerificationStreamText("");
                  setVerificationTools([]);
                  vSysPrompt = event.systemPrompt || "";
                  vUsrPrompt = event.userPrompt || "";
                  setVerificationSystemPrompt(vSysPrompt);
                  setVerificationUserPrompt(vUsrPrompt);
                  setShowHandoff(true);
                  setTimeout(() => {
                    setShowHandoff(false);
                    setStreamTab("verification");
                  }, 1200);
                  break;

                case "verification_tool_start":
                  setVerificationTools((prev) => [
                    ...prev,
                    { name: event.name, input: event.input, result: "" },
                  ]);
                  vToolCalls = [
                    ...vToolCalls,
                    { name: event.name, input: event.input, result: "" },
                  ];
                  break;

                case "verification_tool_result":
                  setVerificationTools((prev) =>
                    prev.map((tc, i) =>
                      i === event.index ? { ...tc, result: event.result } : tc
                    )
                  );
                  vToolCalls = vToolCalls.map((tc, i) =>
                    i === event.index ? { ...tc, result: event.result } : tc
                  );
                  break;

                case "verification_delta":
                  vRawResponse += event.text;
                  setVerificationStreamText((prev) => prev + event.text);
                  break;

                case "verification_done":
                  finalVerification = {
                    passed: event.passed,
                    analysis: event.analysis,
                    systemPrompt: vSysPrompt,
                    userPrompt: vUsrPrompt,
                    rawResponse: vRawResponse,
                    toolCalls: vToolCalls,
                  };
                  setVerificationStreaming(false);
                  setStreamingVerification(finalVerification);
                  break;

                case "heartbeat":
                  setElapsed(event.elapsed);
                  break;

                case "done":
                  setPhase("done");
                  break;

                case "error":
                  console.error("Stream error:", event.message);
                  break;
              }
            } catch {
              /* incomplete SSE line */
            }
          }
        }

        const assistantMessage: AgentMessage = {
          role: "assistant",
          content: finalAnswer,
          toolCalls: finalTools.length > 0 ? finalTools : undefined,
          verification: finalVerification,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } catch {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: "Something went wrong. Please try again." },
        ]);
      } finally {
        setLoading(false);
        setPhase("idle");
        setStreamingText("");
        setStreamingTools([]);
        setVerificationStreaming(false);
        setVerificationStreamText("");
        setVerificationTools([]);
        setStreamingVerification(null);
        inputRef.current?.focus();
      }
    },
    [messages, loading]
  );

  return (
    <div className="flex flex-col h-full max-w-3xl mx-auto w-full">
      {showOnboarding && (
        <OnboardingModal onClose={() => setShowOnboarding(false)} />
      )}

      {/* Header */}
      <header className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-900">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-zinc-900 dark:bg-zinc-100" />
          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Venue Insights</span>
          <span className="text-[10px] text-zinc-400 dark:text-zinc-600">Multi-Agent System</span>
        </div>
        {messages.length > 0 && (
          <button
            onClick={() => {
              setMessages([]);
              setMessageTabs({});
            }}
            className="text-[11px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
          >
            New conversation
          </button>
        )}
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 && !loading ? (
          <EmptyState onSelect={sendMessage} />
        ) : (
          <div className="px-6 py-6 space-y-6">
            {messages.map((msg, i) => (
              <div key={i} className="animate-fade-in">
                {msg.role === "user" ? (
                  <div className="flex items-start gap-3">
                    <div className="shrink-0 w-6 h-6 rounded-full bg-zinc-900 dark:bg-zinc-100 flex items-center justify-center mt-0.5">
                      <span className="text-[10px] font-medium text-white dark:text-zinc-900">U</span>
                    </div>
                    <p className="text-sm text-zinc-900 dark:text-zinc-100 pt-0.5">{msg.content}</p>
                  </div>
                ) : (
                  <div className="space-y-0">
                    {/* Tabs */}
                    <AgentTabs
                      activeTab={getMessageTab(i)}
                      onTabChange={(tab) => setMessageTab(i, tab)}
                      hasVerification={!!msg.verification}
                      verificationStreaming={false}
                      verificationDone={!!msg.verification}
                    />

                    {/* Tab content */}
                    <div className="pt-4">
                      <div key={getMessageTab(i)} className="animate-slide-in">
                      {getMessageTab(i) === "analysis" ? (
                        <AnalysisAgentView
                          content={msg.content}
                          toolCalls={msg.toolCalls}
                          streaming={false}
                          streamingText=""
                          streamingTools={[]}
                          phase="done"
                        />
                      ) : (
                        <VerificationAgentView
                          verification={msg.verification}
                          streaming={false}
                          streamText=""
                          systemPrompt=""
                          userPrompt=""
                          toolCalls={msg.verification?.toolCalls}
                        />
                      )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Currently streaming message */}
            {loading && (
              <div className="space-y-0">
                <AgentTabs
                  activeTab={streamTab}
                  onTabChange={setStreamTab}
                  hasVerification={verificationStreaming || !!streamingVerification}
                  verificationStreaming={verificationStreaming}
                  verificationDone={!!streamingVerification}
                />

                {/* Handoff banner */}
                {showHandoff && (
                  <div className="animate-fade-in mt-3 flex items-center gap-3 px-4 py-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                    <div className="relative w-5 h-5 shrink-0">
                      <div className="absolute inset-0 rounded-full border-2 border-zinc-200 dark:border-zinc-800" />
                      <div className="absolute inset-0 rounded-full border-2 border-zinc-400 dark:border-zinc-500 border-t-transparent animate-spin" />
                    </div>
                    <div>
                      <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Handing off to Verification Agent
                      </div>
                      <div className="text-[11px] text-zinc-400 dark:text-zinc-600 mt-0.5">
                        Independently querying data to cross-check the analysis...
                      </div>
                    </div>
                    <div className="flex-1 h-0.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden ml-2">
                      <div className="h-full bg-zinc-400 dark:bg-zinc-600 animate-handoff" />
                    </div>
                  </div>
                )}

                <div className="pt-4">
                  <div key={streamTab} className="animate-slide-in">
                    {streamTab === "analysis" ? (
                      <AnalysisAgentView
                        streaming={true}
                        streamingText={streamingText}
                        streamingTools={streamingTools}
                        phase={phase}
                        elapsed={elapsed}
                      />
                    ) : (
                      <VerificationAgentView
                        verification={streamingVerification}
                        streaming={verificationStreaming}
                        streamText={verificationStreamText}
                        systemPrompt={verificationSystemPrompt}
                        userPrompt={verificationUserPrompt}
                        streamingTools={verificationTools}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input */}
      <div className="shrink-0 px-6 py-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 focus-within:border-zinc-400 dark:focus-within:border-zinc-600 transition-colors"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about venue sales, pricing, or trends..."
            disabled={loading}
            className="flex-1 bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none disabled:opacity-40"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="shrink-0 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-300 disabled:opacity-30 transition-colors"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
