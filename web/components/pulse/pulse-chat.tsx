"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  type ToolUIPart,
  type UIMessage,
} from "ai";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Link2,
  RotateCcw,
  Send,
  Shield,
  Square,
  User,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageContent } from "@/components/message-content";
import { ToolCallCard } from "@/components/tool-call-card";
import {
  clearChat,
  getLegacySessionIds,
  getOrCreateConnectionId,
  getOrCreateSessionId,
  loadMessages,
  saveMessages,
} from "@/lib/storage";
import { shouldResubmitForToolApproval } from "@/lib/chat-auto-send";

const STARTERS = [
  "How many days of cash do I have left?",
  "Which of my clients are overdue — draft the chase emails",
  "Is a cash crunch coming? What should I do now?",
  "Find funding options I qualify for based on my Xero data",
];

const RISK_COLORS: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  HEALTHY: { bg: "bg-emerald-500/10", text: "text-emerald-400", border: "border-emerald-500/25", dot: "bg-emerald-500" },
  MEDIUM: { bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/25", dot: "bg-amber-500" },
  HIGH: { bg: "bg-orange-500/10", text: "text-orange-400", border: "border-orange-500/25", dot: "bg-orange-500" },
  CRITICAL: { bg: "bg-red-500/10", text: "text-red-400", border: "border-red-500/25", dot: "bg-red-500" },
};

function useConnectionId(): string | null {
  const [connectionId, setConnectionId] = useState<string | null>(null);
  useEffect(() => setConnectionId(getOrCreateConnectionId()), []);
  return connectionId;
}

function useSessionId(): string | null {
  const [sessionId, setSessionId] = useState<string | null>(null);
  useEffect(() => setSessionId(getOrCreateSessionId()), []);
  return sessionId;
}

function PulseInner({
  sessionId,
  connectionId,
  initialMessages,
}: {
  sessionId: string;
  connectionId: string;
  initialMessages: UIMessage[];
}) {
  const [input, setInput] = useState("");
  const [xeroConnected, setXeroConnected] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const checkXeroStatus = useCallback(async () => {
    const legacy = getLegacySessionIds(connectionId, sessionId);
    const params = new URLSearchParams({
      connection_id: connectionId,
      legacy_session_ids: legacy.join(","),
    });
    const res = await fetch(`/api/xero/status?${params}`);
    const data = await res.json();
    setXeroConnected(Boolean(data.connected));
  }, [connectionId, sessionId]);

  useEffect(() => {
    checkXeroStatus();
    const params = new URLSearchParams(window.location.search);
    if (params.get("xero") === "connected") {
      window.history.replaceState({}, "", "/pulse");
      checkXeroStatus();
    }
  }, [checkXeroStatus]);

  const legacySessionIds = useMemo(
    () => getLegacySessionIds(connectionId, sessionId),
    [connectionId, sessionId],
  );

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/pulse/chat",
        body: {
          session_id: sessionId,
          connection_id: connectionId,
          legacy_session_ids: legacySessionIds,
        },
      }),
    [sessionId, connectionId, legacySessionIds],
  );

  const {
    messages,
    sendMessage,
    setMessages,
    addToolApprovalResponse,
    status,
    error,
    stop,
    clearError,
  } = useChat({
    id: `pulse-${sessionId}`,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: shouldResubmitForToolApproval,
    onFinish: ({ messages: next, isError }) => {
      if (!isError) clearError();
      void saveMessages(`pulse-${sessionId}`, next);
    },
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const isLoading = status === "submitted" || status === "streaming";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isLoading) return;
    sendMessage({ text });
    setInput("");
  };

  const handleNewChat = () => {
    void clearChat(`pulse-${sessionId}`);
    setMessages([]);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Header */}
      <header className="shrink-0 border-b border-white/[0.06] bg-[#0a0a0c]/80 backdrop-blur-md px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500/30 to-red-600/20 ring-1 ring-orange-500/30 shadow-lg shadow-orange-500/5">
            <Activity className="size-5 text-orange-400" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold tracking-tight text-white">Pulse</h1>
            <p className="truncate text-xs text-zinc-500">
              Autonomous cash flow defense — acts before you know there&apos;s a problem
            </p>
          </div>
          <div className="flex items-center gap-2">
            {xeroConnected ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="size-3" />
                Xero live
              </span>
            ) : (
              <a
                href={`/api/xero/connect?connection_id=${connectionId}`}
                className="inline-flex items-center gap-1 rounded-full border border-orange-500/40 bg-orange-500/10 px-3 py-1 text-xs font-medium text-orange-300 hover:bg-orange-500/20 transition-colors"
              >
                <Link2 className="size-3" />
                Connect Xero
              </a>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                className="rounded-lg p-2 text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                title="New analysis"
              >
                <RotateCcw className="size-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-lg flex-col items-center pt-12 text-center">
            <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500/20 to-red-600/10 ring-1 ring-orange-500/20">
              <Shield className="size-8 text-orange-400" />
            </div>
            <h2 className="text-xl font-semibold text-zinc-100">
              Your cash flow defended, automatically
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Pulse reads your live Xero data — bank balance, bills, invoices — and tells you
              exactly how many days of cash you have left. Then it acts: chasing invoices,
              drafting supplier deferrals, and matching you to funding before the gap hits.
            </p>

            {!xeroConnected && (
              <div className="mt-4 w-full rounded-xl border border-orange-500/20 bg-orange-500/5 px-4 py-3">
                <p className="text-xs text-orange-200/90 mb-2">
                  Connect Xero to run a live cash runway analysis.
                </p>
                <a
                  href={`/api/xero/connect?connection_id=${connectionId}`}
                  className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-500 transition-colors"
                >
                  <Link2 className="size-4" />
                  Connect Xero — 30 seconds
                </a>
              </div>
            )}

            {xeroConnected && (
              <div className="mt-4 w-full rounded-xl border border-orange-500/20 bg-orange-500/5 px-4 py-3 text-left">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle2 className="size-4 text-emerald-400" />
                  <span className="text-sm font-medium text-emerald-300">Xero connected — live data ready</span>
                </div>
                <p className="text-xs text-zinc-400 mb-3">
                  Pulse will read your bank balance, outstanding invoices, and upcoming bills.
                </p>
                <button
                  type="button"
                  onClick={() => sendMessage({ text: "How many days of cash do I have left?" })}
                  className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-500 transition-colors"
                >
                  <Activity className="size-4" />
                  Run cash runway analysis
                </button>
              </div>
            )}

            <div className="mt-8 flex w-full flex-col gap-2">
              {STARTERS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage({ text: prompt })}
                  className="rounded-xl border border-white/[0.06] bg-zinc-900/50 px-4 py-3 text-left text-sm text-zinc-400 transition-colors hover:border-orange-500/30 hover:bg-zinc-900 hover:text-zinc-200"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* What Pulse does */}
            <div className="mt-8 w-full text-left">
              <p className="mb-3 text-xs font-medium uppercase tracking-widest text-zinc-600">
                How Pulse defends your cash
              </p>
              <div className="grid gap-2">
                {[
                  {
                    name: "Cash Runway Prediction",
                    desc: "Exact days until cash-out based on bank balance, bills, and burn rate — updated from live Xero data",
                    tag: "Real-time",
                    tagColor: "bg-blue-500/15 text-blue-400",
                  },
                  {
                    name: "Autonomous Invoice Chasing",
                    desc: "Drafts escalating emails at 3, 7, 14 days overdue — polite reminder → firm notice → statutory demand",
                    tag: "Auto-draft",
                    tagColor: "bg-orange-500/15 text-orange-400",
                  },
                  {
                    name: "Supplier Deferral Requests",
                    desc: "When a crunch is coming, drafts professional 14-day deferral emails for your largest upcoming bills",
                    tag: "One click",
                    tagColor: "bg-amber-500/15 text-amber-400",
                  },
                  {
                    name: "Emergency Funding Match",
                    desc: "When runway drops below 60 days, matches you to Growth Guarantee Scheme, Iwoca, invoice finance",
                    tag: "Pre-filled",
                    tagColor: "bg-purple-500/15 text-purple-400",
                  },
                ].map((item) => (
                  <div
                    key={item.name}
                    className="flex items-start gap-3 rounded-lg border border-white/[0.04] bg-zinc-900/30 px-3 py-2.5"
                  >
                    <div className="mt-1 size-2 rounded-full bg-orange-500/60 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="text-xs font-medium text-zinc-200">{item.name}</span>
                        <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${item.tagColor}`}>
                          {item.tag}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* The stat */}
            <div className="mt-6 w-full rounded-xl border border-red-500/15 bg-red-500/5 px-4 py-3 text-left">
              <p className="text-xs text-red-300/80 leading-relaxed">
                <span className="font-semibold text-red-300">£26 billion</span> in unpaid invoices sit across UK businesses right now.
                {" "}<span className="font-semibold text-red-300">49%</span> of all SME invoices are overdue.
                {" "}<span className="font-semibold text-red-300">38 businesses close every day</span> from late payments.
                {" "}Pulse exists so yours isn&apos;t one of them.
              </p>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-6">
            {messages.map((message) => {
              const isUser = message.role === "user";
              return (
                <div
                  key={message.id}
                  className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}
                >
                  <div
                    className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                      isUser
                        ? "bg-zinc-700/50 text-zinc-300"
                        : "bg-orange-500/15 text-orange-400"
                    }`}
                  >
                    {isUser ? <User className="size-4" /> : <Activity className="size-4" />}
                  </div>
                  <div
                    className={`min-w-0 flex-1 space-y-2 ${isUser ? "items-end" : "items-start"}`}
                  >
                    {message.parts.map((part, i) => {
                      if (part.type === "text" && part.text.trim()) {
                        return (
                          <div
                            key={`${message.id}-${i}`}
                            className={`rounded-2xl px-4 py-3 text-sm ${
                              isUser
                                ? "ml-auto max-w-[85%] bg-zinc-800/80 text-zinc-100 ring-1 ring-white/[0.08]"
                                : "bg-zinc-900/80 text-zinc-300 ring-1 ring-white/[0.06]"
                            }`}
                          >
                            {isUser ? (
                              part.text
                            ) : (
                              <MessageContent text={part.text} />
                            )}
                          </div>
                        );
                      }
                      if (part.type.startsWith("tool-")) {
                        return (
                          <div key={`${message.id}-${i}`} className="max-w-md">
                            <ToolCallCard
                              part={part as ToolUIPart}
                              onApprove={(id) =>
                                addToolApprovalResponse({ id, approved: true })
                              }
                              onReject={(id) =>
                                addToolApprovalResponse({ id, approved: false })
                              }
                            />
                          </div>
                        );
                      }
                      return null;
                    })}
                  </div>
                </div>
              );
            })}
            {isLoading && (
              <div className="flex gap-3">
                <div className="flex size-8 items-center justify-center rounded-lg bg-orange-500/15">
                  <Activity className="size-4 text-orange-400 animate-pulse" />
                </div>
                <div className="flex items-center gap-1 rounded-2xl bg-zinc-900/80 px-4 py-3 ring-1 ring-white/[0.06]">
                  <span className="size-1.5 animate-bounce rounded-full bg-zinc-500 [animation-delay:0ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-zinc-500 [animation-delay:150ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-zinc-500 [animation-delay:300ms]" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="mx-auto mb-2 max-w-2xl rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">
          <div className="flex items-start justify-between gap-3">
            <span>{error.message}</span>
            <button
              type="button"
              onClick={clearError}
              className="shrink-0 text-xs text-red-200/80 hover:text-red-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-white/[0.06] bg-[#0a0a0c]/90 p-4 backdrop-blur-md sm:px-6"
      >
        <div className="mx-auto flex max-w-2xl flex-col gap-2">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                xeroConnected
                  ? "Ask about your cash position, or say 'run analysis'…"
                  : "Connect Xero above to run a live cash flow analysis…"
              }
              disabled={isLoading}
              className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-orange-500/40 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-50"
            />
            {isLoading ? (
              <button
                type="button"
                onClick={stop}
                className="flex size-11 items-center justify-center rounded-xl border border-white/10 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
              >
                <Square className="size-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-red-600 text-white shadow-lg shadow-orange-500/20 hover:opacity-90 disabled:opacity-40"
              >
                <Send className="size-4" />
              </button>
            )}
          </div>
          <p className="text-center text-[10px] text-zinc-600">
            Pulse reads your Xero data — never writes or moves money.
            All draft emails require your review and approval before sending.
          </p>
        </div>
      </form>
    </div>
  );
}

export function PulseChat() {
  const sessionId = useSessionId();
  const connectionId = useConnectionId();
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    loadMessages(`pulse-${sessionId}`).then((msgs) => {
      if (!cancelled) setInitialMessages(msgs);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (!sessionId || !connectionId || initialMessages === null) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <span className="size-2 animate-pulse rounded-full bg-orange-500" />
          Loading Pulse…
        </div>
      </div>
    );
  }

  return (
    <PulseInner
      sessionId={sessionId}
      connectionId={connectionId}
      initialMessages={initialMessages}
    />
  );
}
