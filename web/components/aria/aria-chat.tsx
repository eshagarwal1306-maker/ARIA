"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  Activity, AlertCircle, ArrowRight, CheckCircle2, ChevronDown, ChevronUp,
  ExternalLink, Link2, Loader2, RotateCcw, Send, Sparkles,
  Square, TrendingUp, User, Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearChat, getLegacySessionIds, getOrCreateConnectionId,
  getOrCreateSessionId, loadMessages, saveMessages,
} from "@/lib/storage";
import { shouldResubmitForToolApproval } from "@/lib/chat-auto-send";
import { GrantJourneyPanel } from "@/components/aria/grant-journey-panel";
import { MoneyPieChart } from "@/components/aria/money-pie-chart";
import { MoneyBarChart } from "@/components/aria/money-bar-chart";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Opportunity {
  id: string; name: string; short_name: string; category: string;
  plain_english: string; estimated_gbp_value?: number;
  eligibility_notes: string[]; data_gaps: string[];
  learn_more_url?: string; application_url?: string;
  overdue_items?: OverdueItem[];
}
interface OverdueItem {
  invoice_id: string; invoice_number: string; contact_name: string;
  amount_due: number; days_overdue: number; statutory_interest: number;
  recovery_costs: number; total_claimable: number;
}
interface ScanResult {
  matched_entitlements: Opportunity[];
  total_matches: number; total_estimated_gbp: number;
}
interface GrantItem {
  id: string; name: string; description: string; category: string;
  funder: string; pool: string; difficulty: string; timing: string;
  typical_value_gbp?: number; typical_value_eur?: number; typical_value_usd?: number;
  apply_url: string; source_url: string;
  eligibility_reasons: string[]; eligibility_blockers: string[];
}
interface GrantResult {
  matched_grants: GrantItem[]; grants_matched: number;
  pools_searched: string[]; scan_date: string;
  total_potential_gbp?: number;
}
interface CashAnalysis {
  runway: { risk_level: string; runway_days_cash_only: number; total_cash_gbp: number; recommended_actions: { action: string; description: string; estimated_days_runway_gained: number }[] };
  receivables: { count: number; total_expected: number; overdue_count: number; overdue_total: number; schedule?: any[] };
  upcoming_payables: { count: number; total_due_90_days: number; schedule?: any[] };
}

// ─── Style maps ──────────────────────────────────────────────────────────────

const CAT: Record<string, { label: string; hex: string; color: string; bg: string; border: string; dot: string }> = {
  tax_relief:        { label: "Tax Relief",    hex: "#34d399", color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20", dot: "bg-emerald-400" },
  legal_entitlement: { label: "Legal Right",   hex: "#60a5fa", color: "text-blue-400",    bg: "bg-blue-500/10",    border: "border-blue-500/20",    dot: "bg-blue-400"    },
  cost_recovery:     { label: "Cost Recovery", hex: "#fbbf24", color: "text-amber-400",   bg: "bg-amber-500/10",   border: "border-amber-500/20",   dot: "bg-amber-400"   },
  hiring_grant:      { label: "Grant",         hex: "#c084fc", color: "text-purple-400",  bg: "bg-purple-500/10",  border: "border-purple-500/20",  dot: "bg-purple-400"  },
  rate_relief:       { label: "Relief",        hex: "#2dd4bf", color: "text-teal-400",    bg: "bg-teal-500/10",    border: "border-teal-500/20",    dot: "bg-teal-400"    },
  innovation_grant:  { label: "Innovation",    hex: "#818cf8", color: "text-indigo-400",  bg: "bg-indigo-500/10",  border: "border-indigo-500/20",  dot: "bg-indigo-400"  },
  government_grant:  { label: "Gov Grant",     hex: "#a78bfa", color: "text-violet-400",  bg: "bg-violet-500/10",  border: "border-violet-500/20",  dot: "bg-violet-400"  },
  government_loan:   { label: "Gov Loan",      hex: "#fb7185", color: "text-rose-400",    bg: "bg-rose-500/10",    border: "border-rose-500/20",    dot: "bg-rose-400"    },
  investment_scheme: { label: "Investment",    hex: "#f472b6", color: "text-pink-400",    bg: "bg-pink-500/10",    border: "border-pink-500/20",    dot: "bg-pink-400"    },
  international_fund:{ label: "Global Fund",  hex: "#38bdf8", color: "text-sky-400",     bg: "bg-sky-500/10",     border: "border-sky-500/20",     dot: "bg-sky-400"     },
};
const catStyle = (c: string) => CAT[c] ?? { label: c, hex: "#71717a", color: "text-zinc-400", bg: "bg-zinc-800/60", border: "border-zinc-700/50", dot: "bg-zinc-400" };

const RISK: Record<string, { color: string; hex: string; bg: string; border: string; label: string }> = {
  HEALTHY:  { hex: "#34d399", color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/25", label: "Healthy"  },
  MEDIUM:   { hex: "#fbbf24", color: "text-amber-400",   bg: "bg-amber-500/10",   border: "border-amber-500/25",  label: "Monitor"  },
  HIGH:     { hex: "#fb923c", color: "text-orange-400",  bg: "bg-orange-500/10",  border: "border-orange-500/25", label: "Act Now"  },
  CRITICAL: { hex: "#f87171", color: "text-red-400",     bg: "bg-red-500/10",     border: "border-red-500/25",    label: "Critical" },
};
const riskStyle = (r: string) => RISK[r] ?? RISK.MEDIUM;

const DIFF: Record<string, { label: string; color: string }> = {
  LOW:       { label: "Quick win",   color: "text-emerald-400" },
  MEDIUM:    { label: "2–4 weeks",   color: "text-amber-400"   },
  HIGH:      { label: "Competitive", color: "text-orange-400"  },
  VERY_HIGH: { label: "Expert help", color: "text-red-400"     },
  VARIES:    { label: "Varies",      color: "text-zinc-400"    },
};

const POOL_FLAGS: Record<string, string> = { GB: "🇬🇧", EU: "🇪🇺", US: "🇺🇸", GLOBAL: "🌍" };

const fmt = (n: number) =>
  n >= 1_000_000 ? `£${(n / 1_000_000).toFixed(1)}M`
  : n >= 1_000   ? `£${(n / 1_000).toFixed(0)}k`
  : `£${n.toFixed(0)}`;

function xeroLink(id: string) {
  return `https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=${id}`;
}

// ─── Dramatic reveal animation ────────────────────────────────────────────────

function useCountUp(target: number, duration = 2200) {
  const [val, setVal] = useState(0);
  const rafRef = useRef<number | null>(null);
  useEffect(() => {
    if (target === 0) { setVal(0); return; }
    const start = performance.now();
    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(eased * target));
      if (progress < 1) rafRef.current = requestAnimationFrame(animate);
    };
    rafRef.current = requestAnimationFrame(animate);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [target, duration]);
  return val;
}

function BigReveal({
  scan, grants, cash, onDismiss,
}: {
  scan: ScanResult | null; grants: GrantResult | null; cash: CashAnalysis | null;
  onDismiss: () => void;
}) {
  const entitlements = scan?.total_estimated_gbp ?? 0;
  // Grants: show top-3 grants max to keep number credible
  const topGrants = grants?.matched_grants?.slice(0, 3) ?? [];
  const grantTotal = topGrants.reduce((sum, g) => sum + (g.typical_value_gbp ?? 0), 0);
  const totalAR = cash?.receivables?.total_expected ?? 0;

  // Two separate counters
  const claimCounted  = useCountUp(entitlements, 2000);
  const grantCounted  = useCountUp(grantTotal,   2400);

  const [phase, setPhase] = useState<"counting" | "revealed">("counting");
  useEffect(() => {
    const t = setTimeout(() => setPhase("revealed"), 3000);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060608] overflow-hidden px-6">
      {/* Radial glow */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className="rounded-full blur-3xl transition-all duration-1500"
          style={{
            width:   phase === "revealed" ? "700px" : "100px",
            height:  phase === "revealed" ? "700px" : "100px",
            opacity: phase === "revealed" ? 0.15 : 0.05,
            background: "radial-gradient(circle, #7c3aed 0%, #3b0764 60%, transparent 100%)",
          }}
        />
      </div>

      <p className="text-[11px] font-bold uppercase tracking-widest text-violet-400/50 mb-8">
        Aria has finished scanning {scan ? "your business" : "…"}
      </p>

      {/* Two number columns */}
      <div className={`flex flex-col sm:flex-row items-center gap-6 sm:gap-16 transition-all duration-700 ${phase === "revealed" ? "scale-100" : "scale-95"}`}>
        {/* CLAIM column */}
        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400/70 mb-1">Yours to claim</p>
          <p
            className="font-extrabold tabular-nums tracking-tight text-white"
            style={{
              fontSize: "clamp(3rem, 10vw, 6rem)",
              textShadow: phase === "revealed" ? "0 0 60px rgba(52,211,153,0.5)" : "none",
              transition: "text-shadow 0.8s ease",
            }}
          >
            {fmt(claimCounted)}
          </p>
          <p className="text-xs text-zinc-600 mt-1">HMRC entitlements &amp; tax reliefs</p>
          {phase === "revealed" && scan && (
            <div className="mt-2 flex flex-wrap justify-center gap-1 animate-fadeIn">
              {scan.matched_entitlements.slice(0, 3).map(e => (
                <span key={e.id} className="rounded-full bg-emerald-500/10 border border-emerald-500/15 px-2 py-0.5 text-[9px] text-emerald-400">
                  {e.short_name}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="hidden sm:block h-20 w-px bg-white/[0.06]" />
        <div className="sm:hidden h-px w-20 bg-white/[0.06]" />

        {/* APPLY column */}
        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-violet-400/70 mb-1">Available to apply for</p>
          <p
            className="font-extrabold tabular-nums tracking-tight text-white"
            style={{
              fontSize: "clamp(3rem, 10vw, 6rem)",
              textShadow: phase === "revealed" ? "0 0 60px rgba(124,58,237,0.45)" : "none",
              transition: "text-shadow 0.8s ease",
            }}
          >
            {fmt(grantCounted)}
          </p>
          <p className="text-xs text-zinc-600 mt-1">Grants you qualify for right now</p>
          {phase === "revealed" && grants && (
            <div className="mt-2 flex flex-wrap justify-center gap-1 animate-fadeIn">
              {topGrants.map(g => (
                <span key={g.id} className="rounded-full bg-violet-500/10 border border-violet-500/15 px-2 py-0.5 text-[9px] text-violet-400">
                  {g.name.split("—")[0].trim().slice(0, 20)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* AR note */}
      {phase === "revealed" && totalAR > 0 && (
        <p className="mt-5 text-xs text-zinc-600 animate-fadeIn">
          + {fmt(totalAR)} in outstanding invoices to chase
        </p>
      )}

      {phase === "revealed" && (
        <button
          onClick={onDismiss}
          className="mt-10 inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-8 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-500/30 hover:bg-violet-500 transition-all hover:scale-105 active:scale-95 animate-fadeIn"
        >
          <Sparkles className="size-4" /> See the full breakdown
        </button>
      )}
    </div>
  );
}

// ─── Scan steps overlay ───────────────────────────────────────────────────────

const STEP_META = [
  { tool: "profile",      label: "Reading Xero — P&L, invoices, assets, payroll" },
  { tool: "entitlements", label: "Scanning HMRC entitlements & statutory rights" },
  { tool: "grants",       label: "Searching UK, EU & global grant databases" },
  { tool: "cash",         label: "Calculating cash runway & risk level" },
];

function ScanOverlay({ steps, companyName }: {
  steps: { tool: string; label: string; status: "pending" | "running" | "done" | "error"; cached: boolean }[];
  companyName?: string;
}) {
  const done = steps.filter(s => s.status === "done").length;
  const pct = Math.round((done / steps.length) * 100);
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#07070a]/95 backdrop-blur-xl">
      <div className="w-full max-w-sm px-6">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-violet-500/20 ring-1 ring-violet-500/30">
            <Sparkles className="size-5 text-violet-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">Aria is investigating</p>
            <p className="text-xs text-zinc-500">{companyName ?? "your business"}</p>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mb-5 h-1 w-full rounded-full bg-zinc-800">
          <div className="h-full rounded-full bg-violet-500 transition-all duration-700" style={{ width: `${pct}%` }} />
        </div>

        {/* Steps */}
        <div className="space-y-3">
          {steps.map((step, i) => {
            const isDone = step.status === "done";
            const isRunning = step.status === "running" || (!isDone && i === steps.findIndex(s => s.status !== "done"));
            return (
              <div key={step.tool} className="flex items-center gap-3">
                <div className="shrink-0">
                  {isDone    && <CheckCircle2 className="size-4 text-emerald-400" />}
                  {!isDone && isRunning && <Loader2 className="size-4 text-violet-400 animate-spin" />}
                  {!isDone && !isRunning && <div className="size-4 rounded-full border border-zinc-700" />}
                </div>
                <p className={`text-xs leading-snug ${isDone ? "text-zinc-600" : isRunning ? "text-white font-medium" : "text-zinc-700"}`}>
                  {step.label}
                  {isDone && step.cached && <span className="ml-1.5 text-[9px] text-zinc-600 italic">cached</span>}
                </p>
              </div>
            );
          })}
        </div>

        <p className="mt-5 text-[10px] text-zinc-700 text-center">0 LLM tokens used · direct Xero pipeline</p>
      </div>
    </div>
  );
}

// ─── Cards ────────────────────────────────────────────────────────────────────

function EntitlementCard({ opp, onAction }: { opp: Opportunity; onAction: (msg: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const m = catStyle(opp.category);
  return (
    <div className={`rounded-xl border ${m.border} bg-zinc-900/50 overflow-hidden`}>
      <div className="px-4 py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${m.bg} ${m.color} border ${m.border}`}>
              {m.label}
            </span>
            <p className="text-sm font-semibold text-zinc-100 mt-1.5">{opp.name}</p>
            <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">{opp.plain_english}</p>
          </div>
          {opp.estimated_gbp_value != null && (
            <div className="shrink-0 text-right pl-2">
              <p className="text-xl font-bold text-white">{fmt(opp.estimated_gbp_value)}</p>
              <p className="text-[9px] text-zinc-600 uppercase tracking-wide">confirmed</p>
            </div>
          )}
        </div>

        {opp.overdue_items && opp.overdue_items.length > 0 && (
          <div className="mt-3 rounded-lg overflow-hidden border border-blue-500/10">
            <table className="w-full text-xs">
              <thead className="bg-blue-500/5">
                <tr className="text-zinc-600">
                  <th className="text-left px-3 py-1.5 font-medium">Invoice</th>
                  <th className="text-left px-3 py-1.5 font-medium">Client</th>
                  <th className="text-right px-3 py-1.5 font-medium">Overdue</th>
                  <th className="text-right px-3 py-1.5 font-medium">Claimable</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {opp.overdue_items.map(item => (
                  <tr key={item.invoice_id} className="border-t border-white/[0.03]">
                    <td className="px-3 py-2 text-zinc-300 font-mono text-[11px]">{item.invoice_number}</td>
                    <td className="px-3 py-2 text-zinc-400 max-w-[90px] truncate text-[11px]">{item.contact_name}</td>
                    <td className="px-3 py-2 text-right text-amber-400">{item.days_overdue}d</td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-400">{fmt(item.total_claimable)}</td>
                    <td className="px-2 py-2 text-right">
                      <a href={xeroLink(item.invoice_id)} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[10px] text-blue-400 hover:text-blue-300">
                        <ExternalLink className="size-2.5" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <button onClick={() => onAction(
            opp.category === "legal_entitlement"
              ? "Draft statutory demand letters for all overdue invoices"
              : `Generate prefill and next steps for ${opp.name}`
          )} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white ${m.bg} border ${m.border} hover:opacity-90`}>
            <Zap className="size-3" />
            {opp.category === "legal_entitlement" ? "Draft demand letters" : "How to claim"}
          </button>
          {opp.application_url && (
            <a href={opp.application_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-300 border border-zinc-800 rounded-lg px-2.5 py-1.5">
              Apply <ExternalLink className="size-3" />
            </a>
          )}
          {opp.learn_more_url && (
            <a href={opp.learn_more_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-400">
              GOV.UK <ExternalLink className="size-3" />
            </a>
          )}
          <button onClick={() => setExpanded(!expanded)} className="ml-auto text-zinc-700 hover:text-zinc-500">
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>
      {expanded && (
        <div className="border-t border-white/[0.04] px-4 pb-3 pt-2.5 space-y-1">
          {opp.eligibility_notes.map((n, i) => (
            <p key={i} className="text-xs text-zinc-500 flex items-start gap-2">
              <span className={`mt-1 size-1.5 rounded-full shrink-0 ${m.dot}`} /> {n}
            </p>
          ))}
          {opp.data_gaps.length > 0 && (
            <p className="text-xs text-amber-600/70 flex items-start gap-1.5 mt-1.5">
              <AlertCircle className="size-3 shrink-0 mt-0.5" />
              Not in Xero: {opp.data_gaps.join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function GrantCard({ grant, connectionId, onAction, onStartJourney }: {
  grant: GrantItem; connectionId: string;
  onAction: (msg: string) => void;
  onStartJourney: (id: string, name: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const m = catStyle(grant.category);
  const d = DIFF[grant.difficulty] ?? DIFF.MEDIUM;
  const typicalVal = grant.typical_value_gbp ?? grant.typical_value_eur ?? grant.typical_value_usd;

  // Deduplicate URLs — apply_url might equal source_url
  const applyUrl = grant.apply_url && grant.apply_url !== "#" ? grant.apply_url : null;
  const sourceUrl = grant.source_url && grant.source_url !== "#" && grant.source_url !== applyUrl ? grant.source_url : null;

  return (
    <div className={`rounded-xl border ${m.border} bg-zinc-900/50 overflow-hidden`}>
      <div className="px-4 py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${m.bg} ${m.color} border ${m.border}`}>
                {m.label}
              </span>
              <span className={`text-[9px] font-semibold ${d.color}`}>{d.label}</span>
              <span className="text-[9px] text-zinc-600">{POOL_FLAGS[grant.pool] ?? ""} {grant.funder}</span>
            </div>
            <p className="text-sm font-semibold text-zinc-100">{grant.name}</p>
            <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">{grant.description}</p>
            <p className="text-[10px] text-zinc-600 mt-1">{grant.timing}</p>
          </div>
          {typicalVal && (
            <div className="shrink-0 text-right pl-2">
              <p className="text-lg font-bold text-white">{fmt(typicalVal)}</p>
              <p className="text-[9px] text-zinc-600 uppercase tracking-wide">typical</p>
            </div>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <button onClick={() => onStartJourney(grant.id, grant.name)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 transition-colors border border-violet-500/40">
            <Sparkles className="size-3" /> Start application
          </button>
          {applyUrl && (
            <a href={applyUrl} target="_blank" rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${m.color} border ${m.border} hover:opacity-90`}>
              <Zap className="size-3" /> Apply directly
            </a>
          )}
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-400 transition-colors">
              Learn more <ExternalLink className="size-3" />
            </a>
          )}
          <button onClick={() => setExpanded(!expanded)} className="ml-auto text-zinc-700 hover:text-zinc-500">
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>
      {expanded && (
        <div className="border-t border-white/[0.04] px-4 pb-3 pt-2.5 space-y-1.5">
          {grant.eligibility_reasons.map((r, i) => (
            <p key={i} className="text-xs text-zinc-500 flex items-start gap-2">
              <span className={`mt-1 size-1.5 rounded-full shrink-0 ${m.dot}`} /> {r}
            </p>
          ))}
          {grant.eligibility_blockers.length > 0 && (
            <p className="text-xs text-amber-600/70 flex items-start gap-1.5 mt-1">
              <AlertCircle className="size-3 shrink-0 mt-0.5" />
              Check: {grant.eligibility_blockers.join("; ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function CashCard({ cash, onAction }: { cash: CashAnalysis; onAction: (msg: string) => void }) {
  const r = riskStyle(cash.runway?.risk_level ?? "MEDIUM");
  const days = cash.runway?.runway_days_cash_only ?? 0;
  // Pulse returns bank.total_cash_gbp; fall back to runway.total_cash_gbp for compat
  const cashInBank = (cash as any).bank?.total_cash_gbp ?? cash.runway?.total_cash_gbp ?? 0;
  const overdueTotal = cash.receivables?.overdue_total ?? 0;
  const totalAR = cash.receivables?.total_expected ?? 0;
  const overduePct = totalAR > 0 ? Math.round((overdueTotal / totalAR) * 100) : 0;
  const bills90d = cash.upcoming_payables?.total_due_90_days ?? 0;
  const actions = cash.runway?.recommended_actions ?? [];

  return (
    <div className={`rounded-xl border ${r.border} ${r.bg}`}>
      <div className="px-4 py-3.5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Activity className={`size-4 ${r.color}`} />
            <p className="text-sm font-semibold text-zinc-100">Cash Position</p>
            <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${r.bg} ${r.color} border ${r.border}`}>
              {r.label}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-3 mb-3">
          {[
            { label: "Runway",      val: days === 999 ? "∞" : days === 0 ? "0d" : `${days}d`, sub: "cash only",       color: r.color        },
            { label: "In bank",     val: fmt(cashInBank),  sub: "confirmed",       color: "text-white"   },
            { label: "Total AR",    val: fmt(totalAR),     sub: `${cash.receivables?.count ?? 0} inv`,  color: "text-emerald-400" },
            { label: "Bills 90d",   val: fmt(bills90d),    sub: "due soon",        color: "text-amber-400" },
          ].map(item => (
            <div key={item.label}>
              <p className="text-[9px] text-zinc-600 uppercase tracking-wide mb-0.5">{item.label}</p>
              <p className={`text-xl font-bold ${item.color}`}>{item.val}</p>
              <p className="text-[9px] text-zinc-600">{item.sub}</p>
            </div>
          ))}
        </div>

        {/* AR schedule preview */}
        {cash.receivables?.schedule && cash.receivables.schedule.length > 0 && (
          <div className="mb-3 rounded-lg border border-white/[0.04] overflow-hidden">
            <div className="bg-zinc-900/60 px-3 py-1.5 flex items-center justify-between">
              <p className="text-[9px] font-bold uppercase tracking-wide text-zinc-600">Outstanding invoices</p>
              <p className="text-[9px] text-zinc-600">{fmt(totalAR)} total</p>
            </div>
            <div className="divide-y divide-white/[0.03]">
              {(cash.receivables.schedule as any[]).slice(0, 5).map((inv: any, i: number) => (
                <div key={i} className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[11px] text-zinc-400 truncate max-w-[120px]">{inv.client ?? inv.contact_name}</span>
                  <div className="flex items-center gap-3">
                    <span className={`text-[11px] ${inv.overdue ? "text-red-400" : "text-zinc-500"}`}>
                      {inv.overdue ? `${inv.days_overdue}d overdue` : `due ${inv.due_date}`}
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-400">{fmt(inv.amount_due)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Bills schedule preview */}
        {(cash as any).upcoming_payables?.schedule && (cash as any).upcoming_payables.schedule.length > 0 && (
          <div className="mb-3 rounded-lg border border-white/[0.04] overflow-hidden">
            <div className="bg-zinc-900/60 px-3 py-1.5 flex items-center justify-between">
              <p className="text-[9px] font-bold uppercase tracking-wide text-zinc-600">Upcoming bills</p>
              <p className="text-[9px] text-zinc-600">{fmt(bills90d)} in 90 days</p>
            </div>
            <div className="divide-y divide-white/[0.03]">
              {(cash as any).upcoming_payables.schedule.slice(0, 4).map((b: any, i: number) => (
                <div key={i} className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[11px] text-zinc-400 truncate max-w-[140px]">{b.supplier}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-zinc-500">{b.due_date}</span>
                    <span className="text-[11px] font-semibold text-amber-400">{fmt(b.amount_due)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {actions.slice(0, 2).map((action: any, i: number) => (
          <button key={i} onClick={() => onAction(
            action.action === "chase_overdue_invoices"  ? "Draft invoice chase emails for all overdue invoices" :
            action.action === "defer_supplier_payments" ? "Draft supplier payment deferral request emails" :
            action.action === "invoice_finance"         ? "Explain invoice finance options for my cash position" :
            "Match emergency funding options for my cash position"
          )} className="w-full flex items-center justify-between rounded-lg border border-white/[0.06] bg-zinc-900/40 px-3 py-2 text-xs hover:border-white/10 transition-colors text-left mb-1.5">
            <span className="text-zinc-300">{action.description}</span>
            <div className="flex items-center gap-2 shrink-0 ml-2">
              {action.estimated_days_runway_gained > 0 && (
                <span className="text-emerald-400 font-medium">+{action.estimated_days_runway_gained}d</span>
              )}
              <ArrowRight className="size-3 text-zinc-600" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Charts strip ─────────────────────────────────────────────────────────────

function ChartsStrip({ scan, grants, cash }: { scan: ScanResult | null; grants: GrantResult | null; cash: CashAnalysis | null }) {
  const cashInBank = (cash as any)?.bank?.total_cash_gbp ?? cash?.runway?.total_cash_gbp ?? 0;
  const totalAR    = cash?.receivables?.total_expected ?? 0;
  const bills90d   = cash?.upcoming_payables?.total_due_90_days ?? 0;

  const pieData = [
    ...(scan?.matched_entitlements ?? [])
      .filter(o => o.estimated_gbp_value && o.estimated_gbp_value > 0)
      .map(o => ({ name: o.short_name, value: o.estimated_gbp_value!, fill: catStyle(o.category).hex })),
    ...(grants?.matched_grants ?? []).filter(g => g.typical_value_gbp).slice(0, 4)
      .map(g => ({ name: g.name.split("—")[0].trim().slice(0, 18), value: g.typical_value_gbp!, fill: catStyle(g.category).hex })),
  ];
  const barData = [
    cashInBank > 0 ? { name: "Cash",         value: cashInBank, fill: "#818cf8" } : null,
    totalAR    > 0 ? { name: "Total AR",      value: totalAR,    fill: "#34d399" } : null,
    scan?.total_estimated_gbp ? { name: "Entitlements", value: scan.total_estimated_gbp, fill: "#a78bfa" } : null,
    bills90d   > 0 ? { name: "Bills 90d",     value: bills90d,   fill: "#f87171" } : null,
  ].filter(Boolean) as { name: string; value: number; fill: string }[];

  if (!pieData.length && !barData.length) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {pieData.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-zinc-900/60 p-4">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">Money to claim</p>
          <MoneyPieChart data={pieData} />
        </div>
      )}
      {barData.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-zinc-900/60 p-4">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">Financial snapshot</p>
          <MoneyBarChart data={barData} />
        </div>
      )}
    </div>
  );
}

// ─── Scan state hook ──────────────────────────────────────────────────────────

interface ScanState {
  profile: any | null; entitlements: ScanResult | null;
  grants: GrantResult | null; cash: CashAnalysis | null;
  steps: { tool: string; label: string; status: "pending" | "running" | "done" | "error"; cached: boolean }[];
  scanning: boolean; cacheAge: number | null; fromCache: boolean;
}

function useScan(connectionId: string, sessionId: string) {
  const [state, setState] = useState<ScanState>({
    profile: null, entitlements: null, grants: null, cash: null,
    steps: STEP_META.map(s => ({ ...s, status: "pending", cached: false })),
    scanning: false, cacheAge: null, fromCache: false,
  });
  // Stable ref prevents runScan from changing identity when state updates
  const runningRef = useRef(false);

  const runScan = useCallback(async (forceRefresh = false) => {
    if (runningRef.current && !forceRefresh) return;
    runningRef.current = true;
    setState(s => ({
      ...s, scanning: true, fromCache: false,
      steps: STEP_META.map(s => ({ ...s, status: "pending", cached: false })),
      ...(forceRefresh ? { profile: null, entitlements: null, grants: null, cash: null } : {}),
    }));
    try {
      const res = await fetch("/api/aria/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id: connectionId, session_id: sessionId, force_refresh: forceRefresh }),
      });
      if (!res.ok || !res.body) { setState(s => ({ ...s, scanning: false })); runningRef.current = false; return; }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            if (event.step === "cache_hit") {
              setState(s => ({
                ...s, scanning: false, fromCache: true, cacheAge: event.cache_age_minutes,
                profile: event.data?.profile ?? s.profile,
                entitlements: event.data?.entitlements ?? s.entitlements,
                grants: event.data?.grants ?? s.grants,
                cash: event.data?.cash ?? s.cash,
              }));
            } else if (event.step === "complete") {
              setState(s => ({
                ...s, scanning: false,
                profile: event.data?.profile ?? s.profile,
                entitlements: event.data?.entitlements ?? s.entitlements,
                grants: event.data?.grants ?? s.grants,
                cash: event.data?.cash ?? s.cash,
              }));
            } else if (event.step && event.status) {
              setState(s => ({
                ...s,
                cacheAge: event.status === "done" ? event.cache_age_minutes ?? s.cacheAge : s.cacheAge,
                ...(event.status === "done" ? {
                  profile:      event.step === "profile"      ? (event.data ?? s.profile)                        : s.profile,
                  entitlements: event.step === "entitlements" ? (event.data ?? s.entitlements)                    : s.entitlements,
                  grants:       event.step === "grants"       ? (event.data ?? s.grants)                          : s.grants,
                  cash:         event.step === "cash"         ? (event.data?.cash_analysis ?? event.data ?? s.cash): s.cash,
                } : {}),
                steps: s.steps.map(st =>
                  st.tool === event.step ? { ...st, status: event.status, cached: event.cached ?? false } : st
                ),
              }));
            }
          } catch (_e) {}
        }
      }
    } catch (_e) {
      setState(s => ({ ...s, scanning: false }));
    } finally {
      runningRef.current = false;
    }
  }, [connectionId, sessionId]); // stable — connectionId and sessionId don't change

  // Load cache status on mount only
  useEffect(() => {
    fetch(`/api/aria/scan?connection_id=${encodeURIComponent(connectionId)}`)
      .then(r => r.json())
      .then(data => { if (data.full_cache) setState(s => ({ ...s, cacheAge: data.age_minutes })); })
      .catch(() => {});
  }, [connectionId]); // runs once per connectionId

  return { ...state, runScan };
}

// ─── Dashboard tabs ───────────────────────────────────────────────────────────

type DashTab = "overview" | "grants" | "entitlements" | "cash";

// ─── Main inner component ─────────────────────────────────────────────────────

function AriaInner({ sessionId, connectionId, initialMessages }: {
  sessionId: string; connectionId: string; initialMessages: UIMessage[];
}) {
  const [input, setInput] = useState("");
  const [xeroConnected, setXeroConnected] = useState(false);
  // Use a ref to guard the one-time auto-scan, never store in state to avoid loops
  const didAutoScanRef = useRef(false);
  const [showReveal, setShowReveal] = useState(false);
  const [revealDismissed, setRevealDismissed] = useState(false);
  const [activeTab, setActiveTab] = useState<DashTab>("overview");
  const [openJourney, setOpenJourney] = useState<{ id: string; name: string } | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const { profile, entitlements: scan, grants, cash, steps, scanning, cacheAge, fromCache, runScan } =
    useScan(connectionId, sessionId);

  const hasResults = !!(scan || grants || cash);
  const companyName = profile?.organisation?.name as string | undefined;

  // Show reveal when scan completes for the first time
  const prevScanningRef = useRef(false);
  useEffect(() => {
    if (prevScanningRef.current && !scanning && hasResults && !revealDismissed) {
      setShowReveal(true);
    }
    prevScanningRef.current = scanning;
  }, [scanning, hasResults, revealDismissed]);

  const legacyIds = useMemo(() => getLegacySessionIds(connectionId, sessionId), [connectionId, sessionId]);
  const transport = useMemo(() => new DefaultChatTransport({
    api: "/api/aria/chat",
    body: { session_id: sessionId, connection_id: connectionId, legacy_session_ids: legacyIds },
  }), [sessionId, connectionId, legacyIds]);

  const { messages, sendMessage, status, error, stop, clearError } = useChat({
    id: `aria-${sessionId}`,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: shouldResubmitForToolApproval,
    onFinish: ({ messages: next, isError }) => {
      if (!isError) clearError();
      void saveMessages(`aria-${sessionId}`, next);
    },
  });

  const isChatLoading = status === "submitted" || status === "streaming";
  const isLoading = scanning || isChatLoading;

  useEffect(() => {
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  // One-time Xero check + auto-scan — stable, no state in deps
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const legacy = getLegacySessionIds(connectionId, sessionId);
      const params = new URLSearchParams({ connection_id: connectionId, legacy_session_ids: legacy.join(",") });
      const res = await fetch(`/api/xero/status?${params}`);
      const connected = Boolean((await res.json()).connected);
      if (cancelled) return;
      setXeroConnected(connected);
      if (connected && !didAutoScanRef.current) {
        didAutoScanRef.current = true;
        setTimeout(() => runScan(false), 600);
      }
    };
    check().catch(() => {});
    if (window.location.search.includes("xero=connected")) {
      window.history.replaceState({}, "", "/aria");
    }
    return () => { cancelled = true; };
  }, []); // intentionally empty — runs once on mount only, connectionId/sessionId stable from parent

  const handleSend = useCallback((text: string) => {
    if (!text.trim() || isChatLoading) return;
    sendMessage({ text });
    setInput("");
  }, [isChatLoading, sendMessage]);

  const handleNewScan = useCallback(() => {
    setRevealDismissed(false);
    setShowReveal(false);
    runScan(true);
  }, [runScan]);

  const chatMessages = messages.filter(m =>
    m.parts.some(p => p.type === "text" && (p as any).text?.trim())
  );

  // Tab counts
  const grantCount = grants?.grants_matched ?? 0;
  const entitlementCount = scan?.total_matches ?? 0;

  const tabs: { id: DashTab; label: string; count?: number }[] = [
    { id: "overview",     label: "Overview" },
    { id: "grants",       label: "Grants",       count: grantCount       },
    { id: "entitlements", label: "Entitlements",  count: entitlementCount },
    { id: "cash",         label: "Cash defence"  },
  ];

  // ── Totals for banner ──
  const entitlementTotal = scan?.total_estimated_gbp ?? 0;
  const topGrants = grants?.matched_grants?.slice(0, 3) ?? [];
  const grantTotal = topGrants.reduce((s, g) => s + (g.typical_value_gbp ?? 0), 0);
  const cashInBank = (cash as any)?.bank?.total_cash_gbp ?? cash?.runway?.total_cash_gbp ?? 0;
  const totalAR = cash?.receivables?.total_expected ?? 0;
  const bills90d = cash?.upcoming_payables?.total_due_90_days ?? 0;

  return (
    <>
      {/* Scanning overlay (only while scan is running, before first result) */}
      {scanning && !hasResults && (
        <ScanOverlay steps={steps} companyName={companyName} />
      )}

      {/* Big reveal */}
      {showReveal && hasResults && !revealDismissed && (
        <BigReveal
          scan={scan} grants={grants} cash={cash}
          onDismiss={() => { setShowReveal(false); setRevealDismissed(true); }}
        />
      )}

      <div className="flex h-full min-h-0 flex-1 flex-col">
        {/* Header */}
        <header className="shrink-0 border-b border-white/[0.06] bg-[#0a0a0c]/90 backdrop-blur-md px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-5xl items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/30 to-blue-600/20 ring-1 ring-violet-500/30">
              <Sparkles className="size-4 text-violet-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-white">Aria</h1>
                {companyName && <span className="text-xs text-zinc-600">— {companyName}</span>}
                <span className="text-[9px] font-semibold uppercase tracking-wider text-violet-400/70 border border-violet-500/20 bg-violet-500/10 px-1.5 py-0.5 rounded-full">
                  Financial Intelligence
                </span>
              </div>
              <p className="text-xs text-zinc-500">4-step CFO scan · HMRC · UK/EU/Global grants · Cash runway</p>
            </div>
            <div className="flex items-center gap-2">
              {xeroConnected ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="size-3" /> Xero live
                </span>
              ) : (
                <a href={`/api/xero/connect?connection_id=${connectionId}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-300 hover:bg-violet-500/20 transition-colors">
                  <Link2 className="size-3" /> Connect Xero
                </a>
              )}
              {hasResults && (
                <button onClick={handleNewScan} disabled={isLoading}
                  title={fromCache && cacheAge !== null ? `Cached ${cacheAge}m ago — click to refresh` : "Run fresh scan"}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-300 disabled:opacity-40 transition-colors">
                  <RotateCcw className={`size-4 ${scanning ? "animate-spin" : ""}`} />
                </button>
              )}
              {fromCache && cacheAge !== null && (
                <span className="text-[9px] text-zinc-600 border border-zinc-800 rounded-full px-2 py-0.5">
                  cached {cacheAge}m ago
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Body */}
        <div className="flex flex-1 min-h-0 overflow-hidden">

          {/* Dashboard */}
          <div className="flex-1 overflow-y-auto">

            {/* Not connected landing */}
            {!xeroConnected && !hasResults && (
              <div className="flex flex-col items-center px-6 pt-16 pb-10 text-center">
                <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-blue-600/10 ring-1 ring-violet-500/20">
                  <Sparkles className="size-8 text-violet-400" />
                </div>
                <h2 className="text-2xl font-bold text-white">Meet Aria.</h2>
                <p className="mt-2 text-sm text-zinc-400 max-w-sm leading-relaxed">
                  Your forensic CFO. Connect Xero and Aria runs a 4-step investigation across HMRC entitlements,
                  global grants, and your exact cash position — all from live Xero data.
                </p>
                <a href={`/api/xero/connect?connection_id=${connectionId}`}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white hover:bg-violet-500 transition-colors shadow-lg shadow-violet-500/20">
                  <Link2 className="size-4" /> Connect Xero — Aria scans instantly
                </a>
              </div>
            )}

            {/* Scanning in-progress (with results already from prev run) */}
            {scanning && hasResults && (
              <div className="mx-auto max-w-2xl px-4 sm:px-6 pt-4">
                <div className="rounded-xl border border-violet-500/15 bg-violet-500/5 p-4 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-violet-400/80 flex items-center gap-1.5">
                    <Loader2 className="size-3 animate-spin" /> Refreshing scan…
                  </p>
                  {steps.map((step, i) => {
                    const isDone = step.status === "done";
                    const isRunning = !isDone && i === steps.findIndex(s => s.status !== "done");
                    return (
                      <div key={step.tool} className="flex items-center gap-3">
                        <div className="shrink-0">
                          {isDone    && <CheckCircle2 className="size-3.5 text-emerald-400" />}
                          {!isDone && isRunning && <Loader2 className="size-3.5 text-violet-400 animate-spin" />}
                          {!isDone && !isRunning && <div className="size-3.5 rounded-full border border-zinc-700" />}
                        </div>
                        <p className={`text-xs ${isDone ? "text-zinc-600" : isRunning ? "text-zinc-100 font-medium" : "text-zinc-700"}`}>
                          {step.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Results */}
            {hasResults && !scanning && (
              <div className="mx-auto max-w-2xl px-4 sm:px-6">
                {/* Two-column banner: claim vs apply */}
                <div className="mt-4 mb-3 grid grid-cols-2 gap-3">
                  {/* Yours to claim */}
                  <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-900/20 to-emerald-900/5 px-4 py-4">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-emerald-400/70 mb-1">Yours to claim</p>
                    <p className="text-3xl font-extrabold text-white tracking-tight">{fmt(entitlementTotal)}</p>
                    <p className="text-[10px] text-zinc-500 mt-1.5">
                      {scan ? `${scan.total_matches} HMRC & statutory entitlement${scan.total_matches !== 1 ? "s" : ""}` : "entitlements"}
                    </p>
                    <p className="text-[9px] text-emerald-400/60 mt-1">✓ Confirmed from your Xero data</p>
                  </div>
                  {/* Available to apply for */}
                  <div className="rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-900/20 to-violet-900/5 px-4 py-4">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-violet-400/70 mb-1">Available to apply for</p>
                    <p className="text-3xl font-extrabold text-white tracking-tight">{fmt(grantTotal)}</p>
                    <p className="text-[10px] text-zinc-500 mt-1.5">
                      {grants ? `${topGrants.length} grant${topGrants.length !== 1 ? "s" : ""} you qualify for` : "grants"}
                    </p>
                    <p className="text-[9px] text-violet-400/60 mt-1">Applications available now</p>
                  </div>
                </div>
                {/* AR chase note */}
                {totalAR > 0 && (
                  <div className="mb-3 rounded-xl border border-amber-500/15 bg-amber-500/5 px-4 py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-zinc-200">Outstanding invoices to chase</p>
                      <p className="text-[10px] text-zinc-600 mt-0.5">{cash?.receivables?.count ?? 0} invoices · ask Aria to draft chase emails</p>
                    </div>
                    <p className="text-xl font-bold text-amber-400 shrink-0">{fmt(totalAR)}</p>
                  </div>
                )}

                {/* Tabs */}
                <div className="flex border-b border-white/[0.05] mb-4">
                  {tabs.map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                      className={`mr-5 py-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5
                        ${activeTab === tab.id ? "border-violet-500 text-violet-400" : "border-transparent text-zinc-600 hover:text-zinc-400"}`}>
                      {tab.label}
                      {tab.count !== undefined && tab.count > 0 && (
                        <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold
                          ${activeTab === tab.id ? "bg-violet-500/20 text-violet-400" : "bg-zinc-800 text-zinc-500"}`}>
                          {tab.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {/* Tab content */}
                <div className="pb-6 space-y-4">
                  {activeTab === "overview" && (
                    <>
                      <ChartsStrip scan={scan} grants={grants} cash={cash} />
                      {cash && <CashCard cash={cash} onAction={handleSend} />}
                      {scan && scan.matched_entitlements.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-2">Top entitlements</p>
                          <div className="space-y-2">
                            {scan.matched_entitlements.slice(0, 2).map(opp => (
                              <EntitlementCard key={opp.id} opp={opp} onAction={handleSend} />
                            ))}
                            {entitlementCount > 2 && (
                              <button onClick={() => setActiveTab("entitlements")} className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1">
                                View all {entitlementCount} entitlements <ArrowRight className="size-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {grants && grants.matched_grants.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 mb-2">Top grants</p>
                          <div className="space-y-2">
                            {grants.matched_grants.slice(0, 2).map(g => (
                              <GrantCard key={g.id} grant={g} connectionId={connectionId}
                                onAction={handleSend}
                                onStartJourney={(id, name) => setOpenJourney({ id, name })} />
                            ))}
                            {grantCount > 2 && (
                              <button onClick={() => setActiveTab("grants")} className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1">
                                View all {grantCount} grants <ArrowRight className="size-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {activeTab === "grants" && (
                    <>
                      {grants && grants.matched_grants.length > 0 ? (
                        <>
                          <p className="text-xs text-zinc-600 -mt-1 mb-1">
                            {grants.grants_matched} grants found · searched {grants.pools_searched.map(p => POOL_FLAGS[p] ?? p).join(" ")} · {grants.scan_date}
                          </p>
                          <div className="space-y-3">
                            {grants.matched_grants.map(g => (
                              <GrantCard key={g.id} grant={g} connectionId={connectionId}
                                onAction={handleSend}
                                onStartJourney={(id, name) => setOpenJourney({ id, name })} />
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-zinc-600 text-center py-8">No grants found yet — run a scan to check.</p>
                      )}
                    </>
                  )}

                  {activeTab === "entitlements" && (
                    <>
                      {scan && scan.matched_entitlements.length > 0 ? (
                        <>
                          <p className="text-xs text-zinc-600 -mt-1 mb-1">
                            {scan.total_matches} HMRC & statutory entitlements · {fmt(scan.total_estimated_gbp)} total confirmed
                          </p>
                          <div className="space-y-3">
                            {scan.matched_entitlements.map(opp => (
                              <EntitlementCard key={opp.id} opp={opp} onAction={handleSend} />
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-zinc-600 text-center py-8">No entitlements found yet — run a scan to check.</p>
                      )}
                    </>
                  )}

                  {activeTab === "cash" && (
                    <>
                      {cash ? (
                        <>
                          <CashCard cash={cash} onAction={handleSend} />
                          <ChartsStrip scan={null} grants={null} cash={cash} />
                        </>
                      ) : (
                        <p className="text-sm text-zinc-600 text-center py-8">No cash analysis yet — run a scan to check.</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Chat sidebar */}
          <div className="hidden sm:flex w-72 lg:w-80 shrink-0 flex-col border-l border-white/[0.06] bg-[#09090b]">
            <div className="px-4 py-3 border-b border-white/[0.04]">
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-600">Ask Aria</p>
              <p className="text-[10px] text-zinc-700 mt-0.5">Follow-up questions · actions · drafts</p>
            </div>

            <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
              {chatMessages.length === 0 && (
                <div className="py-6 text-center">
                  <Sparkles className="size-5 text-zinc-700 mx-auto mb-2" />
                  <p className="text-[11px] text-zinc-700 leading-relaxed">
                    Ask Aria anything about your scan results.
                    She can draft letters, explain findings, or take actions.
                  </p>
                </div>
              )}
              {chatMessages.map(m => {
                const textPart = m.parts.find(p => p.type === "text") as any;
                const text = textPart?.text ?? "";
                if (!text.trim()) return null;
                return (
                  <div key={m.id} className={`flex gap-2 ${m.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                    <div className={`flex size-5 shrink-0 items-center justify-center rounded-full mt-0.5
                      ${m.role === "user" ? "bg-violet-500/20" : "bg-zinc-800"}`}>
                      {m.role === "user"
                        ? <User className="size-2.5 text-violet-400" />
                        : <Sparkles className="size-2.5 text-zinc-400" />}
                    </div>
                    <div className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed
                      ${m.role === "user" ? "bg-violet-500/15 text-violet-100" : "bg-zinc-800/60 text-zinc-300"}`}>
                      {text}
                    </div>
                  </div>
                );
              })}
              {isChatLoading && (
                <div className="flex gap-2">
                  <div className="flex size-5 shrink-0 items-center justify-center rounded-full bg-zinc-800 mt-0.5">
                    <Sparkles className="size-2.5 text-zinc-400" />
                  </div>
                  <div className="bg-zinc-800/60 rounded-xl px-3 py-2">
                    <Loader2 className="size-3 text-zinc-500 animate-spin" />
                  </div>
                </div>
              )}
            </div>

            {/* Quick actions */}
            {hasResults && !isChatLoading && (
              <div className="px-3 py-2 border-t border-white/[0.04] space-y-1">
                {[
                  scan?.matched_entitlements.some(e => e.category === "legal_entitlement") &&
                    "Draft statutory demand letters for all overdue invoices",
                  grants?.matched_grants?.[0] &&
                    `Tell me more about ${grants.matched_grants[0].name.split("—")[0].trim()}`,
                  "What should I do first to recover the most money?",
                ].filter(Boolean).map((q, i) => (
                  <button key={i} onClick={() => handleSend(q as string)}
                    className="w-full text-left rounded-lg border border-white/[0.05] px-2.5 py-1.5 text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-white/10 transition-colors leading-snug">
                    {q as string}
                  </button>
                ))}
              </div>
            )}

            {/* Chat input */}
            <div className="shrink-0 border-t border-white/[0.06] bg-[#0a0a0c]/90 p-3">
              <div className="flex gap-2">
                <input value={input} onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend(input))}
                  placeholder="Ask Aria…" disabled={isLoading}
                  className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none disabled:opacity-50" />
                {isLoading
                  ? <button onClick={stop} className="flex size-8 items-center justify-center rounded-xl border border-white/10 bg-zinc-800 text-zinc-400"><Square className="size-3.5" /></button>
                  : <button onClick={() => handleSend(input)} disabled={!input.trim()} className="flex size-8 items-center justify-center rounded-xl bg-violet-600 text-white disabled:opacity-40"><Send className="size-3.5" /></button>
                }
              </div>
            </div>
          </div>
        </div>

        {/* Mobile input */}
        <div className="sm:hidden border-t border-white/[0.06] bg-[#0a0a0c]/90 p-3">
          <div className="flex gap-2">
            <input value={input} onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleSend(input))}
              placeholder="Ask Aria…" disabled={isLoading}
              className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none disabled:opacity-50" />
            {isLoading
              ? <button onClick={stop} className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-zinc-800 text-zinc-400"><Square className="size-4" /></button>
              : <button onClick={() => handleSend(input)} disabled={!input.trim()} className="flex size-10 items-center justify-center rounded-xl bg-violet-600 text-white disabled:opacity-40"><Send className="size-4" /></button>
            }
          </div>
        </div>
      </div>

      {openJourney && (
        <GrantJourneyPanel
          grantId={openJourney.id}
          grantName={openJourney.name}
          connectionId={connectionId}
          onClose={() => setOpenJourney(null)}
          onAskAria={(msg) => { setOpenJourney(null); handleSend(msg); }}
        />
      )}
    </>
  );
}

// ─── Shell (handles stable IDs before hydration) ──────────────────────────────

export function AriaChat() {
  const [sessionId,      setSessionId]      = useState<string | null>(null);
  const [connectionId,   setConnectionId]   = useState<string | null>(null);
  const [initialMessages,setInitialMessages]= useState<UIMessage[] | null>(null);

  useEffect(() => { setSessionId(getOrCreateSessionId()); }, []);
  useEffect(() => { setConnectionId(getOrCreateConnectionId()); }, []);
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    loadMessages(`aria-${sessionId}`).then(msgs => {
      if (cancelled) return;
      // Strip tool parts to avoid duplicate-tool-id IntegrityError on replay
      const safe = msgs.filter(m => m.parts.every(p => !p.type.startsWith("tool-")));
      setInitialMessages(safe);
    });
    return () => { cancelled = true; };
  }, [sessionId]);

  if (!sessionId || !connectionId || initialMessages === null) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <span className="size-2 animate-pulse rounded-full bg-violet-500" /> Loading Aria…
        </div>
      </div>
    );
  }
  return <AriaInner sessionId={sessionId} connectionId={connectionId} initialMessages={initialMessages} />;
}
