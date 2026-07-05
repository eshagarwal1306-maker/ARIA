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
import { canAIApply, canAIApplyEntitlement, grantToApplyTarget, isDisplayableGrant, opportunityToApplyTarget, type ApplyTarget } from "@/lib/grant-apply";
import { GrantJourneyPanel } from "@/components/aria/grant-journey-panel";
import { AIApplyPanel } from "@/components/aria/ai-apply-panel";
import { ApplyInsightsCard, ApplySessionSummaryBanner } from "@/components/aria/apply-insights-card";
import {
  loadApplyInsights, saveApplyInsight, clearApplyInsight, type StoredApplyInsights,
} from "@/lib/apply-insights-storage";
import { ClaimHowTo, buildClaimSteps } from "@/components/aria/claim-how-to";
import { MoneyPieChart } from "@/components/aria/money-pie-chart";
import { MoneyBarChart } from "@/components/aria/money-bar-chart";
import { SummaryPanel, type SummaryKind } from "@/components/aria/summary-panel";
import { AriaIntro } from "@/components/aria/aria-intro";
import { XeroAuthGate } from "@/components/aria/xero-auth-gate";
import {
  DemoConnectFlow, hasCompletedDemoFlow, markDemoFlowComplete,
} from "@/components/aria/demo-connect-flow";
import { ARIA_NAME, ARIA_SUBTITLE, hasSeenAriaIntro } from "@/lib/aria-brand";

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
  max_value_gbp?: number | null;
  confidence_pct?: number;
  apply_url: string; source_url: string; canonical_url?: string;
  eligibility_reasons: string[]; eligibility_blockers: string[];
}
interface GrantResult {
  matched_grants: GrantItem[]; grants_matched: number;
  considered_grants?: GrantItem[];
  grants_considered?: number;
  total_programmes_searched?: number;
  sources_catalog?: { name: string; programmes: number }[];
  data_note?: string;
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

const GRANT_GROUPS = [
  {
    key: "tax",
    title: "Quick wins — tax reliefs",
    subtitle: "Instant or low-effort — Employment Allowance, Patent Box, Creative. Also under Entitlements.",
    categories: ["tax_relief"],
    defaultOpen: true,
  },
  {
    key: "competitive",
    title: "Grants & loans",
    subtitle: "Innovate UK, British Business Bank, GOV.UK Find a Grant",
    categories: ["innovation_grant", "government_grant", "government_loan", "international_fund"],
    defaultOpen: true,
  },
  {
    key: "investment",
    title: "Investment schemes",
    subtitle: "SEIS & EIS — investor tax relief for raising capital, not guaranteed cash",
    categories: ["investment_scheme"],
    defaultOpen: false,
  },
] as const;

const DIFF_ORDER: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, VERY_HIGH: 3, VARIES: 4 };

function sortGrantsForDisplay(grants: GrantItem[]) {
  return [...grants].sort((a, b) => {
    const confA = a.confidence_pct ?? 50;
    const confB = b.confidence_pct ?? 50;
    if (confB !== confA) return confB - confA;
    const diffA = DIFF_ORDER[a.difficulty] ?? 5;
    const diffB = DIFF_ORDER[b.difficulty] ?? 5;
    if (diffA !== diffB) return diffA - diffB;
    return (b.typical_value_gbp ?? 0) - (a.typical_value_gbp ?? 0);
  });
}

function groupMatchedGrants(grants: GrantItem[]) {
  const grouped: Record<string, GrantItem[]> = Object.fromEntries(GRANT_GROUPS.map(g => [g.key, []]));
  const other: GrantItem[] = [];
  for (const g of grants) {
    const grp = GRANT_GROUPS.find(x => (x.categories as readonly string[]).includes(g.category));
    if (grp) grouped[grp.key].push(g);
    else other.push(g);
  }
  for (const key of Object.keys(grouped)) {
    grouped[key] = sortGrantsForDisplay(grouped[key]);
  }
  return { grouped, other: sortGrantsForDisplay(other) };
}

function topGrantsForOverview(grants: GrantResult | null, limit = 2): GrantItem[] {
  if (!grants?.matched_grants.length) return [];
  const { grouped, other } = groupMatchedGrants(grants.matched_grants);
  return [...grouped.tax, ...grouped.competitive, ...grouped.investment, ...other].slice(0, limit);
}

function getProfileInner(profile: Record<string, unknown> | null | undefined) {
  if (!profile) return {};
  const inner = profile.profile as Record<string, unknown> | undefined;
  return inner ?? profile;
}

const fmt = (n: number) =>
  n >= 1_000_000 ? `£${(n / 1_000_000).toFixed(1)}M`
  : n >= 1_000   ? `£${(n / 1_000).toFixed(0)}k`
  : `£${n.toFixed(0)}`;

// Only sum real grant pools — not investment schemes or tax reliefs (those live under entitlements)
const GRANT_SUM_CATEGORIES = new Set([
  "innovation_grant", "government_grant", "government_loan", "hiring_grant",
]);

function getCashInBank(cash: CashAnalysis | null) {
  return (cash as any)?.bank?.total_cash_gbp ?? cash?.runway?.total_cash_gbp ?? 0;
}

function getCashflowTotal(cash: CashAnalysis | null) {
  return cash?.receivables?.total_expected ?? 0;
}

function grantDisplayValue(grant: GrantItem): { amount: number | null; label: string } {
  if (grant.category === "investment_scheme") {
    const cap = grant.max_value_gbp;
    return cap ? { amount: null, label: `Up to ${fmt(cap)} raise` } : { amount: null, label: "Investment scheme" };
  }
  const val = grant.typical_value_gbp ?? grant.typical_value_eur ?? grant.typical_value_usd;
  return val ? { amount: val, label: "typical award" } : { amount: null, label: "" };
}

function summableGrants(grants: GrantResult | null, limit = 3): GrantItem[] {
  return (grants?.matched_grants ?? [])
    .filter(g => GRANT_SUM_CATEGORIES.has(g.category) && (g.typical_value_gbp ?? 0) > 0)
    .slice(0, limit);
}

function grantPoolTotal(grants: GrantResult | null): number {
  return summableGrants(grants, 99).reduce((s, g) => s + (g.typical_value_gbp ?? 0), 0);
}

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

function grantRevealStats(grants: GrantResult | null) {
  const matched = grants?.matched_grants ?? [];
  const poundTotal = grantPoolTotal(grants);
  const showcase = matched.filter(g => GRANT_SUM_CATEGORIES.has(g.category)).slice(0, 3);
  const badgeGrants = (showcase.length > 0 ? showcase : matched).slice(0, 2);
  const count = grants?.grants_matched ?? matched.length;
  return { poundTotal, count, badgeGrants, showcaseCount: showcase.length || count };
}

function BigReveal({
  scan, grants, cash, onDismiss,
}: {
  scan: ScanResult | null; grants: GrantResult | null; cash: CashAnalysis | null;
  onDismiss: () => void;
}) {
  const entitlements = scan?.total_estimated_gbp ?? 0;
  const grantStats   = grantRevealStats(grants);
  const grantTotal   = grantStats.poundTotal;
  const cashflowTotal = getCashflowTotal(cash);
  const cashInBank   = getCashInBank(cash);
  const grandTotal   = entitlements + cashflowTotal + grantTotal;

  const claimCounted      = useCountUp(entitlements, 2000);
  const grantCountCounted = useCountUp(grantStats.count, 2400);
  const grantPoundCounted = useCountUp(grantTotal, 2400);
  const cashflowCounted   = useCountUp(cashflowTotal, 2200);

  // phases: counting → summing → revealed
  const [phase, setPhase] = useState<"counting" | "summing" | "revealed">("counting");
  useEffect(() => {
    const t1 = setTimeout(() => setPhase("summing"),  3000);
    const t2 = setTimeout(() => setPhase("revealed"), 4600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const grandCounted = useCountUp(phase === "summing" || phase === "revealed" ? grandTotal : 0, 1400);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060608] overflow-hidden px-6">
      {/* Radial glow — expands on summing */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className="rounded-full blur-3xl"
          style={{
            width:      phase === "revealed" ? "900px" : phase === "summing" ? "600px" : "120px",
            height:     phase === "revealed" ? "900px" : phase === "summing" ? "600px" : "120px",
            opacity:    phase === "revealed" ? 0.18   : phase === "summing"  ? 0.12   : 0.05,
            background: "radial-gradient(circle, #7c3aed 0%, #3b0764 60%, transparent 100%)",
            transition: "all 1.2s ease",
          }}
        />
      </div>

      <p className="text-[11px] font-bold uppercase tracking-widest text-violet-400/50 mb-8 z-10">
        {ARIA_NAME} has finished scanning {scan ? "your business" : "…"}
      </p>

      {/* Three counters — collapse on summing */}
      <div
        className="z-10 flex flex-col sm:flex-row items-center gap-6 sm:gap-12"
        style={{
          opacity:    phase === "summing" ? 0 : 1,
          transform:  phase === "summing" ? "scale(0.85)" : "scale(1)",
          transition: "opacity 0.5s ease, transform 0.5s ease",
          pointerEvents: phase === "summing" ? "none" : "auto",
          position:   phase === "summing" ? "absolute" : "relative",
        }}
      >
        {/* CLAIM */}
        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400/70 mb-1">Yours to claim</p>
          <p
            className="font-extrabold tabular-nums tracking-tight"
            style={{
              fontSize: "clamp(2.2rem, 7vw, 4.5rem)",
              color: "#34d399",
              textShadow: phase === "counting" ? "none" : "0 0 40px rgba(52,211,153,0.5)",
              transition: "text-shadow 0.8s ease",
            }}
          >
            {fmt(claimCounted)}
          </p>
          <p className="text-xs text-zinc-600 mt-1">HMRC entitlements</p>
          {scan && (
            <div className="mt-2 flex flex-wrap justify-center gap-1">
              {scan.matched_entitlements.slice(0, 2).map(e => (
                <span key={e.id} className="rounded-full bg-emerald-500/10 border border-emerald-500/15 px-2 py-0.5 text-[9px] text-emerald-400">
                  {e.short_name}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="hidden sm:block h-16 w-px bg-white/[0.06]" />
        <div className="sm:hidden h-px w-16 bg-white/[0.06]" />

        {/* CASHFLOW */}
        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-400/70 mb-1">Cashflow</p>
          <p
            className="font-extrabold tabular-nums tracking-tight"
            style={{
              fontSize: "clamp(2.2rem, 7vw, 4.5rem)",
              color: "#818cf8",
              textShadow: phase === "counting" ? "none" : "0 0 40px rgba(129,140,248,0.5)",
              transition: "text-shadow 0.8s ease",
            }}
          >
            {fmt(cashflowCounted)}
          </p>
          <p className="text-xs text-zinc-600 mt-1">
            {cash?.receivables?.count ?? 0} outstanding invoice{(cash?.receivables?.count ?? 0) !== 1 ? "s" : ""} · from Xero
          </p>
          {cashInBank > 0 && (
            <p className="text-[10px] text-indigo-400/50 mt-1">{fmt(cashInBank)} in bank</p>
          )}
        </div>

        <div className="hidden sm:block h-16 w-px bg-white/[0.06]" />
        <div className="sm:hidden h-px w-16 bg-white/[0.06]" />

        {/* GRANTS */}
        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-widest text-violet-400/70 mb-1">Available to apply for</p>
          <p
            className="font-extrabold tabular-nums tracking-tight"
            style={{
              fontSize: "clamp(2.2rem, 7vw, 4.5rem)",
              color: "#c084fc",
              textShadow: phase === "counting" ? "none" : "0 0 40px rgba(192,132,252,0.45)",
              transition: "text-shadow 0.8s ease",
            }}
          >
            {grantTotal > 0 ? fmt(grantPoundCounted) : grantCountCounted}
          </p>
          <p className="text-xs text-zinc-600 mt-1">
            {grantTotal > 0
              ? <><span className="tabular-nums">{grantCountCounted}</span> funding option{grantStats.count !== 1 ? "s" : ""} · {fmt(grantTotal)} typical</>
              : <>funding option{grantStats.count !== 1 ? "s" : ""} matched</>}
          </p>
          {grants && grantStats.badgeGrants.length > 0 && (
            <div className="mt-2 flex flex-wrap justify-center gap-1">
              {grantStats.badgeGrants.map(g => (
                <span key={g.id} className="rounded-full bg-violet-500/10 border border-violet-500/15 px-2 py-0.5 text-[9px] text-violet-400">
                  {g.name.split("—")[0].trim().slice(0, 18)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Grand total — slams in on summing */}
      {(phase === "summing" || phase === "revealed") && (
        <div
          className="z-10 text-center"
          style={{
            animation: "revealTotal 0.6s cubic-bezier(0.34,1.56,0.64,1) both",
          }}
        >
          <p className="text-[11px] font-bold uppercase tracking-widest text-white/40 mb-3">
            Total financial opportunity
          </p>
          <p
            className="font-black tabular-nums tracking-tight text-white"
            style={{
              fontSize: "clamp(4rem, 14vw, 8rem)",
              textShadow: phase === "revealed"
                ? "0 0 80px rgba(124,58,237,0.7), 0 0 160px rgba(52,211,153,0.3)"
                : "0 0 40px rgba(124,58,237,0.4)",
              transition: "text-shadow 0.8s ease",
            }}
          >
            {fmt(grandCounted)}
          </p>
          <p className="text-sm text-zinc-500 mt-2">
            claimable + cashflow + grants
          </p>
        </div>
      )}

      {phase === "revealed" && (
        <button
          onClick={onDismiss}
          className="mt-10 z-10 inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-8 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-500/30 hover:bg-violet-500 transition-all hover:scale-105 active:scale-95"
          style={{ animation: "fadeInUp 0.5s ease 0.3s both" }}
        >
          <Sparkles className="size-4" /> See the full breakdown
        </button>
      )}

      <style>{`
        @keyframes revealTotal {
          from { opacity: 0; transform: scale(0.7); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
      `}</style>
    </div>
  );
}

// ─── Dashboard tabs ───────────────────────────────────────────────────────────

type DashTab = "overview" | "grants" | "entitlements" | "cash";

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
            <p className="text-sm font-bold text-white">{ARIA_NAME} is investigating</p>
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

function EntitlementCard({ opp, onAction, onHowToClaim, onStartJourney, onAIApply, applyInsight, onRerunApply, onDismissInsight }: {
  opp: Opportunity;
  onAction: (msg: string) => void;
  onHowToClaim: (opp: Opportunity) => void;
  onStartJourney: (id: string, name: string) => void;
  onAIApply: (opp: Opportunity) => void;
  applyInsight?: StoredApplyInsights;
  onRerunApply?: (opp: Opportunity) => void;
  onDismissInsight?: (grantId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const m = catStyle(opp.category);
  return (
    <div className={`rounded-2xl border overflow-hidden transition-colors ${
      applyInsight ? "border-indigo-500/35 bg-indigo-950/20" : `${m.border} bg-zinc-900/60`
    }`}>
      <div className="px-5 py-5">
        {/* Top: badge + amount */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full ${m.bg} ${m.color} border ${m.border}`}>
            {m.label}
          </span>
          {opp.estimated_gbp_value != null && (
            <p className={`text-3xl font-extrabold ${m.color} shrink-0 leading-none`}>
              {fmt(opp.estimated_gbp_value)}
            </p>
          )}
        </div>

        {/* Title + description */}
        <p className="text-base font-bold text-zinc-100 mb-1.5">{opp.name}</p>
        <p className="text-sm text-zinc-400 leading-relaxed">{opp.plain_english}</p>

        {/* Invoice table */}
        {opp.overdue_items && opp.overdue_items.length > 0 && (
          <div className="mt-4 rounded-xl overflow-hidden border border-blue-500/10">
            <table className="w-full text-xs">
              <thead className="bg-blue-500/5">
                <tr className="text-zinc-600">
                  <th className="text-left px-3 py-2 font-medium">Invoice</th>
                  <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">Client</th>
                  <th className="text-right px-3 py-2 font-medium">Overdue</th>
                  <th className="text-right px-3 py-2 font-medium">Claimable</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {opp.overdue_items.map(item => (
                  <tr key={item.invoice_id} className="border-t border-white/[0.03]">
                    <td className="px-3 py-2 text-zinc-300 font-mono text-[11px]">{item.invoice_number}</td>
                    <td className="px-3 py-2 text-zinc-400 max-w-[90px] truncate text-[11px] hidden sm:table-cell">{item.contact_name}</td>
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
          <button onClick={() => onStartJourney(opp.id, opp.name)}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 transition-colors border border-violet-500/40">
            <Sparkles className="size-3.5" /> Start application
          </button>
          {canAIApplyEntitlement(opp) && (
            <button onClick={() => onAIApply(opp)}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white bg-emerald-700/70 hover:bg-emerald-600/80 transition-colors border border-emerald-500/30">
              <Zap className="size-3.5" /> Apply with AI
            </button>
          )}
          <button onClick={() => onHowToClaim(opp)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white ${m.bg} border ${m.border} hover:opacity-90`}>
            <Zap className="size-3" />
            {opp.category === "legal_entitlement" ? "How to claim interest" : "How to claim"}
          </button>
          <button onClick={() => setExpanded(!expanded)} className="ml-auto text-zinc-700 hover:text-zinc-500">
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
        {applyInsight && onRerunApply && onDismissInsight && (
          <ApplyInsightsCard
            insight={applyInsight}
            onRerun={() => onRerunApply(opp)}
            onDismiss={() => onDismissInsight(opp.id)}
          />
        )}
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

function GrantCard({ grant, connectionId, onAction, onStartJourney, onAIApply, applyInsight, onRerunApply, onDismissInsight }: {
  grant: GrantItem; connectionId: string;
  onAction: (msg: string) => void;
  onStartJourney: (id: string, name: string) => void;
  onAIApply: (grant: GrantItem) => void;
  applyInsight?: StoredApplyInsights;
  onRerunApply?: (grant: GrantItem) => void;
  onDismissInsight?: (grantId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const m = catStyle(grant.category);
  const d = DIFF[grant.difficulty] ?? DIFF.MEDIUM;
  const display = grantDisplayValue(grant);

  return (
    <div className={`rounded-2xl border overflow-hidden transition-colors ${
      applyInsight ? "border-indigo-500/35 bg-indigo-950/20" : `${m.border} bg-zinc-900/60`
    }`}>
      <div className="px-5 py-5">
        {/* Top: badges + value */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full ${m.bg} ${m.color} border ${m.border}`}>
              {m.label}
            </span>
            <span className={`text-[10px] font-semibold ${d.color}`}>{d.label}</span>
            <span className="text-[10px] text-zinc-600">{POOL_FLAGS[grant.pool] ?? ""} {grant.funder}</span>
            {grant.confidence_pct != null && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                grant.confidence_pct >= 70 ? "bg-emerald-500/15 text-emerald-400" : grant.confidence_pct >= 45 ? "bg-amber-500/15 text-amber-400" : "bg-zinc-800 text-zinc-500"
              }`}>{grant.confidence_pct}% match</span>
            )}
          </div>
          {display.amount != null ? (
            <div className="shrink-0 text-right pl-2">
              <p className="text-3xl font-extrabold text-white leading-none">{fmt(display.amount)}</p>
              <p className="text-[9px] text-zinc-600 uppercase tracking-wide mt-0.5">{display.label}</p>
            </div>
          ) : display.label ? (
            <div className="shrink-0 text-right pl-2">
              <p className="text-sm font-bold text-zinc-300 leading-tight">{display.label}</p>
              <p className="text-[9px] text-zinc-600 uppercase tracking-wide mt-0.5">not a fixed grant</p>
            </div>
          ) : null}
        </div>

        {/* Name + description */}
        <p className="text-base font-bold text-zinc-100 mb-1.5">{grant.name}</p>
        <p className="text-sm text-zinc-400 leading-relaxed">{grant.description}</p>
        <p className="text-xs text-zinc-600 mt-1.5">{grant.timing}</p>

        {/* CTAs */}
        <div className="mt-4 flex items-center gap-2 flex-wrap">
          <button onClick={() => onStartJourney(grant.id, grant.name)}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 transition-colors border border-violet-500/40">
            <Sparkles className="size-3.5" /> Start application
          </button>
          {canAIApply(grant) && (
            <button onClick={() => onAIApply(grant)}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white bg-emerald-700/70 hover:bg-emerald-600/80 transition-colors border border-emerald-500/30">
              <Zap className="size-3.5" /> Apply with AI
            </button>
          )}
          <button onClick={() => setExpanded(!expanded)} className="ml-auto text-zinc-700 hover:text-zinc-500">
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>
        </div>
        {applyInsight && onRerunApply && onDismissInsight && (
          <ApplyInsightsCard
            insight={applyInsight}
            onRerun={() => onRerunApply(grant)}
            onDismiss={() => onDismissInsight(grant.id)}
          />
        )}
      </div>
      {expanded && (
        <div className="border-t border-white/[0.04] px-5 pb-4 pt-3 space-y-1.5">
          {grant.eligibility_reasons.map((r, i) => (
            <p key={i} className="text-xs text-zinc-500 flex items-start gap-2">
              <span className={`mt-1.5 size-1.5 rounded-full shrink-0 ${m.dot}`} /> {r}
            </p>
          ))}
          {grant.eligibility_blockers.length > 0 && (
            <p className="text-xs text-amber-600/70 flex items-start gap-1.5 mt-2">
              <AlertCircle className="size-3 shrink-0 mt-0.5" />
              Check: {grant.eligibility_blockers.join("; ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ConsideredGrantCard({ grant }: { grant: GrantItem }) {
  const m = catStyle(grant.category);
  const blocker = grant.eligibility_blockers[0];
  return (
    <div className="rounded-xl border border-amber-500/15 bg-zinc-900/40 px-4 py-3 opacity-90">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${m.bg} ${m.color} border ${m.border}`}>
            Near-miss
          </span>
          <p className="text-sm font-semibold text-zinc-300 mt-1.5">{grant.name}</p>
          <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{grant.description}</p>
          {blocker && (
            <p className="text-[11px] text-amber-500/80 mt-2 flex items-start gap-1.5">
              <AlertCircle className="size-3 shrink-0 mt-0.5" /> {blocker}
            </p>
          )}
        </div>
        {grant.typical_value_gbp ? (
          <span className="text-sm font-bold text-zinc-500 shrink-0">{fmt(grant.typical_value_gbp)}</span>
        ) : null}
      </div>
    </div>
  );
}

function ConsideredGrantsSection({ grants }: { grants: GrantItem[] }) {
  const [open, setOpen] = useState(true);
  const competitive = grants.filter(g =>
    ["innovation_grant", "government_grant", "government_loan"].includes(g.category)
  );
  if (!competitive.length) return null;

  return (
    <div className="rounded-2xl border border-amber-500/15 bg-amber-500/[0.03] overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-white/[0.02] transition-colors"
      >
        <div>
          <p className="text-sm font-bold text-zinc-200">
            Grants &amp; loans — near-miss <span className="text-zinc-600 font-normal">({competitive.length})</span>
          </p>
          <p className="text-[10px] text-zinc-600 mt-0.5">Close but blocked — connect payroll or add employees to unlock</p>
        </div>
        {open ? <ChevronUp className="size-4 text-zinc-600 shrink-0" /> : <ChevronDown className="size-4 text-zinc-600 shrink-0" />}
      </button>
      {open && (
        <div className="border-t border-white/[0.04] p-3 space-y-2">
          {competitive.map(g => <ConsideredGrantCard key={g.id} grant={g} />)}
        </div>
      )}
    </div>
  );
}

function GrantGroupSection({ group, grants, connectionId, onAction, onStartJourney, onAIApply, applyInsights, onRerunApply, onDismissInsight }: {
  group: typeof GRANT_GROUPS[number];
  grants: GrantItem[];
  connectionId: string;
  onAction: (msg: string) => void;
  onStartJourney: (id: string, name: string) => void;
  onAIApply: (grant: GrantItem) => void;
  applyInsights?: Record<string, StoredApplyInsights>;
  onRerunApply?: (grant: GrantItem) => void;
  onDismissInsight?: (grantId: string) => void;
}) {
  const [open, setOpen] = useState(group.defaultOpen);
  if (!grants.length) return null;

  return (
    <div className="rounded-2xl border border-white/[0.06] bg-zinc-900/30 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-white/[0.02] transition-colors"
      >
        <div>
          <p className="text-sm font-bold text-zinc-200">{group.title} <span className="text-zinc-600 font-normal">({grants.length})</span></p>
          <p className="text-[10px] text-zinc-600 mt-0.5">{group.subtitle}</p>
        </div>
        {open ? <ChevronUp className="size-4 text-zinc-600 shrink-0" /> : <ChevronDown className="size-4 text-zinc-600 shrink-0" />}
      </button>
      {open && (
        <div className="border-t border-white/[0.04] p-3 space-y-3">
          {grants.map(g => (
            <GrantCard key={g.id} grant={g} connectionId={connectionId}
              onAction={onAction} onStartJourney={onStartJourney} onAIApply={onAIApply}
              applyInsight={applyInsights?.[g.id]}
              onRerunApply={onRerunApply}
              onDismissInsight={onDismissInsight} />
          ))}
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

function XeroKpiStrip({ profile, scan, cash }: {
  profile: Record<string, unknown> | null;
  scan: ScanResult | null;
  cash: CashAnalysis | null;
}) {
  const inner = getProfileInner(profile);
  const financials = (inner.financials ?? {}) as Record<string, number>;
  const revenue = financials.estimated_annual_revenue ?? 0;
  const expenses = financials.estimated_annual_expenses ?? 0;
  const marginPct = revenue > 0 ? Math.round(((revenue - expenses) / revenue) * 100) : 0;
  const cashInBank = getCashInBank(cash);
  const runwayDays = cash?.runway?.runway_days_cash_only ?? 0;
  const overdue = cash?.receivables?.overdue_total ?? 0;
  const claimable = scan?.total_estimated_gbp ?? 0;
  const risk = riskStyle(cash?.runway?.risk_level ?? "MEDIUM");

  const kpis = [
    { label: "Annual revenue", value: revenue > 0 ? fmt(revenue) : "—", sub: "Xero P&L", color: "text-white" },
    { label: "Annual expenses", value: expenses > 0 ? fmt(expenses) : "—", sub: "Xero P&L", color: "text-zinc-300" },
    { label: "Gross margin", value: revenue > 0 ? `${marginPct}%` : "—", sub: revenue > 0 ? `${fmt(revenue - expenses)} left` : "", color: marginPct >= 40 ? "text-emerald-400" : marginPct >= 20 ? "text-amber-400" : "text-orange-400" },
    { label: "Cash in bank", value: cashInBank > 0 ? fmt(cashInBank) : "—", sub: "live feed", color: "text-indigo-400" },
    { label: "Runway", value: runwayDays === 999 ? "∞" : runwayDays > 0 ? `${runwayDays}d` : "—", sub: risk.label, color: risk.color },
    { label: "Overdue AR", value: overdue > 0 ? fmt(overdue) : "—", sub: overdue > 0 ? "chase now" : "all clear", color: overdue > 0 ? "text-red-400" : "text-emerald-400" },
    { label: "Claimable now", value: claimable > 0 ? fmt(claimable) : "—", sub: scan ? `${scan.total_matches} entitlements` : "", color: "text-emerald-400" },
  ];

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-zinc-900/50 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-white/[0.05] flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Live from Xero</p>
        <span className="text-[9px] text-emerald-500/70 flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" /> synced
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 divide-x divide-y sm:divide-y-0 divide-white/[0.04]">
        {kpis.map(k => (
          <div key={k.label} className="px-4 py-3.5 min-w-0">
            <p className="text-[9px] text-zinc-600 uppercase tracking-wide truncate">{k.label}</p>
            <p className={`text-lg font-bold tabular-nums mt-0.5 ${k.color}`}>{k.value}</p>
            <p className="text-[9px] text-zinc-600 truncate">{k.sub}</p>
          </div>
        ))}
      </div>
      {revenue > 0 && expenses > 0 && (
        <div className="px-4 pb-3">
          <div className="flex h-1.5 rounded-full overflow-hidden bg-zinc-800">
            <div
              className="bg-emerald-500/80 transition-all"
              style={{ width: `${Math.min(100, Math.max(0, marginPct))}%` }}
              title={`Margin ${marginPct}%`}
            />
            <div
              className="bg-zinc-600/60"
              style={{ width: `${Math.min(100, Math.max(0, 100 - marginPct))}%` }}
            />
          </div>
          <p className="text-[9px] text-zinc-700 mt-1">Revenue vs expenses — green is what you keep</p>
        </div>
      )}
    </div>
  );
}

function ChartsStrip({ scan, grants, cash }: { scan: ScanResult | null; grants: GrantResult | null; cash: CashAnalysis | null }) {
  const cashInBank = getCashInBank(cash);
  const totalAR    = getCashflowTotal(cash);
  const bills90d   = cash?.upcoming_payables?.total_due_90_days ?? 0;

  const pieData = [
    ...(scan?.matched_entitlements ?? [])
      .filter(o => o.estimated_gbp_value && o.estimated_gbp_value > 0)
      .map(o => ({ name: o.short_name, value: o.estimated_gbp_value!, fill: catStyle(o.category).hex })),
    ...(grants?.matched_grants ?? []).filter(g => GRANT_SUM_CATEGORIES.has(g.category) && g.typical_value_gbp).slice(0, 4)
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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {pieData.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-zinc-900/60 p-4 min-h-[220px]">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">Money to claim & apply for</p>
          <MoneyPieChart data={pieData} />
        </div>
      )}
      {barData.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-zinc-900/60 p-4 min-h-[220px]">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-3">Cash vs obligations</p>
          <MoneyBarChart data={barData} />
        </div>
      )}
    </div>
  );
}

// ─── Integrated dashboard panels (distributed across tabs) ───────────────────

interface ActionItem {
  id: string;
  priority: number;
  title: string;
  detail: string;
  value?: string;
  color: string;
  tab?: DashTab;
  grantId?: string;
}

function buildActionQueue(
  scan: ScanResult | null,
  grants: GrantResult | null,
  cash: CashAnalysis | null,
): ActionItem[] {
  const items: ActionItem[] = [];
  const overdue = cash?.receivables?.overdue_total ?? 0;
  const overdueCount = cash?.receivables?.overdue_count ?? 0;

  if (overdue > 0) {
    items.push({
      id: "chase-ar",
      priority: 100,
      title: `Chase ${overdueCount} overdue invoice${overdueCount !== 1 ? "s" : ""}`,
      detail: "Statutory interest may apply — draft chase emails via Aria",
      value: fmt(overdue),
      color: "text-amber-400",
      tab: "cash",
    });
  }

  const topEnt = scan?.matched_entitlements?.[0];
  if (topEnt?.estimated_gbp_value) {
    items.push({
      id: "top-ent",
      priority: 90,
      title: `Claim ${topEnt.short_name}`,
      detail: topEnt.plain_english.slice(0, 80) + (topEnt.plain_english.length > 80 ? "…" : ""),
      value: fmt(topEnt.estimated_gbp_value),
      color: "text-emerald-400",
      tab: "entitlements",
    });
  }

  const quickGrant = topGrantsForOverview(grants, 1)[0];
  if (quickGrant) {
    items.push({
      id: "quick-grant",
      priority: quickGrant.category === "tax_relief" ? 85 : 60,
      title: quickGrant.difficulty === "LOW" ? `Quick win: ${quickGrant.name.split("—")[0].trim()}` : quickGrant.name.split("—")[0].trim(),
      detail: quickGrant.timing,
      value: quickGrant.typical_value_gbp ? fmt(quickGrant.typical_value_gbp) : undefined,
      color: "text-violet-400",
      tab: "grants",
      grantId: quickGrant.id,
    });
  }

  const runwayAction = cash?.runway?.recommended_actions?.[0];
  if (runwayAction) {
    items.push({
      id: "runway",
      priority: 70,
      title: runwayAction.description,
      detail: runwayAction.estimated_days_runway_gained
        ? `Could add ~${runwayAction.estimated_days_runway_gained} days runway`
        : "Cash defence action",
      color: "text-indigo-400",
      tab: "cash",
    });
  }

  return items.sort((a, b) => b.priority - a.priority).slice(0, 4);
}

function ActionQueuePanel({ items, onGoTab, onAIApply, grants }: {
  items: ActionItem[];
  onGoTab: (tab: DashTab) => void;
  onAIApply?: (grant: GrantItem) => void;
  grants?: GrantItem[];
}) {
  if (!items.length) return null;
  return (
    <div className="rounded-2xl border border-violet-500/15 bg-gradient-to-br from-violet-950/30 to-zinc-900/40 overflow-hidden">
      <div className="px-4 py-3 border-b border-white/[0.05]">
        <p className="text-[10px] font-bold uppercase tracking-widest text-violet-400/80">Priority actions</p>
        <p className="text-[10px] text-zinc-600 mt-0.5">Ranked from your Xero scan — do these first</p>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {items.map((item, i) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (item.grantId && onAIApply && grants) {
                const g = grants.find(x => x.id === item.grantId);
                if (g) { onAIApply(g); return; }
              }
              if (item.tab) onGoTab(item.tab);
            }}
            className="w-full flex items-center gap-4 px-4 py-3.5 text-left hover:bg-white/[0.02] transition-colors group"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-500 group-hover:bg-violet-500/20 group-hover:text-violet-400">
              {i + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-200 truncate">{item.title}</p>
              <p className="text-[11px] text-zinc-600 truncate">{item.detail}</p>
            </div>
            {item.value && <p className={`text-sm font-bold shrink-0 ${item.color}`}>{item.value}</p>}
            <ArrowRight className="size-3.5 text-zinc-700 group-hover:text-violet-400 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}

function PlTrendPanel({ profile }: { profile: Record<string, unknown> | null }) {
  const inner = getProfileInner(profile);
  const financials = (inner.financials ?? {}) as Record<string, number>;
  const revenue = financials.estimated_annual_revenue ?? 0;
  const expenses = financials.estimated_annual_expenses ?? 0;
  const prior = (inner.prior_year_financials ?? []) as { fy_label: string; total_expenses?: number }[];

  const bars = [
    ...prior.filter(p => (p.total_expenses ?? 0) > 0).slice(-2).map(p => ({
      label: p.fy_label.replace("FY", ""),
      revenue: 0,
      expenses: p.total_expenses ?? 0,
    })),
    revenue > 0 ? { label: "Now", revenue, expenses } : null,
  ].filter(Boolean) as { label: string; revenue: number; expenses: number }[];

  if (!bars.length && revenue <= 0) return null;
  const max = Math.max(revenue, expenses, ...bars.map(b => Math.max(b.revenue, b.expenses)), 1);

  return (
    <div className="rounded-xl border border-white/[0.07] bg-zinc-900/50 p-4">
      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-3">P&L from Xero</p>
      <div className="flex items-end gap-4 h-24">
        {(bars.length ? bars : [{ label: "Now", revenue, expenses }]).map(b => (
          <div key={b.label} className="flex-1 flex flex-col items-center gap-1">
            <div className="flex items-end gap-0.5 h-20 w-full justify-center">
              {b.revenue > 0 && (
                <div
                  className="w-3 rounded-t bg-indigo-500/80"
                  style={{ height: `${(b.revenue / max) * 100}%`, minHeight: 4 }}
                  title={`Revenue ${fmt(b.revenue)}`}
                />
              )}
              {b.expenses > 0 && (
                <div
                  className="w-3 rounded-t bg-zinc-600"
                  style={{ height: `${(b.expenses / max) * 100}%`, minHeight: 4 }}
                  title={`Expenses ${fmt(b.expenses)}`}
                />
              )}
            </div>
            <p className="text-[9px] text-zinc-600">{b.label}</p>
          </div>
        ))}
      </div>
      <div className="flex gap-4 mt-2 text-[9px] text-zinc-600">
        <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-indigo-500/80" /> Revenue</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-zinc-600" /> Expenses</span>
      </div>
    </div>
  );
}

function TopCustomersPanel({ cash }: { cash: CashAnalysis }) {
  const schedule = (cash.receivables?.schedule ?? []) as { client?: string; contact_name?: string; amount_due: number; overdue?: boolean }[];
  if (!schedule.length) return null;

  const byClient = new Map<string, { total: number; overdue: number; count: number }>();
  for (const inv of schedule) {
    const name = inv.client ?? inv.contact_name ?? "Unknown";
    const cur = byClient.get(name) ?? { total: 0, overdue: 0, count: 0 };
    cur.total += inv.amount_due;
    cur.count += 1;
    if (inv.overdue) cur.overdue += inv.amount_due;
    byClient.set(name, cur);
  }
  const ranked = [...byClient.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 5);
  const max = ranked[0]?.[1].total ?? 1;

  return (
    <div className="rounded-xl border border-white/[0.07] bg-zinc-900/50 p-4">
      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-3">Who owes you most</p>
      <div className="space-y-2.5">
        {ranked.map(([name, stats]) => (
          <div key={name}>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-zinc-400 truncate max-w-[60%]">{name}</span>
              <span className="font-semibold text-emerald-400">{fmt(stats.total)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400"
                style={{ width: `${(stats.total / max) * 100}%` }}
              />
            </div>
            {stats.overdue > 0 && (
              <p className="text-[9px] text-red-400/80 mt-0.5">{fmt(stats.overdue)} overdue</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function RecoverCashPreview({ cash, onGoTab }: { cash: CashAnalysis; onGoTab: () => void }) {
  const schedule = (cash.receivables?.schedule ?? []) as any[];
  const overdue = schedule.filter((i: any) => i.overdue).slice(0, 3);
  if (!schedule.length) return null;

  return (
    <div className="rounded-xl border border-indigo-500/15 bg-indigo-500/5 p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold text-indigo-300">Recover cash</p>
        <button onClick={onGoTab} className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1">
          Cash defence <ArrowRight className="size-3" />
        </button>
      </div>
      <div className="space-y-2">
        {(overdue.length ? overdue : schedule.slice(0, 3)).map((inv: any, i: number) => (
          <div key={i} className="flex justify-between text-[11px]">
            <span className="text-zinc-500 truncate max-w-[55%]">{inv.client ?? inv.contact_name}</span>
            <span className={inv.overdue ? "text-red-400 font-medium" : "text-zinc-400"}>
              {fmt(inv.amount_due)}{inv.overdue ? ` · ${inv.days_overdue}d` : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ClaimTodayPreview({ scan, onGoTab }: { scan: ScanResult; onGoTab: () => void }) {
  const top = scan.matched_entitlements.slice(0, 3);
  if (!top.length) return null;

  return (
    <div className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold text-emerald-300">Claim today</p>
        <button onClick={onGoTab} className="text-[10px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1">
          All entitlements <ArrowRight className="size-3" />
        </button>
      </div>
      <div className="space-y-2">
        {top.map(e => (
          <div key={e.id} className="flex justify-between text-[11px] gap-2">
            <span className="text-zinc-400 truncate">{e.short_name}</span>
            <span className="text-emerald-400 font-semibold shrink-0">
              {e.estimated_gbp_value ? fmt(e.estimated_gbp_value) : "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EntitlementsSummary({ scan }: { scan: ScanResult }) {
  const byCat = new Map<string, number>();
  for (const e of scan.matched_entitlements) {
    byCat.set(e.category, (byCat.get(e.category) ?? 0) + (e.estimated_gbp_value ?? 0));
  }

  return (
    <div className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 px-4 py-3 flex flex-wrap items-center gap-3 -mt-1 mb-3">
      <div>
        <p className="text-2xl font-extrabold text-white">{fmt(scan.total_estimated_gbp)}</p>
        <p className="text-[10px] text-zinc-600">{scan.total_matches} confirmed entitlements</p>
      </div>
      <div className="flex flex-wrap gap-2 ml-auto">
        {[...byCat.entries()].map(([cat, val]) => (
          <span key={cat} className={`text-[10px] font-medium px-2 py-1 rounded-full border ${catStyle(cat).border} ${catStyle(cat).bg} ${catStyle(cat).color}`}>
            {catStyle(cat).label} · {fmt(val)}
          </span>
        ))}
      </div>
    </div>
  );
}

function GrantXeroContext({ profile, grants }: { profile: Record<string, unknown> | null; grants: GrantResult }) {
  const inner = getProfileInner(profile);
  const org = (inner.organisation ?? {}) as Record<string, string>;
  const fin = (inner.financials ?? {}) as Record<string, number>;
  const payroll = (inner.payroll ?? {}) as Record<string, number>;

  return (
    <div className="rounded-xl border border-white/[0.06] bg-zinc-900/40 px-4 py-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px] -mt-1 mb-3">
      <span className="text-zinc-500">Profile used for matching:</span>
      {org.country_code && <span className="text-zinc-400">🇬🇧 {org.country_code === "GB" ? "UK" : org.country_code}</span>}
      {fin.estimated_annual_revenue != null && <span className="text-zinc-400">Revenue <span className="text-white font-medium">{fmt(fin.estimated_annual_revenue)}</span></span>}
      {(payroll.total_employees ?? payroll.employee_count) != null && (
        <span className="text-zinc-400">Employees <span className="text-white font-medium">{payroll.total_employees ?? payroll.employee_count}</span></span>
      )}
      <span className="text-zinc-600 ml-auto">{grants.grants_matched} matched · {grants.grants_considered ?? 0} near-miss</span>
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

function useScan(connectionId: string, sessionId: string, autoScanEnabled: boolean) {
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

  // Load cached scan on mount — only when demo flow already completed this session
  useEffect(() => {
    if (!autoScanEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/aria/scan?connection_id=${encodeURIComponent(connectionId)}`);
        const data = await res.json();
        if (cancelled || !data.full_cache) return;
        setState(s => ({ ...s, cacheAge: data.age_minutes }));
        void runScan(false);
      } catch {
        // ignore
      }
    })();
    return () => { cancelled = true; };
  }, [connectionId, runScan, autoScanEnabled]);

  return { ...state, runScan };
}

const SHOW_CHAT = false;

function AriaInner({ sessionId, connectionId, initialMessages }: {
  sessionId: string; connectionId: string; initialMessages: UIMessage[];
}) {
  const [input, setInput] = useState("");
  const [xeroConnected, setXeroConnected] = useState(false);
  const [backendOffline, setBackendOffline] = useState(false);
  const [showDemoFlow, setShowDemoFlow] = useState(true);
  useEffect(() => {
    if (hasCompletedDemoFlow()) setShowDemoFlow(false);
  }, []);
  const didAutoScanRef = useRef(false);
  const [showReveal, setShowReveal] = useState(false);
  const [revealDismissed, setRevealDismissed] = useState(false);
  const [activeTab, setActiveTab] = useState<DashTab>("overview");
  const [openJourney, setOpenJourney] = useState<{ id: string; name: string } | null>(null);
  const [openClaimHowTo, setOpenClaimHowTo] = useState<Opportunity | null>(null);
  const [openAIApply, setOpenAIApply] = useState<ApplyTarget | null>(null);
  const applyReturnTabRef = useRef<DashTab>("grants");
  const [applyPanelKey, setApplyPanelKey] = useState(0);
  const [applyInsightsMap, setApplyInsightsMap] = useState<Record<string, StoredApplyInsights>>({});
  const [openSummary, setOpenSummary] = useState<SummaryKind | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const { profile, entitlements: scan, grants, cash, steps, scanning, cacheAge, fromCache, runScan } =
    useScan(connectionId, sessionId, !showDemoFlow);

  const hasResults = !!(scan || grants || cash);
  const companyName = getProfileInner(profile as Record<string, unknown> | null)?.organisation as { name?: string } | undefined;
  const companyNameStr = companyName?.name;

  // Show reveal when scan completes for the first time
  const prevScanningRef = useRef(false);
  useEffect(() => {
    if (prevScanningRef.current && !scanning && hasResults && !revealDismissed) {
      setShowReveal(true);
    }
    prevScanningRef.current = scanning;
  }, [scanning, hasResults, revealDismissed]);

  useEffect(() => {
    setApplyInsightsMap(loadApplyInsights(connectionId));
  }, [connectionId]);

  const handleApplyComplete = useCallback((insights: StoredApplyInsights) => {
    saveApplyInsight(connectionId, insights);
    setApplyInsightsMap(prev => ({ ...prev, [insights.grantId]: insights }));
    setActiveTab(applyReturnTabRef.current);
  }, [connectionId]);

  const openGrantApply = useCallback((grant: GrantItem) => {
    applyReturnTabRef.current = "grants";
    setOpenAIApply(grantToApplyTarget(grant));
  }, []);

  const openEntitlementApply = useCallback((opp: Opportunity) => {
    applyReturnTabRef.current = "entitlements";
    setOpenAIApply(opportunityToApplyTarget(opp));
  }, []);

  const handleRerunApply = useCallback((target: ApplyTarget) => {
    setOpenAIApply(null);
    setApplyPanelKey(k => k + 1);
    setTimeout(() => setOpenAIApply(target), 50);
  }, []);

  const handleDismissInsight = useCallback((grantId: string) => {
    clearApplyInsight(connectionId, grantId);
    setApplyInsightsMap(prev => {
      const next = { ...prev };
      delete next[grantId];
      return next;
    });
  }, [connectionId]);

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

  // Xero check + auto-scan when connected
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const legacy = getLegacySessionIds(connectionId, sessionId);
        const params = new URLSearchParams({ connection_id: connectionId, legacy_session_ids: legacy.join(",") });
        const res = await fetch(`/api/xero/status?${params}`);
        if (!res.ok) {
          if (!cancelled) setBackendOffline(true);
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        setBackendOffline(false);
        const connected = Boolean(data.connected);
        setXeroConnected(connected);
        // Scan starts via DemoConnectFlow after intro — not immediately here
        if (connected && !showDemoFlow && !didAutoScanRef.current) {
          didAutoScanRef.current = true;
          setTimeout(() => runScan(false), 300);
        }
      } catch {
        if (!cancelled) setBackendOffline(true);
      }
    };
    check();
    if (window.location.search.includes("xero=connected")) {
      window.history.replaceState({}, "", "/aria");
    }
    return () => { cancelled = true; };
  }, [connectionId, sessionId, runScan, showDemoFlow]);

  const handleDemoFlowComplete = useCallback(() => {
    markDemoFlowComplete();
    setShowDemoFlow(false);
  }, []);

  const handleDemoBeginScan = useCallback(() => {
    runScan(false);
  }, [runScan]);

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
  const grantStats = grantRevealStats(grants);
  const topGrants = summableGrants(grants, 3);
  const grantTotal = grantStats.poundTotal;
  const cashInBank = getCashInBank(cash);
  const totalAR = getCashflowTotal(cash);
  const bills90d = cash?.upcoming_payables?.total_due_90_days ?? 0;

  return (
    <>
      {showDemoFlow && (
        <DemoConnectFlow
          connectionId={connectionId}
          xeroConnected={xeroConnected}
          backendOffline={backendOffline}
          profile={profile as Record<string, unknown> | null}
          scanning={scanning}
          hasResults={hasResults}
          steps={steps}
          onBeginScan={handleDemoBeginScan}
          onComplete={handleDemoFlowComplete}
        />
      )}

      {/* Scanning overlay — after demo flow, during full scan */}
      {scanning && !hasResults && !showDemoFlow && (
        <ScanOverlay steps={steps} companyName={companyNameStr} />
      )}

      {/* Big reveal */}
      {showReveal && hasResults && !revealDismissed && (
        <BigReveal
          key={`reveal-${scan?.total_estimated_gbp ?? 0}-${grants?.grants_matched ?? 0}-${cash?.receivables?.total_expected ?? 0}`}
          scan={scan} grants={grants} cash={cash}
          onDismiss={() => { setShowReveal(false); setRevealDismissed(true); }}
        />
      )}

      <div className="flex h-full min-h-0 flex-1 flex-col">
        {/* Header */}
        <header className="shrink-0 border-b border-white/[0.06] bg-[#0a0a0c]/90 backdrop-blur-md px-4 py-3 sm:px-6">
          <div className="mx-auto flex w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/30 to-blue-600/20 ring-1 ring-violet-500/30">
              <Sparkles className="size-4 text-violet-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-[0.15em] text-white">{ARIA_NAME}</h1>
                {companyNameStr && <span className="text-xs text-zinc-600">— {companyNameStr}</span>}
                <span className="text-[9px] font-semibold uppercase tracking-wider text-violet-400/70 border border-violet-500/20 bg-violet-500/10 px-1.5 py-0.5 rounded-full">
                  Orchestrator
                </span>
              </div>
              <p className="text-xs text-zinc-500">{ARIA_SUBTITLE} · HMRC · Grants · Cash</p>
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

            {/* Backend offline — common cause of empty dashboard */}
            {backendOffline && !hasResults && (
              <div className="mx-auto max-w-md px-6 pt-16 pb-10 text-center">
                <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-amber-500/10 ring-1 ring-amber-500/25 mx-auto">
                  <AlertCircle className="size-8 text-amber-400" />
                </div>
                <h2 className="text-xl font-bold text-white">Backend not running</h2>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                  Xero may already be connected, but {ARIA_NAME} needs the Python API on port 8000 to load your scan.
                  Start it in a terminal, then refresh this page.
                </p>
                <code className="mt-4 block rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-left text-[11px] text-zinc-300">
                  .venv312/bin/uvicorn app.main:app --port 8000
                </code>
              </div>
            )}

            {/* Connected — scan loading */}
            {!backendOffline && xeroConnected && !hasResults && scanning && (
              <div className="flex flex-col items-center px-6 pt-16 pb-10 text-center">
                <Loader2 className="size-10 text-violet-400 animate-spin mb-4" />
                <h2 className="text-xl font-bold text-white">Xero connected — loading scan…</h2>
                <p className="mt-2 text-sm text-zinc-400 max-w-sm">
                  Pulling Demo Company data from cache. This usually takes a few seconds.
                </p>
              </div>
            )}

            {/* Connected but scan failed to load */}
            {!backendOffline && xeroConnected && !hasResults && !scanning && (
              <div className="flex flex-col items-center px-6 pt-16 pb-10 text-center">
                <CheckCircle2 className="size-10 text-emerald-400 mb-4" />
                <h2 className="text-xl font-bold text-white">Xero connected</h2>
                <p className="mt-2 text-sm text-zinc-400 max-w-sm">
                  Your dashboard is empty — run a scan to populate grants and entitlements.
                </p>
                <button onClick={() => runScan(true)}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white hover:bg-violet-500 transition-colors">
                  <RotateCcw className="size-4" /> Run scan now
                </button>
              </div>
            )}

            {/* Not connected landing */}
            {!backendOffline && !xeroConnected && !hasResults && (
              <div className="flex flex-col items-center px-6 pt-16 pb-10 text-center">
                <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-blue-600/10 ring-1 ring-violet-500/20">
                  <Sparkles className="size-8 text-violet-400" />
                </div>
                <h2 className="text-2xl font-bold text-white">Meet {ARIA_NAME}.</h2>
                <p className="mt-2 text-sm text-zinc-400 max-w-sm leading-relaxed">
                  {ARIA_SUBTITLE}. Connect Xero and {ARIA_NAME} orchestrates a 4-step investigation — HMRC entitlements,
                  global grants, and your exact cash position — all from live Xero data.
                </p>
                <a href={`/api/xero/connect?connection_id=${connectionId}`}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white hover:bg-violet-500 transition-colors shadow-lg shadow-violet-500/20">
                  <Link2 className="size-4" /> Connect Xero — {ARIA_NAME} scans instantly
                </a>
              </div>
            )}

            {/* Scanning in-progress (with results already from prev run) */}
            {scanning && hasResults && (
              <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8 pt-4">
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
              <div className="mx-auto w-full max-w-[1400px] px-4 sm:px-6 lg:px-8">
                {/* Three-column banner: claim vs cashflow vs apply */}
                <div className="mt-5 mb-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button type="button" onClick={() => setOpenSummary("claim")}
                    className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-900/20 to-emerald-900/5 px-5 py-5 text-left transition-all hover:border-emerald-500/35 hover:scale-[1.02] active:scale-[0.99] cursor-pointer">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400/70 mb-2">Yours to claim</p>
                    <p className="text-4xl font-extrabold text-white tracking-tight">{fmt(entitlementTotal)}</p>
                    <p className="text-xs text-zinc-500 mt-2">
                      {scan ? `${scan.total_matches} HMRC & statutory entitlement${scan.total_matches !== 1 ? "s" : ""}` : "entitlements"}
                    </p>
                    <p className="text-[10px] text-emerald-400/60 mt-1">✓ Confirmed from your Xero data</p>
                  </button>
                  <button type="button" onClick={() => setOpenSummary("cashflow")}
                    className="rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-900/20 to-indigo-900/5 px-5 py-5 text-left transition-all hover:border-indigo-500/35 hover:scale-[1.02] active:scale-[0.99] cursor-pointer">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-400/70 mb-2">Cashflow</p>
                    <p className="text-4xl font-extrabold text-white tracking-tight">{fmt(totalAR)}</p>
                    <p className="text-xs text-zinc-500 mt-2">
                      {cash?.receivables?.count ?? 0} outstanding invoice{(cash?.receivables?.count ?? 0) !== 1 ? "s" : ""}
                    </p>
                    <p className="text-[10px] text-indigo-400/60 mt-1">
                      {cashInBank > 0 ? `${fmt(cashInBank)} in bank · ` : ""}chase to recover
                    </p>
                  </button>
                  <button type="button" onClick={() => setOpenSummary("grants")}
                    className="rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-900/20 to-violet-900/5 px-5 py-5 text-left transition-all hover:border-violet-500/35 hover:scale-[1.02] active:scale-[0.99] cursor-pointer">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-violet-400/70 mb-2">Available to apply for</p>
                    <p className="text-4xl font-extrabold text-white tracking-tight">
                      {grantTotal > 0 ? fmt(grantTotal) : grantStats.count}
                    </p>
                    <p className="text-xs text-zinc-500 mt-2">
                      {grantTotal > 0
                        ? `${grantStats.count} funding option${grantStats.count !== 1 ? "s" : ""} matched`
                        : `${grantStats.count} funding option${grantStats.count !== 1 ? "s" : ""} matched`}
                    </p>
                    <p className="text-[10px] text-violet-400/60 mt-1">
                      {grantTotal > 0 ? `${fmt(grantTotal)} in typical awards` : "grants, loans & schemes"}
                    </p>
                  </button>
                </div>

                {/* Tabs — full-width segmented control */}
                <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/[0.06] bg-zinc-900/40 p-1 mb-5">
                  {tabs.map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                      className={`py-2.5 px-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5
                        ${activeTab === tab.id
                          ? "bg-violet-600/20 text-violet-300 shadow-sm border border-violet-500/25"
                          : "text-zinc-600 hover:text-zinc-400 hover:bg-white/[0.03]"}`}>
                      <span className="truncate">{tab.label}</span>
                      {tab.count !== undefined && tab.count > 0 && (
                        <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold shrink-0
                          ${activeTab === tab.id ? "bg-violet-500/30 text-violet-300" : "bg-zinc-800 text-zinc-500"}`}>
                          {tab.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {/* Tab content */}
                <div className="pb-6 space-y-4">
                  {activeTab === "overview" && (
                    <div className="space-y-5">
                      {Object.keys(applyInsightsMap).length > 0 && (
                        <ApplySessionSummaryBanner
                          insights={Object.values(applyInsightsMap)}
                          onViewGrant={() => setActiveTab("grants")}
                        />
                      )}
                      <XeroKpiStrip profile={profile as Record<string, unknown> | null} scan={scan} cash={cash} />
                      <ActionQueuePanel
                        items={buildActionQueue(scan, grants, cash)}
                        onGoTab={setActiveTab}
                        onAIApply={openGrantApply}
                        grants={grants?.matched_grants.filter(isDisplayableGrant)}
                      />
                      <ChartsStrip scan={scan} grants={grants} cash={cash} />
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {cash && <RecoverCashPreview cash={cash} onGoTab={() => setActiveTab("cash")} />}
                        {scan && scan.matched_entitlements.length > 0 && (
                          <ClaimTodayPreview scan={scan} onGoTab={() => setActiveTab("entitlements")} />
                        )}
                      </div>
                      <PlTrendPanel profile={profile as Record<string, unknown> | null} />
                    </div>
                  )}

                  {activeTab === "grants" && (
                    <>
                      {grants && grants.matched_grants.length > 0 ? (
                        <>
                          <GrantXeroContext profile={profile as Record<string, unknown> | null} grants={grants} />
                          <div className="rounded-xl border border-white/[0.06] bg-zinc-900/40 px-4 py-3 -mt-1 mb-3 space-y-2">
                            <p className="text-xs text-zinc-400">
                              <span className="font-semibold text-zinc-200">{grants.grants_matched} matched</span>
                              {" "}of{" "}
                              <span className="font-semibold text-zinc-200">{grants.total_programmes_searched ?? grants.matched_grants.length}</span>
                              {" "}programmes searched ({grants.pools_searched.map(p => POOL_FLAGS[p] ?? p).join(" ")}) · {grants.scan_date}
                            </p>
                            {grants.data_note && (
                              <p className="text-[10px] text-zinc-600 leading-relaxed">{grants.data_note}</p>
                            )}
                            {(grants.sources_catalog ?? []).length > 0 && (
                              <p className="text-[10px] text-zinc-600">
                                Sources: {grants.sources_catalog!.map(s => `${s.name} (${s.programmes})`).join(" · ")}
                              </p>
                            )}
                            {(grants.grants_considered ?? 0) > 0 && (
                              <p className="text-[10px] text-amber-600/70">
                                {(grants.grants_considered ?? 0)} near-miss programmes didn&apos;t pass eligibility — expand a fresh scan after connecting payroll for more matches.
                              </p>
                            )}
                          </div>
                          <div className="space-y-3">
                            {(() => {
                              const { grouped, other } = groupMatchedGrants(grants.matched_grants);
                              return (
                                <>
                                  {GRANT_GROUPS.map(grp => (
                                    <GrantGroupSection key={grp.key} group={grp}
                                      grants={grouped[grp.key] ?? []}
                                      connectionId={connectionId}
                                      onAction={handleSend}
                                      onStartJourney={(id, name) => setOpenJourney({ id, name })}
                                      onAIApply={openGrantApply}
                                      applyInsights={applyInsightsMap}
                                      onRerunApply={g => handleRerunApply(grantToApplyTarget(g))}
                                      onDismissInsight={handleDismissInsight} />
                                  ))}
                                  {other.map(g => (
                                    <GrantCard key={g.id} grant={g} connectionId={connectionId}
                                      onAction={handleSend}
                                      onStartJourney={(id, name) => setOpenJourney({ id, name })}
                                      onAIApply={openGrantApply}
                                      applyInsight={applyInsightsMap[g.id]}
                                      onRerunApply={g => handleRerunApply(grantToApplyTarget(g))}
                                      onDismissInsight={handleDismissInsight} />
                                  ))}
                                  <ConsideredGrantsSection grants={grants.considered_grants ?? []} />
                                </>
                              );
                            })()}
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
                          <EntitlementsSummary scan={scan} />
                          <div className="space-y-3">
                            {scan.matched_entitlements.map(opp => (
                              <EntitlementCard key={opp.id} opp={opp} onAction={handleSend}
                                onHowToClaim={setOpenClaimHowTo}
                                onStartJourney={(id, name) => setOpenJourney({ id, name })}
                                onAIApply={openEntitlementApply}
                                applyInsight={applyInsightsMap[opp.id]}
                                onRerunApply={o => handleRerunApply(opportunityToApplyTarget(o))}
                                onDismissInsight={handleDismissInsight} />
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
                        <div className="space-y-4">
                          <CashCard cash={cash} onAction={handleSend} />
                          <TopCustomersPanel cash={cash} />
                          <ChartsStrip scan={null} grants={null} cash={cash} />
                        </div>
                      ) : (
                        <p className="text-sm text-zinc-600 text-center py-8">No cash analysis yet — run a scan to check.</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Chat sidebar — hidden for demo; use Apply with AI instead */}
          {SHOW_CHAT && (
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
          )}
        </div>

        {/* Mobile input — hidden for demo */}
        {SHOW_CHAT && (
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
        )}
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

      {openClaimHowTo && (
        <ClaimHowTo
          title={openClaimHowTo.name}
          category={openClaimHowTo.category}
          estimatedValue={openClaimHowTo.estimated_gbp_value}
          plainEnglish={openClaimHowTo.plain_english}
          steps={buildClaimSteps(openClaimHowTo.category, {
            name: openClaimHowTo.name,
            application_url: openClaimHowTo.application_url,
            learn_more_url: openClaimHowTo.learn_more_url,
          })}
          learnMoreUrl={openClaimHowTo.learn_more_url}
          applicationUrl={openClaimHowTo.application_url}
          eligibilityNotes={openClaimHowTo.eligibility_notes}
          onClose={() => setOpenClaimHowTo(null)}
        />
      )}

      {openAIApply && (
        <AIApplyPanel
          key={`apply-${openAIApply.id}-${applyPanelKey}`}
          grant={{
            id: openAIApply.id,
            name: openAIApply.name,
            apply_url: openAIApply.apply_url,
            description: openAIApply.description,
            eligibility_reasons: openAIApply.eligibility_reasons,
            confidence_pct: openAIApply.confidence_pct,
          }}
          connectionId={connectionId}
          onClose={() => { setOpenAIApply(null); setActiveTab(applyReturnTabRef.current); }}
          onComplete={handleApplyComplete}
          onRerun={() => openAIApply && handleRerunApply(openAIApply)}
        />
      )}

      {openSummary && (
        <SummaryPanel
          kind={openSummary}
          onClose={() => setOpenSummary(null)}
          onGoToTab={setActiveTab}
          onAIApply={(g) => {
            const full = grants?.matched_grants.find(m => m.id === g.id);
            if (full) openGrantApply(full);
          }}
          entitlementTotal={entitlementTotal}
          entitlements={scan?.matched_entitlements}
          grantTotal={grantTotal}
          grantCount={grantStats.count}
          grants={grants?.matched_grants.filter(isDisplayableGrant)}
          cashflowTotal={totalAR}
          cashInBank={cashInBank}
          invoiceCount={cash?.receivables?.count ?? 0}
          overdueTotal={cash?.receivables?.overdue_total ?? 0}
        />
      )}
    </>
  );
}

// ─── Shell (handles stable IDs before hydration) ──────────────────────────────

export function AriaChat() {
  const [sessionId,      setSessionId]      = useState<string | null>(null);
  const [connectionId,   setConnectionId]   = useState<string | null>(null);
  const [initialMessages,setInitialMessages]= useState<UIMessage[] | null>(SHOW_CHAT ? null : []);
  const [showIntro, setShowIntro] = useState<boolean | null>(null);
  const [showXeroAuth, setShowXeroAuth] = useState(false);

  useEffect(() => { setSessionId(getOrCreateSessionId()); }, []);
  useEffect(() => { setConnectionId(getOrCreateConnectionId()); }, []);
  useEffect(() => { setShowIntro(!hasSeenAriaIntro()); }, []);
  useEffect(() => {
    if (!SHOW_CHAT || !sessionId) return;
    let cancelled = false;
    loadMessages(`aria-${sessionId}`).then(msgs => {
      if (cancelled) return;
      // Strip tool parts to avoid duplicate-tool-id IntegrityError on replay
      const safe = msgs.filter(m => m.parts.every(p => !p.type.startsWith("tool-")));
      setInitialMessages(safe);
    });
    return () => { cancelled = true; };
  }, [sessionId]);

  if (!sessionId || !connectionId || initialMessages === null || showIntro === null) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <span className="size-2 animate-pulse rounded-full bg-violet-500" /> Loading {ARIA_NAME}…
        </div>
      </div>
    );
  }

  if (showIntro) {
    return (
      <AriaIntro
        onComplete={() => {
          setShowIntro(false);
          setShowXeroAuth(true);
        }}
      />
    );
  }

  if (showXeroAuth) {
    return <XeroAuthGate onComplete={() => setShowXeroAuth(false)} />;
  }

  return <AriaInner sessionId={sessionId} connectionId={connectionId} initialMessages={initialMessages} />;
}
