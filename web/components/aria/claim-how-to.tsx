"use client";

import {
  CheckCircle2, Clock, Copy, ExternalLink, X,
} from "lucide-react";
import { useState } from "react";

export interface ClaimStep {
  step: number;
  title: string;
  detail: string;
  time: string;
  url?: string;
}

export interface ClaimHowToProps {
  title: string;
  category: string;
  estimatedValue?: number;
  plainEnglish: string;
  steps: ClaimStep[];
  learnMoreUrl?: string;
  applicationUrl?: string;
  eligibilityNotes: string[];
  onClose: () => void;
}

const fmt = (n: number) =>
  n >= 1_000_000 ? `£${(n / 1_000_000).toFixed(1)}M`
  : n >= 1_000   ? `£${(n / 1_000).toFixed(0)}k`
  : `£${n.toFixed(0)}`;

function dedupeUrl(a?: string | null, b?: string | null) {
  const clean = (u?: string | null) => u && u !== "#" ? u : null;
  const urlA = clean(a);
  const urlB = clean(b);
  if (urlA && urlB && urlA === urlB) return { primary: urlA, secondary: null };
  return { primary: urlA ?? urlB, secondary: urlA && urlB && urlA !== urlB ? urlB : null };
}

// Pre-built claim steps for known categories
export function buildClaimSteps(category: string, opp: {
  name: string; application_url?: string; learn_more_url?: string;
}): ClaimStep[] {
  if (category === "legal_entitlement") {
    return [
      { step: 1, title: "Send a formal payment reminder",      detail: "Email the client referencing the invoice number and due date. State you intend to charge statutory interest if not paid within 7 days.", time: "5 min" },
      { step: 2, title: "Send a statutory demand letter",       detail: "You're legally entitled to 8% + BoE base rate interest plus fixed recovery costs (£40–£100 per invoice). Aria can draft this automatically.", time: "10 min" },
      { step: 3, title: "Add a history note in Xero",           detail: "Track the action so your accountant can see the recovery attempt. Aria can do this for you.", time: "1 min",  url: "https://go.xero.com" },
      { step: 4, title: "If unpaid after 14 days, escalate",   detail: "File a Money Claim Online (small claims court) for amounts under £10k — no solicitor needed, cost from £35.", time: "30 min", url: "https://www.gov.uk/make-court-claim-for-money" },
    ];
  }
  if (category === "rate_relief") {
    return [
      { step: 1, title: "Find your local council billing office", detail: "Your business rates bill should show the council name and contact details.", time: "2 min", url: "https://www.gov.uk/find-local-council" },
      { step: 2, title: "Ask if Supporting Small Business Relief has been applied", detail: "It's often applied automatically but can be missed — one call or email is all it takes.", time: "5 min" },
      { step: 3, title: "If not applied, request a reassessment", detail: "Provide your rateable value and ask the council to apply the relief retroactively if eligible.", time: "10 min" },
    ];
  }
  if (category === "tax_relief") {
    return [
      { step: 1, title: "Log into HMRC Business Tax Account", detail: "Check your current employment allowance status and any unclaimed NIC credits.", time: "5 min", url: "https://www.gov.uk/log-in-register-hmrc-online-services" },
      { step: 2, title: "Complete or amend your EPS/FPS submissions", detail: "Employment Allowance is claimed via your payroll software — tick the Employment Allowance box on your next Employer Payment Summary.", time: "10 min" },
      { step: 3, title: "Confirm with your accountant or bookkeeper", detail: "They can verify the amount and apply for any backdated claims.", time: "15 min" },
    ];
  }
  // Default generic steps
  return [
    { step: 1, title: "Read the official guidance",            detail: "Understand the full eligibility criteria before applying.", time: "10 min", url: opp.learn_more_url },
    { step: 2, title: "Gather your documents",                 detail: "You'll typically need: proof of trade, Companies House number, recent accounts.", time: "20 min" },
    { step: 3, title: "Complete the application",              detail: "Use the official application portal. Aria can help you draft supporting text.", time: "30–60 min", url: opp.application_url },
    { step: 4, title: "Track your application",               detail: "Keep a record of your submission reference. Use the Grant Journey panel to track progress.", time: "ongoing" },
  ];
}

export function ClaimHowTo({
  title, category, estimatedValue, plainEnglish,
  steps, learnMoreUrl, applicationUrl, eligibilityNotes, onClose,
}: ClaimHowToProps) {
  const [copiedStep, setCopiedStep] = useState<number | null>(null);

  const copyStep = async (step: ClaimStep) => {
    await navigator.clipboard.writeText(step.detail);
    setCopiedStep(step.step);
    setTimeout(() => setCopiedStep(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-white/[0.08] bg-[#0f0f11] shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-400/60 mb-1">How to claim</p>
            <h2 className="text-base font-bold text-white leading-tight">{title}</h2>
            {estimatedValue && (
              <p className="text-2xl font-extrabold text-emerald-400 mt-1">{fmt(estimatedValue)}</p>
            )}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-300 shrink-0">
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">

          {/* Plain English summary */}
          <div className="rounded-xl border border-white/[0.07] bg-zinc-900/40 px-4 py-3.5">
            <p className="text-sm text-zinc-300 leading-relaxed">{plainEnglish}</p>
          </div>

          {/* Why you qualify */}
          {eligibilityNotes.length > 0 && (
            <div className="rounded-xl border border-emerald-500/15 bg-emerald-500/5 px-4 py-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-400/70 mb-2">Confirmed from your Xero data</p>
              <div className="space-y-1.5">
                {eligibilityNotes.map((note, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-zinc-400">
                    <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    {note}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step-by-step */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-600 mb-3">Step by step</p>
            <div className="space-y-3">
              {steps.map((step) => (
                <div key={step.step} className="flex items-start gap-4 rounded-xl border border-white/[0.06] bg-zinc-900/40 px-4 py-4">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-xs font-bold text-violet-400 mt-0.5">
                    {step.step}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-zinc-100">{step.title}</p>
                    <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{step.detail}</p>
                    <div className="flex items-center gap-4 mt-2">
                      <span className="text-[11px] text-zinc-700 flex items-center gap-1">
                        <Clock className="size-3" /> {step.time}
                      </span>
                      {step.url && (
                        <a href={step.url} target="_blank" rel="noopener noreferrer"
                          className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1">
                          Open <ExternalLink className="size-2.5" />
                        </a>
                      )}
                      <button onClick={() => copyStep(step)}
                        className="text-[11px] text-zinc-700 hover:text-zinc-400 flex items-center gap-1 ml-auto">
                        {copiedStep === step.step
                          ? <><CheckCircle2 className="size-3 text-emerald-400" /> Copied</>
                          : <><Copy className="size-3" /> Copy</>}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Links — one button when URLs match */}
          <div className="flex gap-3 flex-wrap">
            {(() => {
              const urls = dedupeUrl(applicationUrl, learnMoreUrl);
              if (!urls.primary) return null;
              if (urls.secondary) {
                return (
                  <>
                    <a href={urls.primary} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-violet-500 transition-colors">
                      Apply now <ExternalLink className="size-3" />
                    </a>
                    <a href={urls.secondary} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] px-5 py-2.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:border-white/15 transition-colors">
                      GOV.UK guidance <ExternalLink className="size-3" />
                    </a>
                  </>
                );
              }
              return (
                <a href={urls.primary} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-violet-500 transition-colors">
                  Official guidance <ExternalLink className="size-3" />
                </a>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
