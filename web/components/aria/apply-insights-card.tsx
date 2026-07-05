"use client";

import { ArrowUpRight, Briefcase, CheckCircle2, ExternalLink, RotateCcw, Sparkles, X } from "lucide-react";
import type { StoredApplyInsights } from "@/lib/apply-insights-storage";

function fmt(n: number) {
  return `£${n.toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
}

/** Compact banner on Overview tab after an apply session */
export function ApplySessionSummaryBanner({
  insights,
  onViewGrant,
}: {
  insights: StoredApplyInsights[];
  onViewGrant: (grantId: string) => void;
}) {
  if (!insights.length) return null;

  return (
    <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/50 via-sky-950/20 to-zinc-900/40 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-indigo-500/20 bg-indigo-500/10 flex items-center gap-2">
        <CheckCircle2 className="size-4 text-indigo-400 shrink-0" />
        <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-300">
          Apply sessions complete
        </p>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {insights.map(insight => (
          <button
            key={insight.grantId}
            type="button"
            onClick={() => onViewGrant(insight.grantId)}
            className="w-full px-4 py-3.5 text-left hover:bg-indigo-500/[0.06] transition-colors flex items-center gap-4 group"
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-100 truncate">{insight.grantName}</p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {insight.company} · {insight.aiPrefilled.length} AI fields · {insight.accountantTasks.length} for accountant
              </p>
              {insight.qualifyingEstimate && (
                <p className="text-[11px] text-indigo-300/90 mt-1">
                  {fmt(insight.qualifyingEstimate.estimated_core_gbp)} qualifying core · relief draft{" "}
                  {fmt(insight.qualifyingEstimate.estimated_relief_range_gbp[0])}–
                  {fmt(insight.qualifyingEstimate.estimated_relief_range_gbp[1])}
                </p>
              )}
            </div>
            <ArrowUpRight className="size-4 text-indigo-500/60 group-hover:text-indigo-400 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function ApplyInsightsCard({
  insight,
  onRerun,
  onDismiss,
}: {
  insight: StoredApplyInsights;
  onRerun: () => void;
  onDismiss: () => void;
}) {
  const nextStep = insight.navigationGuide?.nextAction
    ?? "Copy Xero figures from below → your accountant files the claim";

  return (
    <div className="mt-4 rounded-xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/35 to-zinc-900/60 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-indigo-500/20 bg-indigo-500/10">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="size-4 text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wide text-indigo-300">
              Apply complete
            </p>
            <p className="text-[11px] text-zinc-400 truncate">{insight.company}</p>
          </div>
        </div>
        <button type="button" onClick={onDismiss} className="text-zinc-600 hover:text-zinc-400 p-0.5 shrink-0">
          <X className="size-3.5" />
        </button>
      </div>

      <div className="px-4 py-3 space-y-3">
        {insight.qualifyingEstimate && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-2 text-center">
              <p className="text-[8px] font-bold uppercase text-indigo-400/80">Core spend</p>
              <p className="text-sm font-bold text-white mt-0.5">
                {fmt(insight.qualifyingEstimate.estimated_core_gbp)}
              </p>
            </div>
            <div className="rounded-lg bg-zinc-800/60 border border-white/[0.06] px-2.5 py-2 text-center">
              <p className="text-[8px] font-bold uppercase text-zinc-500">Total expenses</p>
              <p className="text-sm font-bold text-zinc-300 mt-0.5">
                {fmt(insight.qualifyingEstimate.total_expenses_gbp)}
              </p>
            </div>
            <div className="rounded-lg bg-sky-500/10 border border-sky-500/20 px-2.5 py-2 text-center">
              <p className="text-[8px] font-bold uppercase text-sky-400/80">Relief draft</p>
              <p className="text-xs font-bold text-sky-200 mt-0.5 leading-tight">
                {fmt(insight.qualifyingEstimate.estimated_relief_range_gbp[0])}–
                {fmt(insight.qualifyingEstimate.estimated_relief_range_gbp[1])}
              </p>
            </div>
          </div>
        )}

        <div className="rounded-lg border border-violet-500/25 bg-violet-500/[0.06] px-3 py-2.5">
          <p className="text-[9px] font-bold uppercase text-violet-400 flex items-center gap-1 mb-2">
            <Sparkles className="size-3" /> AI pre-filled from Xero
          </p>
          <ul className="space-y-1.5">
            {insight.aiPrefilled.map((item, i) => (
              <li key={i} className="text-[11px] text-zinc-300">
                <span className="text-violet-300/90 font-medium">{item.label}:</span>{" "}
                <span className="text-zinc-400">{item.value}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5">
          <p className="text-[9px] font-bold uppercase text-amber-400 flex items-center gap-1 mb-2">
            <Briefcase className="size-3" /> Accountant must complete
          </p>
          <ul className="space-y-1.5">
            {insight.accountantTasks.map((item, i) => (
              <li key={i} className="text-[11px] text-zinc-400">
                <span className="text-amber-300/90 font-medium">{item.label}:</span> {item.value}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/[0.05] px-3 py-2">
          <p className="text-[9px] font-bold uppercase text-indigo-400">Next step</p>
          <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{nextStep}</p>
        </div>

        <div className="flex flex-wrap gap-2 pt-0.5">
          <div className="relative">
            <ArrowUpRight
              className="absolute -top-6 left-1/2 size-5 text-red-500 animate-bounce pointer-events-none"
              style={{ transform: "translateX(-50%) rotate(180deg)" }}
            />
            <a
              href={insight.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-[10px] font-bold text-white"
            >
              Official site <ExternalLink className="size-3" />
            </a>
          </div>
          <button
            type="button"
            onClick={onRerun}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-2 text-[10px] font-bold text-indigo-200"
          >
            <RotateCcw className="size-3" /> Rerun
          </button>
        </div>
      </div>
    </div>
  );
}
