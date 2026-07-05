"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Shield } from "lucide-react";
import { ARIA_NAME } from "@/lib/aria-brand";

export function XeroAuthGate({ onComplete }: { onComplete: () => void }) {
  const [phase, setPhase] = useState<"prompt" | "entering" | "done">("prompt");

  const handleAuthenticate = () => {
    setPhase("entering");
    setTimeout(() => {
      setPhase("done");
      setTimeout(onComplete, 700);
    }, 2400);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#050506] text-white px-6">
      <div className="pointer-events-none absolute inset-0 aria-intro-bg" />

      <div className="relative z-10 w-full max-w-md text-center animate-fadeIn">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-zinc-500 mb-8">
          Step after intro · Xero authentication
        </p>

        {/* Xero mark — stylised wordmark block */}
        <div className="mx-auto mb-8 flex size-20 items-center justify-center rounded-2xl bg-[#13B5EA] shadow-lg shadow-[#13B5EA]/30">
          <span className="text-2xl font-black tracking-tight text-white">xero</span>
        </div>

        {phase === "prompt" && (
          <>
            <h1
              className="font-black text-white leading-tight"
              style={{ fontSize: "clamp(1.75rem, 5vw, 2.5rem)" }}
            >
              Authenticate with Xero
            </h1>
            <p className="mt-4 text-sm text-zinc-400 leading-relaxed">
              {ARIA_NAME} needs read-only access to your books. For the demo, use{" "}
              <strong className="text-emerald-400">Demo Company (UK)</strong>.
            </p>
            <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-zinc-600">
              <Shield className="size-3.5 text-zinc-500" />
              OAuth · read-only · no passwords stored
            </div>
            <button
              type="button"
              onClick={handleAuthenticate}
              className="mt-10 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#13B5EA] px-6 py-4 text-base font-bold text-white shadow-lg shadow-[#13B5EA]/25 hover:brightness-110 transition-all"
            >
              Log in to Xero account
            </button>
          </>
        )}

        {phase === "entering" && (
          <>
            <Loader2 className="size-12 text-[#13B5EA] animate-spin mx-auto" />
            <h1
              className="mt-8 font-black text-white leading-tight"
              style={{ fontSize: "clamp(1.5rem, 4vw, 2rem)" }}
            >
              Logging into your Xero account…
            </h1>
            <p className="mt-3 text-sm text-zinc-500">
              Opening secure connection · Demo Company (UK)
            </p>
            <div className="mt-8 space-y-2 text-left max-w-xs mx-auto text-xs text-zinc-600">
              <p className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-[#13B5EA] animate-pulse" />
                Verifying OAuth consent
              </p>
              <p className="flex items-center gap-2 opacity-60">
                <span className="size-1.5 rounded-full bg-zinc-600" />
                Loading organisation profile
              </p>
            </div>
          </>
        )}

        {phase === "done" && (
          <>
            <CheckCircle2 className="size-12 text-emerald-400 mx-auto" />
            <h1
              className="mt-6 font-black text-white"
              style={{ fontSize: "clamp(1.5rem, 4vw, 2rem)" }}
            >
              Entering {ARIA_NAME}…
            </h1>
          </>
        )}
      </div>
    </div>
  );
}
