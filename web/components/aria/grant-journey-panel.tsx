"use client";

import {
  CheckCircle2, ChevronRight, Circle, Clock, Copy, ExternalLink,
  FileText, Loader2, Sparkles, X,
} from "lucide-react";
import { useState } from "react";

export type JourneyStatus = "not_started" | "in_progress" | "submitted" | "decision";

export interface GrantDraft {
  grant_id: string;
  grant_name: string;
  company: string;
  confidence_pct: number;
  eligibility_evidence: { field: string; value: any; source: string }[];
  prefilled_sections: {
    id: string; title: string; description: string;
    draft: string; word_limit: number; from_xero: boolean;
  }[];
  missing_fields: { section: string; reason: string; guidance: string }[];
  checklist: { step: number; action: string; url: string | null; time: string }[];
  typical_timeline_weeks: number;
  success_rate_pct: number;
  xero_fields_used: number;
  next_action: string;
}

interface GrantJourneyPanelProps {
  grantId: string;
  grantName: string;
  connectionId: string;
  onClose: () => void;
  onAskAria: (msg: string) => void;
}

const STATUS_STEPS: { key: JourneyStatus; label: string; emoji: string }[] = [
  { key: "not_started", label: "Not started", emoji: "·" },
  { key: "in_progress", label: "In progress",  emoji: "✏️" },
  { key: "submitted",   label: "Submitted",    emoji: "📤" },
  { key: "decision",    label: "Decision",     emoji: "🎯" },
];

function useLocalJourneyStatus(grantId: string) {
  const key = `aria_grant_status_${grantId}`;
  const [status, setStatusState] = useState<JourneyStatus>(() => {
    if (typeof window === "undefined") return "not_started";
    return (localStorage.getItem(key) as JourneyStatus) ?? "not_started";
  });
  const setStatus = (s: JourneyStatus) => { localStorage.setItem(key, s); setStatusState(s); };
  return [status, setStatus] as const;
}

export function GrantJourneyPanel({ grantId, grantName, connectionId, onClose, onAskAria }: GrantJourneyPanelProps) {
  const [draft, setDraft] = useState<GrantDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "steps" | "draft">("overview");
  const [status, setStatus] = useLocalJourneyStatus(grantId);
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [editedSections, setEditedSections] = useState<Record<string, string>>({});

  const loadDraft = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/aria/grant-draft?grant_id=${encodeURIComponent(grantId)}&connection_id=${encodeURIComponent(connectionId)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.error) setError(data.error);
        else { setDraft(data); setStatus("in_progress"); setActiveTab("overview"); }
      } else {
        setError("Could not generate draft — run a full scan first.");
      }
    } catch (e) {
      setError("Failed to generate draft.");
    } finally {
      setLoading(false);
    }
  };

  const copySection = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedSection(id);
    setTimeout(() => setCopiedSection(null), 2000);
  };

  const confColor = (p: number) => p >= 75 ? "text-emerald-400" : p >= 50 ? "text-amber-400" : "text-orange-400";
  const confBar   = (p: number) => p >= 75 ? "bg-emerald-400" : p >= 50 ? "bg-amber-400" : "bg-orange-400";

  const statusIdx = STATUS_STEPS.findIndex(s => s.key === status);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center sm:p-6 p-0">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-4xl h-full sm:h-auto sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-white/[0.08] bg-[#0f0f11] shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="size-4 text-violet-400 shrink-0" />
              <p className="text-[10px] font-bold uppercase tracking-wider text-violet-400/70">Grant Journey</p>
            </div>
            <h2 className="text-base font-bold text-white leading-tight truncate">{grantName}</h2>
            {draft && (
              <p className="text-[10px] text-zinc-600 mt-0.5">{draft.company} · {draft.xero_fields_used} data points from Xero</p>
            )}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-300 shrink-0">
            <X className="size-4" />
          </button>
        </div>

        {/* Progress tracker */}
        <div className="px-5 py-3 border-b border-white/[0.05] flex items-center gap-1">
          {STATUS_STEPS.map((step, i) => {
            const isDone = i < statusIdx;
            const isCurrent = i === statusIdx;
            return (
              <div key={step.key} className="flex items-center gap-1">
                <button onClick={() => setStatus(step.key)}
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors
                    ${isCurrent ? "bg-violet-500/20 text-violet-300 border border-violet-500/30" :
                      isDone    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" :
                                  "text-zinc-700 border border-zinc-800/80"}`}>
                  {isDone ? <CheckCircle2 className="size-3" /> : <Circle className="size-3" />}
                  {step.label}
                </button>
                {i < STATUS_STEPS.length - 1 && <ChevronRight className="size-3 text-zinc-800 shrink-0" />}
              </div>
            );
          })}
        </div>

        {/* Tabs — only show when draft exists */}
        {draft && (
          <div className="flex border-b border-white/[0.05] px-5">
            {(["overview", "steps", "draft"] as const).map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`py-2.5 mr-5 text-xs font-semibold capitalize border-b-2 transition-colors
                  ${activeTab === tab ? "border-violet-500 text-violet-400" : "border-transparent text-zinc-600 hover:text-zinc-400"}`}>
                {tab === "overview" ? "Eligibility" : tab === "steps" ? "How to apply" : "AI draft"}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5">

          {/* No draft yet */}
          {!draft && !loading && (
            <div className="flex flex-col items-center py-12 text-center max-w-sm mx-auto">
              <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-violet-500/10 ring-1 ring-violet-500/20">
                <FileText className="size-7 text-violet-400" />
              </div>
              <p className="text-base font-bold text-zinc-200">Generate your application pack</p>
              <p className="text-sm text-zinc-500 mt-2 leading-relaxed">
                Aria reads your Xero data and pre-fills everything she can — so you start with a real draft, not a blank page.
              </p>
              {error && (
                <p className="text-xs text-red-400 mt-3 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>
              )}
              <button onClick={loadDraft}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-bold text-white hover:bg-violet-500 transition-colors shadow-lg shadow-violet-500/20">
                <Sparkles className="size-4" /> Generate from Xero data
              </button>
              <p className="text-[10px] text-zinc-700 mt-3">Uses your real company data — no blank forms</p>
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center py-12 text-center">
              <Loader2 className="size-8 text-violet-400 animate-spin mb-3" />
              <p className="text-sm font-semibold text-zinc-300">Reading your Xero data…</p>
              <p className="text-xs text-zinc-600 mt-1">Pre-filling your application from real financials</p>
            </div>
          )}

          {/* OVERVIEW TAB — eligibility + readiness */}
          {draft && activeTab === "overview" && (
            <div className="space-y-4">
              {/* Readiness score — simple and clear */}
              <div className="rounded-xl bg-zinc-900/60 border border-white/[0.06] p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-sm font-bold text-zinc-100">Application readiness</p>
                    <p className="text-xs text-zinc-500 mt-0.5">Based on data we found in your Xero account</p>
                  </div>
                  <p className={`text-4xl font-extrabold ${confColor(draft.confidence_pct)}`}>{draft.confidence_pct}%</p>
                </div>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-700 ${confBar(draft.confidence_pct)}`}
                    style={{ width: `${draft.confidence_pct}%` }} />
                </div>
                <div className="mt-3 flex gap-4 text-xs text-zinc-600">
                  <span className="text-emerald-400">✓ {draft.xero_fields_used} things confirmed from Xero</span>
                  {draft.missing_fields.length > 0 && (
                    <span className="text-amber-400">⚠ {draft.missing_fields.length} things you need to add</span>
                  )}
                </div>
              </div>

              {/* Timeline + success rate */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/[0.06] bg-zinc-900/40 p-4 text-center">
                  <p className="text-[9px] text-zinc-600 uppercase tracking-wide mb-1">Time to decision</p>
                  <p className="text-2xl font-bold text-white">
                    {draft.typical_timeline_weeks === 0 ? "Same day" : `${draft.typical_timeline_weeks}w`}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-zinc-900/40 p-4 text-center">
                  <p className="text-[9px] text-zinc-600 uppercase tracking-wide mb-1">Approval rate</p>
                  <p className="text-2xl font-bold text-white">{draft.success_rate_pct}%</p>
                </div>
              </div>

              {/* What Xero confirmed — simple list */}
              <div className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-4">
                <p className="text-xs font-bold text-emerald-400 mb-3">What we confirmed from Xero ✓</p>
                <div className="space-y-2">
                  {draft.eligibility_evidence.map((e, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500">{e.field}</span>
                      <span className="font-semibold text-zinc-200">{String(e.value)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* What's missing — clear action items */}
              {draft.missing_fields.length > 0 && (
                <div className="rounded-xl border border-amber-500/15 bg-amber-500/5 p-4">
                  <p className="text-xs font-bold text-amber-400 mb-3">What you still need to add ⚠</p>
                  <div className="space-y-2.5">
                    {draft.missing_fields.map((f, i) => (
                      <div key={i}>
                        <p className="text-xs font-semibold text-zinc-300">{f.section}</p>
                        <p className="text-[11px] text-zinc-600 mt-0.5">{f.guidance}</p>
                        <button onClick={() => onAskAria(`Help me write the "${f.section}" section for the ${grantName} application`)}
                          className="mt-1 text-[10px] text-violet-400 hover:text-violet-300 flex items-center gap-1">
                          <Sparkles className="size-3" /> Let Aria help write it
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* CTA */}
              <button onClick={() => setActiveTab("steps")}
                className="w-full rounded-xl bg-violet-600 py-3 text-sm font-bold text-white hover:bg-violet-500 transition-colors">
                See step-by-step guide →
              </button>
            </div>
          )}

          {/* STEPS TAB */}
          {draft && activeTab === "steps" && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-600 mb-1">
                Follow these steps in order · est. total: {draft.checklist.reduce((s, c) => s, 0)} steps
              </p>
              {draft.checklist.map((item, i) => (
                <div key={i} className="flex items-start gap-4 rounded-xl border border-white/[0.05] bg-zinc-900/40 px-4 py-4">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-xs font-bold text-violet-400 mt-0.5">
                    {item.step}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-zinc-100 font-medium leading-snug">{item.action}</p>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-[11px] text-zinc-600 flex items-center gap-1">
                        <Clock className="size-3" /> {item.time}
                      </span>
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noopener noreferrer"
                          className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1">
                          Open portal <ExternalLink className="size-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              <button onClick={() => setActiveTab("draft")}
                className="w-full rounded-xl bg-violet-600 py-3 text-sm font-bold text-white hover:bg-violet-500 transition-colors mt-2">
                See your pre-filled draft →
              </button>
            </div>
          )}

          {/* DRAFT TAB — beautiful pre-filled sections */}
          {draft && activeTab === "draft" && (
            <div className="space-y-4">
              <p className="text-xs text-zinc-600">
                Pre-filled from your Xero data — edit each section, then copy and paste into the application portal.
              </p>
              {draft.prefilled_sections.map(section => {
                const text = editedSections[section.id] ?? section.draft;
                const isEmpty = text.startsWith("[TO COMPLETE");
                return (
                  <div key={section.id} className="rounded-xl border border-white/[0.07] bg-zinc-900/40 overflow-hidden">
                    {/* Section header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.05]">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-zinc-200">{section.title}</p>
                        {section.from_xero && !isEmpty && (
                          <span className="text-[9px] text-emerald-400 border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 rounded-full">
                            From Xero ✓
                          </span>
                        )}
                        {isEmpty && (
                          <span className="text-[9px] text-amber-400 border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 rounded-full">
                            Needs your input
                          </span>
                        )}
                      </div>
                      {!isEmpty && (
                        <button onClick={() => copySection(section.id, text)}
                          className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors">
                          {copiedSection === section.id
                            ? <><CheckCircle2 className="size-3 text-emerald-400" /> Copied</>
                            : <><Copy className="size-3" /> Copy</>}
                        </button>
                      )}
                    </div>
                    {/* Editable content */}
                    <div className="p-4">
                      {isEmpty ? (
                        <div className="space-y-2">
                          <p className="text-xs text-zinc-500">{section.description}</p>
                          <button onClick={() => onAskAria(`Write the "${section.title}" section for the ${grantName} application for ${draft.company}`)}
                            className="inline-flex items-center gap-2 rounded-lg bg-violet-500/15 border border-violet-500/25 px-3 py-2 text-xs font-semibold text-violet-300 hover:bg-violet-500/25 transition-colors">
                            <Sparkles className="size-3" /> Let Aria write this for me
                          </button>
                        </div>
                      ) : (
                        <textarea
                          value={text}
                          onChange={e => setEditedSections(prev => ({ ...prev, [section.id]: e.target.value }))}
                          rows={Math.max(3, Math.ceil(text.length / 80))}
                          className="w-full bg-transparent text-sm text-zinc-200 leading-relaxed focus:outline-none resize-none"
                          placeholder="Edit this section…"
                        />
                      )}
                    </div>
                    {/* Improve with Aria */}
                    {!isEmpty && (
                      <div className="px-4 pb-3">
                        <button onClick={() => onAskAria(`Improve this section for the ${grantName} application: "${text.slice(0, 120)}…"`)}
                          className="text-[10px] text-violet-500 hover:text-violet-400 flex items-center gap-1">
                          <Sparkles className="size-3" /> Make it stronger with Aria
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
