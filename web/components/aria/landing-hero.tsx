"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { ARIA_NAME, ARIA_TAGLINE } from "@/lib/aria-brand";
import { AriaPersona } from "@/components/aria/aria-persona";

export function LandingHero() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#070708] px-6 py-16">
      <div className="pointer-events-none absolute inset-0 aria-intro-bg" />

      <div className="relative mx-auto max-w-2xl w-full text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-red-400/80 mb-4">
          Xero Encode Hackathon 2026
        </p>

        <div className="mx-auto mb-8 w-fit">
          <AriaPersona size="lg" />
        </div>

        <h1
          className="font-black tracking-tight text-white leading-[1.05]"
          style={{ fontSize: "clamp(2.5rem, 8vw, 4.5rem)" }}
        >
          <span className="bg-gradient-to-r from-violet-400 via-sky-400 to-emerald-400 bg-clip-text text-transparent">
            {ARIA_NAME}
          </span>
        </h1>
        <p className="mt-3 text-lg font-medium text-zinc-400">{ARIA_TAGLINE}</p>

        <p
          className="mt-6 font-semibold text-zinc-500 leading-snug"
          style={{ fontSize: "clamp(1rem, 2.5vw, 1.25rem)" }}
        >
          Money that&apos;s already yours is trapped in invoices, entitlements, and grants.
          <br />
          <span className="text-zinc-600">The intro walks through the problem — with the same count-up reveal as your scan.</span>
        </p>

        <Link
          href="/aria"
          className="mt-10 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 px-8 py-4 text-base font-bold text-white hover:opacity-90 transition-opacity shadow-xl shadow-violet-500/25"
        >
          <Sparkles className="size-5" />
          Launch {ARIA_NAME}
          <ArrowRight className="size-4" />
        </Link>
        <p className="mt-4 text-xs text-zinc-600">7-slide intro · Connect Xero · Demo Company UK</p>
      </div>
    </main>
  );
}
