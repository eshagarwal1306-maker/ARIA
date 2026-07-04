"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  PoundSterling,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  User,
  Zap,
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

// ── Types ────────────────────────────────────────────────────────────────────

interface Opportunity {
  id: string;
  name: string;
  short_name: string;
  category: string;
  plain_english: string;
  estimated_gbp_value: number | null;
  eligibility_notes: string[];
  learn_more_url: string | null;
  application_url: string | null;
  data_gaps: string[];
  overdue_items?: OverdueItem[];
  flagged_suppliers?: FlaggedSupplier[];
}

interface OverdueItem {
  invoice_number: string;
  contact_name: string;
  amount_due: number;
  days_overdue: number;
  statutory_interest: number;
  recovery_costs: number;
  total_claimable: number;
}

interface FlaggedSupplier {
  supplier: string;
  total_paid_12m: number;
  flags: string[];
}

interface ScanResult {
  matched_entitlements: Opportunity[];
  total_estimated_gbp: number;
  total_matches: number;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const CATEGORY_META: Record<string, { label: string; color: string; bg: string; border: string }> = {
  tax_relief:        { label: "Tax relief",       color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
  legal_entitlement: { label: "Legal right",      color: "text-blue-400",    bg: "bg-blue-500/10",    border: "border-blue-500/20" },
  cost_recovery:     { label: "Cost recovery",    color: "text-amber-400",   bg: "bg-amber-500/10",   border: "border-amber-500/20" },
  hiring_grant:      { label: "Hiring grant",     color: "text-purple-400",  bg: "bg-purple-500/10",  border: "border-purple-500/20" },
  rate_relief:       { label: "Rate relief",      color: "text-teal-400",    bg: "bg-teal-500/10",    border: "border-teal-500/20" },
};

function categoryMeta(cat: string) {
  return CATEGORY_META[cat] ?? { label: cat, color: "text-zinc-400", bg: "bg-zinc-500/10", border: "border-zinc-500/20" };
}

function extractScanResult(messages: UIMessage[]): ScanResult | null {
  for (const msg of [...messages].reverse()) {
    for (const part of msg.parts) {
      if (part.type.startsWith("tool-")) {
        const p = part as any;
        // AI SDK stores result in part.output
        const raw = p.output ?? p.result;
        if (!raw) continue;
        try {
          const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (parsed?.matched_entitlements) return parsed as ScanResult;
        } catch {}
      }
    }
  }
  return null;
}

// ── Connection hooks ─────────────────────────────────────────────────────────

function useConnectionId() {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => setV(getOrCreateConnectionId()), []);
  return v;
}
function useSessionId() {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => setV(getOrCreateSessionId()), []);
  return v;
}

// ── Opportunity Card ─────────────────────────────────────────────────────────

function OpportunityCard({
  opp,
  onAction,
}: {
  opp: Opportunity;
  onAction: (msg: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = categoryMeta(opp.category);

  const actionLabel =
    opp.category === "legal_entitlement" ? "Draft demand letters" :
    opp.category === "cost_recovery"     ? "See flagged suppliers" :
    opp.category === "rate_relief"       ? "Check eligibility" :
    "Show me how to claim";

  const actionMsg =
    opp.category === "legal_entitlement"
      ? `Draft statutory demand letters for all overdue invoices`
      : `Show me how to claim ${opp.name}`;

  return (
    <div className={`rounded-2xl border ${meta.border} bg-zinc-900/60 overflow-hidden`}>
      {/* Card header */}
      <div className="px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${meta.bg} ${meta.color}`}>
                {meta.label}
              </span>
            </div>
            <h3 className="text-sm font-semibold text-white">{opp.name}</h3>
            <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">{opp.plain_english}</p>
          </div>
          {opp.estimated_gbp_value != null && (
            <div className="shrink-0 text-right">
              <div className="text-xl font-bold text-white">
                £{opp.estimated_gbp_value.toLocaleString()}
              </div>
              <div className="text-[10px] text-zinc-500">estimated</div>
            </div>
          )}
        </div>

        {/* Overdue table inline for late payment */}
        {opp.category === "legal_entitlement" && opp.overdue_items && opp.overdue_items.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-zinc-600 border-b border-white/[0.04]">
                  <th className="text-left pb-1 font-medium">Invoice</th>
                  <th className="text-left pb-1 font-medium">Client</th>
                  <th className="text-right pb-1 font-medium">Overdue</th>
                  <th className="text-right pb-1 font-medium">Claimable</th>
                </tr>
              </thead>
              <tbody>
                {opp.overdue_items.map((item) => (
                  <tr key={item.invoice_number} className="border-b border-white/[0.03]">
                    <td className="py-1.5 text-zinc-300">{item.invoice_number}</td>
                    <td className="py-1.5 text-zinc-400 max-w-[120px] truncate">{item.contact_name}</td>
                    <td className="py-1.5 text-right text-amber-400">{item.days_overdue}d</td>
                    <td className="py-1.5 text-right text-emerald-400 font-medium">£{item.total_claimable.toFixed(0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Action row */}
        <div className="mt-4 flex items-center gap-2 flex-wrap">
          <button
            onClick={() => onAction(actionMsg)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 ${meta.bg} border ${meta.border}`}
          >
            <Zap className="size-3" />
            {actionLabel}
          </button>
          {opp.learn_more_url && (
            <a
              href={opp.learn_more_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              Learn more <ExternalLink className="size-3" />
            </a>
          )}
          <button
            onClick={() => setExpanded(!expanded)}
            className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-400 transition-colors"
          >
            Details {expanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          </button>
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="px-5 pb-4 border-t border-white/[0.04] pt-3 space-y-1.5">
          {opp.eligibility_notes.map((note, i) => (
            <p key={i} className="text-xs text-zinc-500 flex items-start gap-2">
              <span className="mt-0.5 size-1.5 rounded-full bg-zinc-600 shrink-0" />
              {note}
            </p>
          ))}
          {opp.data_gaps.length > 0 && (
            <p className="text-xs text-amber-500/70 flex items-start gap-2 mt-2">
              <AlertCircle className="size-3 shrink-0 mt-0.5" />
              Data not available from Xero: {opp.data_gaps.join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Results Panel ─────────────────────────────────────────────────────────────

function ResultsPanel({
  result,
  onAction,
  onRescan,
}: {
  result: ScanResult;
  onAction: (msg: string) => void;
  onRescan: () => void;
}) {
  return (
    <div className="space-y-4">
      {/* Total banner */}
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/10 to-teal-500/5 px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-emerald-400/80 font-medium uppercase tracking-wide mb-1">Total found</p>
            <p className="text-3xl font-bold text-white">
              £{result.total_estimated_gbp.toLocaleString()}
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              {result.total_matches} opportunit{result.total_matches === 1 ? "y" : "ies"} across your Xero data
            </p>
          </div>
          <div className="shrink-0 flex size-14 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/25">
            <PoundSterling className="size-7 text-emerald-400" />
          </div>
        </div>
        <div className="mt-3 flex gap-2 flex-wrap">
          {result.matched_entitlements.map(o => {
            const meta = categoryMeta(o.category);
            return (
              <span key={o.id} className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${meta.bg} ${meta.color} border ${meta.border}`}>
                {o.short_name} {o.estimated_gbp_value ? `£${o.estimated_gbp_value.toLocaleString()}` : ""}
              </span>
            );
          })}
        </div>
      </div>

      {/* Opportunity cards */}
      <div className="space-y-3">
        {result.matched_entitlements.map((opp) => (
          <OpportunityCard key={opp.id} opp={opp} onAction={onAction} />
        ))}
      </div>

      {/* Rescan */}
      <button
        onClick={onRescan}
        className="w-full rounded-xl border border-white/[0.06] py-2.5 text-xs text-zinc-500 hover:text-zinc-300 hover:border-white/10 transition-colors flex items-center justify-center gap-2"
      >
        <RotateCcw className="size-3" /> Run scan again with fresh data
      </button>
    </div>
  );
}

// ── Main inner component ──────────────────────────────────────────────────────

function StellaInner({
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
  const [scanning, setScanning] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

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
      window.history.replaceState({}, "", "/stella");
      checkXeroStatus();
    }
  }, [checkXeroStatus]);

  const legacySessionIds = useMemo(
    () => getLegacySessionIds(connectionId, sessionId),
    [connectionId, sessionId],
  );

  const transport = useMemo(
    () => new DefaultChatTransport({
      api: "/api/stella/chat",
      body: { session_id: sessionId, connection_id: connectionId, legacy_session_ids: legacySessionIds },
    }),
    [sessionId, connectionId, legacySessionIds],
  );

  const { messages, sendMessage, setMessages, addToolApprovalResponse, status, error, stop, clearError } = useChat({
    id: `stella-${sessionId}`,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: shouldResubmitForToolApproval,
    onFinish: ({ messages: next, isError }) => {
      if (!isError) clearError();
      setScanning(false);
      void saveMessages(`stella-${sessionId}`, next);
    },
  });

  useEffect(() => {
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const isLoading = status === "submitted" || status === "streaming";
  const scanResult = extractScanResult(messages);

  const handleSend = (text: string) => {
    if (!text.trim() || isLoading) return;
    sendMessage({ text });
    setInput("");
  };

  const handleScan = () => {
    setScanning(true);
    handleSend("Scan my Xero — find everything I'm leaving on the table");
  };

  const handleNewChat = () => {
    void clearChat(`stella-${sessionId}`);
    setMessages([]);
    setScanning(false);
  };

  // Chat messages (exclude tool calls from the wall — they show in the results panel)
  const chatMessages = messages.filter(m =>
    m.parts.some(p => p.type === "text" && (p as any).text?.trim())
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Header */}
      <header className="shrink-0 border-b border-white/[0.06] bg-[#0a0a0c]/80 backdrop-blur-md px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/30 to-teal-600/20 ring-1 ring-emerald-500/30">
            <PoundSterling className="size-4 text-emerald-400" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-semibold text-white">Stella</h1>
            <p className="text-xs text-zinc-500">Money recovery agent for UK businesses on Xero</p>
          </div>
          <div className="flex items-center gap-2">
            {xeroConnected ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
                <CheckCircle2 className="size-3" /> Xero connected
              </span>
            ) : (
              <a href={`/api/xero/connect?connection_id=${connectionId}`}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 transition-colors">
                <Link2 className="size-3" /> Connect Xero
              </a>
            )}
            {messages.length > 0 && (
              <button onClick={handleNewChat} className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-300">
                <RotateCcw className="size-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Body — two column on wide, stacked on mobile */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* Left: results / empty state */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-xl">

            {/* Empty state */}
            {!scanning && !scanResult && messages.length === 0 && (
              <div className="flex flex-col items-center pt-10 text-center">
                <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-600/10 ring-1 ring-emerald-500/20">
                  <Sparkles className="size-7 text-emerald-400" />
                </div>
                <h2 className="text-lg font-semibold text-zinc-100">Find every pound you&apos;re owed</h2>
                <p className="mt-2 text-sm text-zinc-500 leading-relaxed max-w-sm">
                  Stella scans your live Xero data across 7 categories — government grants, legal rights,
                  tax relief, supplier overcharges, and more.
                </p>

                {!xeroConnected ? (
                  <a href={`/api/xero/connect?connection_id=${connectionId}`}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 transition-colors">
                    <Link2 className="size-4" /> Connect Xero to start
                  </a>
                ) : (
                  <button onClick={handleScan}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 transition-colors">
                    <Sparkles className="size-4" /> Run full scan
                  </button>
                )}

                {/* Category chips */}
                <div className="mt-8 w-full grid gap-2 text-left">
                  {[
                    { cat: "tax_relief",        name: "R&D Tax Credits",          val: "avg £53k" },
                    { cat: "legal_entitlement", name: "Late Payment Interest",     val: "auto legal right" },
                    { cat: "cost_recovery",     name: "Supplier Overcharges",      val: "avg £2.4k/yr" },
                    { cat: "tax_relief",        name: "Capital Allowances (AIA)",  val: "25% of spend" },
                    { cat: "hiring_grant",      name: "Youth Jobs Grant",          val: "£3k/hire" },
                    { cat: "rate_relief",       name: "Business Rate Relief",      val: "up to £800/yr" },
                  ].map((item) => {
                    const meta = categoryMeta(item.cat);
                    return (
                      <div key={item.name} className={`flex items-center justify-between rounded-xl border ${meta.border} ${meta.bg} px-3 py-2.5`}>
                        <div className="flex items-center gap-2">
                          <div className={`size-1.5 rounded-full ${meta.color.replace("text-", "bg-")}`} />
                          <span className="text-xs font-medium text-zinc-200">{item.name}</span>
                          <span className={`text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full ${meta.bg} ${meta.color}`}>{meta.label}</span>
                        </div>
                        <span className={`text-xs font-semibold ${meta.color}`}>{item.val}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Scanning state */}
            {scanning && !scanResult && (
              <div className="flex flex-col items-center pt-16 text-center">
                <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-500/20">
                  <Loader2 className="size-7 text-emerald-400 animate-spin" />
                </div>
                <h2 className="text-base font-semibold text-zinc-100">Scanning your Xero data…</h2>
                <p className="mt-2 text-sm text-zinc-500">Reading invoices, P&L, assets, payroll across 7 categories</p>
              </div>
            )}

            {/* Results dashboard */}
            {scanResult && (
              <ResultsPanel
                result={scanResult}
                onAction={handleSend}
                onRescan={() => { handleNewChat(); }}
              />
            )}
          </div>
        </div>

        {/* Right: chat sidebar */}
        <div className="hidden sm:flex w-80 shrink-0 flex-col border-l border-white/[0.06]">
          <div className="px-4 py-3 border-b border-white/[0.05]">
            <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Chat with Stella</p>
          </div>
          <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {chatMessages.length === 0 && (
              <p className="text-xs text-zinc-600 text-center pt-4">
                Ask Stella anything about your results, or say &quot;draft the demand letters&quot;
              </p>
            )}
            {chatMessages.map((message) => {
              const isUser = message.role === "user";
              return (
                <div key={message.id} className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
                  <div className={`flex size-6 shrink-0 items-center justify-center rounded-md ${isUser ? "bg-zinc-700/50" : "bg-emerald-500/15"}`}>
                    {isUser ? <User className="size-3 text-zinc-300" /> : <PoundSterling className="size-3 text-emerald-400" />}
                  </div>
                  <div className={`min-w-0 flex-1`}>
                    {message.parts.map((part, i) => {
                      if (part.type === "text" && (part as any).text?.trim()) {
                        return (
                          <div key={i} className={`rounded-xl px-3 py-2 text-xs ${isUser
                            ? "bg-zinc-800/80 text-zinc-100 ring-1 ring-white/[0.06] ml-2"
                            : "bg-zinc-900/80 text-zinc-300 ring-1 ring-white/[0.05]"}`}>
                            {isUser ? (part as any).text : <MessageContent text={(part as any).text} />}
                          </div>
                        );
                      }
                      if (part.type.startsWith("tool-")) {
                        return (
                          <div key={i} className="text-[10px] text-zinc-600 flex items-center gap-1 py-1 pl-1">
                            <Loader2 className="size-2.5" />
                            {(part as any).toolName?.replace(/_/g, " ")}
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
              <div className="flex gap-2">
                <div className="flex size-6 items-center justify-center rounded-md bg-emerald-500/15">
                  <PoundSterling className="size-3 text-emerald-400 animate-pulse" />
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-zinc-900/80 px-3 py-2 ring-1 ring-white/[0.05]">
                  <span className="size-1 animate-bounce rounded-full bg-zinc-500 [animation-delay:0ms]" />
                  <span className="size-1 animate-bounce rounded-full bg-zinc-500 [animation-delay:150ms]" />
                  <span className="size-1 animate-bounce rounded-full bg-zinc-500 [animation-delay:300ms]" />
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="mx-2 mb-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error.message}
              <button onClick={clearError} className="ml-2 text-red-200/60 hover:text-red-100">✕</button>
            </div>
          )}

          <div className="border-t border-white/[0.06] p-3">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend(input))}
                placeholder={xeroConnected ? "Ask Stella anything…" : "Connect Xero first…"}
                disabled={isLoading}
                className="flex-1 rounded-lg border border-white/[0.08] bg-zinc-900/80 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/40 focus:outline-none disabled:opacity-50"
              />
              {isLoading ? (
                <button onClick={stop} className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-zinc-800 text-zinc-300">
                  <Square className="size-3" />
                </button>
              ) : (
                <button onClick={() => handleSend(input)} disabled={!input.trim()}
                  className="flex size-8 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40">
                  <Send className="size-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile chat bar */}
      <div className="sm:hidden border-t border-white/[0.06] bg-[#0a0a0c]/90 p-3">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend(input))}
            placeholder="Ask Stella anything…"
            disabled={isLoading}
            className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/40 focus:outline-none disabled:opacity-50"
          />
          {isLoading ? (
            <button onClick={stop} className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-zinc-800 text-zinc-300">
              <Square className="size-4" />
            </button>
          ) : (
            <button onClick={() => handleSend(input)} disabled={!input.trim()}
              className="flex size-10 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40">
              <Send className="size-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Shell ─────────────────────────────────────────────────────────────────────

export function StellaChat() {
  const sessionId = useSessionId();
  const connectionId = useConnectionId();
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    loadMessages(`stella-${sessionId}`).then((msgs) => {
      if (!cancelled) setInitialMessages(msgs);
    });
    return () => { cancelled = true; };
  }, [sessionId]);

  if (!sessionId || !connectionId || initialMessages === null) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
          Loading Stella…
        </div>
      </div>
    );
  }

  return <StellaInner sessionId={sessionId} connectionId={connectionId} initialMessages={initialMessages} />;
}
