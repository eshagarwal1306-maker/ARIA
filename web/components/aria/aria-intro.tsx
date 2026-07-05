"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, ChevronLeft, ChevronRight, Sparkles, Zap,
} from "lucide-react";
import {
  ARIA_AGENTS, ARIA_NAME, ARIA_TAGLINE, markAriaIntroComplete,
} from "@/lib/aria-brand";
import { PROBLEM_TYPEWRITER_LINES } from "@/lib/global-problem-stats";
import {
  GLOBAL_REVEAL_STATS, UK_REVEAL_FINALE, UK_REVEAL_STATS,
} from "@/lib/problem-reveal-stats";
import { AriaPersona } from "@/components/aria/aria-persona";
import { ProblemStatReveal } from "@/components/aria/problem-stat-reveal";
import { TypewriterSequence } from "@/components/aria/typewriter-sequence";

const AGENT_COLORS: Record<string, string> = {
  violet: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  sky: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  purple: "border-purple-500/30 bg-purple-500/10 text-purple-300",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  indigo: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
};

const SLIDES = [
  { id: "hook", label: "The problem" },
  { id: "story", label: "Story" },
  { id: "global", label: "Global" },
  { id: "uk", label: "UK" },
  { id: "agents", label: "ARIA" },
  { id: "how", label: "How" },
  { id: "launch", label: "Start" },
] as const;

function IntroSlide({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-5 sm:px-8 overflow-y-auto animate-fadeIn z-10">
      {children}
    </div>
  );
}

export function AriaIntro({ onComplete }: { onComplete: () => void }) {
  const [index, setIndex] = useState(0);
  const [typewriterDone, setTypewriterDone] = useState(false);
  const [typewriterKey, setTypewriterKey] = useState(0);
  const [globalRevealKey, setGlobalRevealKey] = useState(0);
  const [ukRevealKey, setUkRevealKey] = useState(0);
  const touchStart = useRef<number | null>(null);

  const finish = useCallback(() => {
    markAriaIntroComplete();
    onComplete();
  }, [onComplete]);

  const go = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, next));
    if (clamped === 1) {
      setTypewriterKey(k => k + 1);
      setTypewriterDone(false);
    }
    if (clamped === 2) setGlobalRevealKey(k => k + 1);
    if (clamped === 3) setUkRevealKey(k => k + 1);
    setIndex(clamped);
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = e.touches[0]?.clientX ?? null;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStart.current == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStart.current;
    if (dx < -50 && canAdvanceFrom(index)) go(index + 1);
    else if (dx > 50) go(index - 1);
    touchStart.current = null;
  };

  const isLast = index === SLIDES.length - 1;
  const canAdvance = index !== 1 || typewriterDone;

  function canAdvanceFrom(i: number) {
    if (i === 1) return typewriterDone;
    return true;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#050506] text-white overflow-hidden"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="pointer-events-none absolute inset-0 aria-intro-bg" />

      <header className="relative z-20 flex items-center justify-between px-5 py-4 border-b border-white/[0.04] shrink-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-zinc-500">
          {ARIA_NAME} · {SLIDES[index].label}
        </p>
        <button
          type="button"
          onClick={finish}
          className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          Skip intro
        </button>
      </header>

      <main className="relative z-10 flex-1 min-h-0">
        {/* 0 — Big problem hook */}
        <IntroSlide show={index === 0}>
          <div className="w-full max-w-3xl text-center animate-fadeIn px-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.4em] text-red-400/90 mb-6">
              The problem we&apos;re solving
            </p>
            <h1
              className="font-black text-white leading-[1.05] tracking-tight"
              style={{ fontSize: "clamp(2.5rem, 9vw, 5rem)" }}
            >
              Money that&apos;s{" "}
              <span className="text-emerald-400">already yours</span>
              <br />
              is <span className="text-red-400">trapped</span>.
            </h1>
            <p
              className="mt-8 font-semibold text-zinc-400 leading-snug max-w-xl mx-auto"
              style={{ fontSize: "clamp(1.1rem, 3vw, 1.5rem)" }}
            >
              Invoices unpaid. Entitlements unclaimed. Grants undiscovered.
              <br />
              <span className="text-zinc-500">Businesses don&apos;t fail from lack of revenue — they fail from cash that never arrived.</span>
            </p>
            <p className="mt-10 text-xs text-zinc-600">Swipe — the numbers are worse than you think.</p>
          </div>
        </IntroSlide>

        {/* 1 — Problem story (typewriter) */}
        <IntroSlide show={index === 1}>
          <div className="w-full max-w-3xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.35em] text-red-400/80 mb-8">
              How it feels on Xero every day
            </p>
            <TypewriterSequence
              key={typewriterKey}
              lines={PROBLEM_TYPEWRITER_LINES}
              onComplete={() => setTypewriterDone(true)}
            />
            {typewriterDone && (
              <p
                className="mt-10 font-bold text-violet-300 animate-fadeIn"
                style={{ fontSize: "clamp(1rem, 2.5vw, 1.25rem)" }}
              >
                Next: the verified numbers — counting up from zero.
              </p>
            )}
          </div>
        </IntroSlide>

        {/* 2 — Global stats — BigReveal style, one at a time */}
        <IntroSlide show={index === 2}>
          <ProblemStatReveal
            key={globalRevealKey}
            active={index === 2}
            eyebrow="The global crisis"
            stats={GLOBAL_REVEAL_STATS}
            finale={{
              headline: "Trillions locked up. Hundreds of millions of businesses affected.",
              body: `${ARIA_NAME} exists to recover what's already yours — starting on Xero.`,
            }}
          />
        </IntroSlide>

        {/* 3 — UK focus — same count-up drama */}
        <IntroSlide show={index === 3}>
          <ProblemStatReveal
            key={ukRevealKey}
            active={index === 3}
            eyebrow="🇬🇧 Zooming in — UK demo market"
            stats={UK_REVEAL_STATS}
            finale={UK_REVEAL_FINALE}
          />
        </IntroSlide>

        {/* 4 — ARIA persona + agents */}
        <IntroSlide show={index === 4}>
          <div className="w-full max-w-3xl">
            <div className="flex flex-col sm:flex-row items-center gap-8 sm:gap-10">
              <AriaPersona size="xl" />
              <div className="flex-1 text-center sm:text-left">
                <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-400/80 mb-2">
                  The fix
                </p>
                <h2
                  className="font-black leading-tight"
                  style={{ fontSize: "clamp(1.75rem, 5vw, 2.75rem)" }}
                >
                  Meet {ARIA_NAME}
                </h2>
                <p className="text-sm text-zinc-500 mt-2">{ARIA_TAGLINE}</p>
                <p className="mt-4 text-base text-zinc-400 leading-relaxed">
                  Your financial orchestrator on Xero — finding what you&apos;re{" "}
                  <strong className="text-emerald-400">owed</strong> and what you can{" "}
                  <strong className="text-violet-300">apply for</strong>.
                </p>
              </div>
            </div>
            <div className="mt-8 grid gap-2 sm:grid-cols-2">
              {ARIA_AGENTS.filter(a => a.id !== "orchestrator").map(agent => (
                <div
                  key={agent.id}
                  className={`rounded-xl border px-3 py-2.5 ${AGENT_COLORS[agent.color] ?? AGENT_COLORS.violet}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span>{agent.emoji}</span>
                    <p className="text-xs font-bold">{agent.name}</p>
                  </div>
                  <p className="text-[10px] opacity-80 leading-snug">{agent.description}</p>
                </div>
              ))}
            </div>
          </div>
        </IntroSlide>

        {/* 5 — How it works */}
        <IntroSlide show={index === 5}>
          <div className="w-full max-w-md">
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-violet-400/80 mb-2 text-center">
              How {ARIA_NAME} fixes it
            </p>
            <h2
              className="font-black text-center mb-6 leading-tight"
              style={{ fontSize: "clamp(1.5rem, 4vw, 2.25rem)" }}
            >
              Four steps. Zero scan tokens.
            </h2>
            <ol className="space-y-3">
              {[
                { n: "1", title: "Connect Xero", sub: "Read-only OAuth — live books in seconds" },
                { n: "2", title: "Orchestrated scan", sub: "Profile → Entitlements → Grants → Cash" },
                { n: "3", title: "Big reveal dashboard", sub: "Same count-up drama as this intro" },
                { n: "4", title: "Apply with AI", sub: "Agent on GOV.UK — watch, approve, submit" },
              ].map(step => (
                <li
                  key={step.n}
                  className="flex gap-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-violet-600/30 text-sm font-bold text-violet-300">
                    {step.n}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">{step.title}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">{step.sub}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-zinc-600">
              <Zap className="size-3 text-yellow-500" /> 0 LLM tokens on scan — pure Xero API + rules
            </p>
          </div>
        </IntroSlide>

        {/* 6 — Launch */}
        <IntroSlide show={index === 6}>
          <div className="w-full max-w-md text-center">
            <AriaPersona size="lg" />
            <h2
              className="mt-6 font-black tracking-tight leading-tight"
              style={{ fontSize: "clamp(2rem, 6vw, 3.5rem)" }}
            >
              Let&apos;s find what you&apos;re owed.
            </h2>
            <p className="mt-4 text-base text-zinc-400 leading-relaxed">
              Connect Demo Company (UK) or your Xero org. {ARIA_NAME} runs instantly.
            </p>
            <div className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600/20 border border-violet-500/30 px-4 py-2 text-xs text-violet-200">
              <Sparkles className="size-3.5" /> Big reveal waiting on your dashboard
            </div>
          </div>
        </IntroSlide>
      </main>

      <footer className="relative z-20 px-6 pb-8 pt-2 shrink-0">
        <div className="flex justify-center gap-1.5 mb-5">
          {SLIDES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={s.label}
              onClick={() => go(i)}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? "w-6 bg-violet-500" : "w-1.5 bg-zinc-700 hover:bg-zinc-500"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 px-4 py-2.5 text-xs text-zinc-400 disabled:opacity-30 hover:bg-white/5"
          >
            <ChevronLeft className="size-4" /> Back
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={finish}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25"
            >
              Enter {ARIA_NAME}
              <ArrowRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go(index + 1)}
              disabled={!canAdvance}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-40"
            >
              Next
              <ChevronRight className="size-4" />
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
