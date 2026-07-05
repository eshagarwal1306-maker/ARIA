"use client";

import { AlertTriangle, ArrowRight, Check, CheckCircle2, Flame, Zap } from "lucide-react";

export type DashTab = "overview" | "grants" | "entitlements" | "cash";

export type UrgentActionItem = {
  id: string;
  priority: number;
  title: string;
  detail: string;
  value?: string;
  accent: "red" | "amber" | "emerald" | "violet" | "indigo";
  tab?: DashTab;
  grantId?: string;
  entId?: string;
};

const ACCENT: Record<UrgentActionItem["accent"], { border: string; bg: string; text: string }> = {
  red:     { border: "border-red-500/45",     bg: "bg-red-500/10",     text: "text-red-400" },
  amber:   { border: "border-amber-500/45",   bg: "bg-amber-500/10",   text: "text-amber-400" },
  emerald: { border: "border-emerald-500/40", bg: "bg-emerald-500/10", text: "text-emerald-400" },
  violet:  { border: "border-violet-500/40",  bg: "bg-violet-500/10",  text: "text-violet-400" },
  indigo:  { border: "border-indigo-500/40",  bg: "bg-indigo-500/10",  text: "text-indigo-400" },
};

export function UrgentActionsPanel({
  items,
  onAction,
  onMarkDone,
}: {
  items: UrgentActionItem[];
  onAction: (item: UrgentActionItem) => void;
  onMarkDone: (id: string) => void;
}) {
  if (!items.length) {
    return (
      <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 flex items-center gap-3">
        <CheckCircle2 className="size-5 text-emerald-400 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-emerald-300">No urgent actions</p>
          <p className="text-[11px] text-zinc-500">You&apos;re on top of everything from this scan.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl border border-red-500/35 bg-gradient-to-br from-red-950/50 via-[#0c0a0a] to-zinc-950/80 overflow-hidden shadow-lg shadow-red-900/20">
      <div className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-red-600/10 blur-3xl" />
      <div className="relative px-4 py-3.5 border-b border-red-500/20 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative flex size-8 items-center justify-center rounded-lg bg-red-500/20 ring-1 ring-red-500/40">
            <Flame className="size-4 text-red-400" />
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-red-500 animate-pulse" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-black uppercase tracking-[0.25em] text-red-400">
                Urgent — act now
              </p>
              <span className="rounded-full bg-red-500/25 border border-red-500/40 px-2 py-0.5 text-[10px] font-bold text-red-300 tabular-nums">
                {items.length}
              </span>
            </div>
            <p className="text-[10px] text-zinc-500 mt-0.5">Tap to act · ✓ when done</p>
          </div>
        </div>
        <AlertTriangle className="size-5 text-amber-500/80 shrink-0 animate-pulse" />
      </div>
      <div className="relative divide-y divide-red-500/10">
        {items.map((item, i) => {
          const a = ACCENT[item.accent];
          const critical = item.priority >= 90;
          return (
            <div key={item.id} className={`flex items-stretch ${critical ? "bg-red-500/[0.04]" : ""}`}>
              <div className={`w-1 shrink-0 ${critical ? "bg-red-500" : "bg-amber-500/60"}`} />
              <div className="flex flex-1 items-center gap-3 px-4 py-3.5 min-w-0 group">
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-full border ${a.border} ${a.bg} ${a.text}`}>
                  {critical ? <Zap className="size-3.5" /> : <span className="text-[11px] font-black">{i + 1}</span>}
                </span>
                <button type="button" onClick={() => onAction(item)} className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-bold text-white truncate">{item.title}</p>
                  <p className="text-[11px] text-zinc-500 truncate mt-0.5">{item.detail}</p>
                </button>
                {item.value && <p className={`text-base font-black tabular-nums shrink-0 ${a.text}`}>{item.value}</p>}
                <button type="button" onClick={() => onAction(item)} className="shrink-0 p-2 text-zinc-600 hover:text-red-300" aria-label="Open">
                  <ArrowRight className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onMarkDone(item.id)}
                  title="Mark done"
                  className="shrink-0 rounded-lg border border-zinc-700/80 bg-zinc-900/60 p-2 text-zinc-500 hover:border-emerald-500/40 hover:text-emerald-400"
                  aria-label="Mark done"
                >
                  <Check className="size-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
