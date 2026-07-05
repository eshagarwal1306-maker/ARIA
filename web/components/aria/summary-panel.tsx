"use client";

import { ArrowRight, CheckCircle2, X, Zap } from "lucide-react";
import { canAIApply } from "@/lib/grant-apply";

const fmt = (n: number) =>
  n >= 1_000_000 ? `£${(n / 1_000_000).toFixed(1)}M`
  : n >= 1_000   ? `£${(n / 1_000).toFixed(0)}k`
  : `£${n.toFixed(0)}`;

export type SummaryKind = "claim" | "cashflow" | "grants";

interface Entitlement {
  id: string; name: string; short_name: string; category: string;
  plain_english: string; estimated_gbp_value?: number;
}

interface GrantItem {
  id: string; name: string; description: string; category: string;
  typical_value_gbp?: number; max_value_gbp?: number | null;
  apply_url: string; timing: string; confidence_pct?: number;
  difficulty?: string;
}

interface SummaryPanelProps {
  kind: SummaryKind;
  onClose: () => void;
  onGoToTab?: (tab: "entitlements" | "grants" | "cash") => void;
  onAIApply?: (grant: GrantItem) => void;
  entitlementTotal?: number;
  entitlements?: Entitlement[];
  grantTotal?: number;
  grantCount?: number;
  grants?: GrantItem[];
  cashflowTotal?: number;
  cashInBank?: number;
  invoiceCount?: number;
  overdueTotal?: number;
}

const KIND_META: Record<SummaryKind, { title: string; color: string; border: string; bg: string }> = {
  claim:     { title: "Yours to claim",           color: "text-emerald-400", border: "border-emerald-500/25", bg: "bg-emerald-500/10" },
  cashflow:  { title: "Cashflow",                 color: "text-indigo-400",  border: "border-indigo-500/25",  bg: "bg-indigo-500/10"  },
  grants:    { title: "Available to apply for",   color: "text-violet-400",  border: "border-violet-500/25",  bg: "bg-violet-500/10"  },
};

const CAT_LABEL: Record<string, string> = {
  tax_relief: "Tax reliefs",
  innovation_grant: "Grants",
  government_grant: "Government",
  government_loan: "Loans",
  investment_scheme: "Investment",
};

export function SummaryPanel({
  kind, onClose, onGoToTab, onAIApply,
  entitlementTotal = 0, entitlements = [],
  grantTotal = 0, grantCount = 0, grants = [],
  cashflowTotal = 0, cashInBank = 0, invoiceCount = 0, overdueTotal = 0,
}: SummaryPanelProps) {
  const m = KIND_META[kind];

  const taxCount = grants.filter(g => g.category === "tax_relief").length;
  const grantComp = grants.filter(g => ["innovation_grant", "government_grant"].includes(g.category)).length;
  const bestMatch = grants.reduce((m, g) => Math.max(m, g.confidence_pct ?? 0), 0);
  const topGrants = [...grants].sort((a, b) => (b.confidence_pct ?? 0) - (a.confidence_pct ?? 0)).slice(0, 4);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border border-white/[0.08] bg-[#0f0f11] shadow-2xl overflow-hidden">

        <div className={`flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06] ${m.bg}`}>
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-wider ${m.color} mb-1`}>{m.title}</p>
            <p className="text-3xl font-extrabold text-white tabular-nums">
              {kind === "grants" && grantTotal <= 0 ? grantCount : fmt(kind === "claim" ? entitlementTotal : kind === "cashflow" ? cashflowTotal : grantTotal)}
            </p>
            {kind === "grants" && (
              <p className="text-xs text-zinc-500 mt-1">{grantCount} programmes matched from your Xero profile</p>
            )}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-300">
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">

          {kind === "claim" && (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Money your business is <strong className="text-emerald-300 font-semibold">already entitled to</strong> — confirmed from your Xero books.
              </p>
              <div className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 px-4 py-3">
                <p className="text-xs font-bold text-emerald-400 mb-2">Get this immediately</p>
                <ul className="space-y-2">
                  {entitlements.slice(0, 4).map(e => (
                    <li key={e.id} className="flex items-start gap-2 text-xs text-zinc-400">
                      <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span><strong className="text-zinc-200">{e.short_name}</strong> — {e.estimated_gbp_value ? fmt(e.estimated_gbp_value) : "value TBC"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}

          {kind === "cashflow" && (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Outstanding invoices from Xero — money clients owe you. Chase overdue first.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Outstanding invoices", val: fmt(cashflowTotal), sub: `${invoiceCount} invoices` },
                  { label: "Overdue to chase",     val: fmt(overdueTotal),  sub: overdueTotal > 0 ? "priority" : "none overdue" },
                  { label: "Cash in bank",         val: fmt(cashInBank),    sub: "confirmed" },
                ].map(item => (
                  <div key={item.label} className="rounded-xl border border-white/[0.06] bg-zinc-900/50 px-3 py-3">
                    <p className="text-[9px] text-zinc-600 uppercase tracking-wide">{item.label}</p>
                    <p className="text-xl font-bold text-white mt-0.5">{item.val}</p>
                    <p className="text-[10px] text-zinc-600">{item.sub}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          {kind === "grants" && (
            <>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Competitive grants, tax reliefs, and investment schemes — matched to your Xero profile. Use <strong className="text-violet-300">Apply with AI</strong> for the agentic pathway.
              </p>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "Matched", val: String(grantCount), sub: "programmes" },
                  { label: "Tax reliefs", val: String(taxCount), sub: "via CT600 / payroll" },
                  { label: "Competitive", val: String(grantComp), sub: "grants & loans" },
                  { label: "Best match", val: bestMatch ? `${bestMatch}%` : "—", sub: "confidence" },
                ].map(item => (
                  <div key={item.label} className="rounded-xl border border-violet-500/15 bg-violet-500/5 px-3 py-2.5">
                    <p className="text-[9px] text-zinc-600 uppercase">{item.label}</p>
                    <p className="text-lg font-bold text-white">{item.val}</p>
                    <p className="text-[9px] text-zinc-600">{item.sub}</p>
                  </div>
                ))}
              </div>

              {grantTotal > 0 && (
                <p className="text-xs text-violet-400/90 text-center py-1">
                  {fmt(grantTotal)} typical value across summable programmes
                </p>
              )}

              <div className="space-y-2">
                {topGrants.map(g => (
                  <div key={g.id} className="rounded-xl border border-white/[0.06] bg-zinc-900/50 px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[9px] font-bold uppercase text-violet-400/70">
                          {CAT_LABEL[g.category] ?? g.category}
                        </span>
                        <p className="text-sm font-semibold text-zinc-100 mt-0.5">{g.name.split("—")[0].trim()}</p>
                      </div>
                      <div className="text-right shrink-0">
                        {g.typical_value_gbp ? (
                          <span className="text-sm font-bold text-violet-400">{fmt(g.typical_value_gbp)}</span>
                        ) : g.max_value_gbp ? (
                          <span className="text-[10px] text-zinc-500">up to {fmt(g.max_value_gbp)}</span>
                        ) : (
                          <span className="text-[10px] text-zinc-500">tax relief</span>
                        )}
                        {g.confidence_pct != null && (
                          <p className="text-[10px] text-emerald-400 mt-0.5">{g.confidence_pct}%</p>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1.5 line-clamp-2">{g.description}</p>
                    {onAIApply && canAIApply(g) && (
                      <button
                        type="button"
                        onClick={() => { onAIApply(g); onClose(); }}
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700/60 hover:bg-emerald-600/70 px-3 py-1.5 text-[10px] font-bold text-white"
                      >
                        <Zap className="size-3" /> Apply with AI
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {onGoToTab && (
          <div className="shrink-0 px-5 py-4 border-t border-white/[0.06] flex gap-2">
            <button
              onClick={() => { onGoToTab(kind === "claim" ? "entitlements" : kind === "cashflow" ? "cash" : "grants"); onClose(); }}
              className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white ${kind === "claim" ? "bg-emerald-600 hover:bg-emerald-500" : kind === "cashflow" ? "bg-indigo-600 hover:bg-indigo-500" : "bg-violet-600 hover:bg-violet-500"} transition-colors`}
            >
              View full {kind === "claim" ? "entitlements" : kind === "cashflow" ? "cash position" : "grants"} <ArrowRight className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
