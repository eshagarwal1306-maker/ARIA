"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Globe2, Link2, Loader2, MapPin, Sparkles } from "lucide-react";
import { ARIA_NAME } from "@/lib/aria-brand";

type OrgProfile = {
  name?: string;
  legal_name?: string;
  country_code?: string;
  base_currency?: string;
  organisation_type?: string;
};

function readOrg(profile: Record<string, unknown> | null): OrgProfile {
  if (!profile) return {};
  let cursor: Record<string, unknown> = profile;
  for (let i = 0; i < 4; i++) {
    const org = cursor.organisation as OrgProfile | undefined;
    if (org && (org.country_code || org.name || org.legal_name)) return org;
    const next = cursor.profile as Record<string, unknown> | undefined;
    if (!next || next === cursor) break;
    cursor = next;
  }
  return {};
}

function regionLabel(code: string) {
  if (code === "GB") return { flag: "🇬🇧", name: "United Kingdom", short: "UK" };
  if (code === "US") return { flag: "🇺🇸", name: "United States", short: "US" };
  if (code === "IN") return { flag: "🇮🇳", name: "India", short: "IN" };
  return { flag: "🌍", name: code, short: code };
}

export function DemoConnectFlow({
  connectionId,
  xeroConnected,
  backendOffline,
  profile,
  scanning,
  hasResults,
  steps,
  onBeginScan,
  onComplete,
}: {
  connectionId: string;
  xeroConnected: boolean;
  backendOffline: boolean;
  profile: Record<string, unknown> | null;
  scanning: boolean;
  hasResults: boolean;
  steps: { tool: string; label: string; status: "pending" | "running" | "done" | "error"; cached: boolean }[];
  onBeginScan: () => void;
  onComplete: () => void;
}) {
  const [phase, setPhase] = useState<"connect" | "reading" | "region" | "scanning">(
    xeroConnected ? "reading" : "connect",
  );
  const [scanStarted, setScanStarted] = useState(false);

  const org = readOrg(profile);
  const hasOrg = Boolean(org.country_code || org.name || org.legal_name);
  const region = regionLabel(org.country_code ?? "GB");
  const companyName = org.name ?? org.legal_name ?? "Your Xero organisation";

  // Kick off full scan immediately on connect (cache = instant)
  useEffect(() => {
    if (!xeroConnected || scanStarted || backendOffline) return;
    setScanStarted(true);
    setPhase("reading");
    onBeginScan();
  }, [xeroConnected, scanStarted, backendOffline, onBeginScan]);

  // Profile landed → show UK card (even if scan already finished in background)
  useEffect(() => {
    if (!xeroConnected || !hasOrg) return;
    setPhase(p => (p === "connect" || p === "reading") ? "region" : p);
  }, [xeroConnected, hasOrg]);

  const advanceToScanning = useCallback(() => setPhase("scanning"), []);

  // Scan finished → dismiss flow (only after user left region screen)
  useEffect(() => {
    if (phase === "scanning" && !scanning && (hasResults || hasOrg)) {
      const t = setTimeout(onComplete, 400);
      return () => clearTimeout(t);
    }
  }, [phase, scanning, hasResults, hasOrg, onComplete]);

  return (
    <div className="fixed inset-0 z-[45] flex flex-col items-center justify-center bg-[#050506] px-6 overflow-y-auto">
      <div className="pointer-events-none absolute inset-0 aria-intro-bg" />

      <div className="relative z-10 w-full max-w-lg">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-violet-400/70 text-center mb-6">
          {ARIA_NAME} · Live demo
        </p>

        {backendOffline && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-center">
            <p className="text-sm font-semibold text-amber-200">Backend offline</p>
            <p className="text-xs text-amber-200/70 mt-1">
              Start the Python API on port 8000 to connect Xero and run the scan.
            </p>
          </div>
        )}

        {!backendOffline && phase === "connect" && (
          <div className="text-center animate-fadeIn">
            <span className="text-4xl">🇬🇧</span>
            <h2
              className="mt-4 font-black text-white leading-tight"
              style={{ fontSize: "clamp(1.75rem, 5vw, 2.75rem)" }}
            >
              Connect Demo Company (UK)
            </h2>
            <p className="mt-4 text-sm text-zinc-400 leading-relaxed">
              We&apos;ll pull live books from Xero, detect your region, then run the full{" "}
              {ARIA_NAME} scan — entitlements, grants, and cash.
            </p>
            <ol className="mt-6 text-left text-sm text-zinc-500 space-y-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-4">
              <li>1. Click <strong className="text-zinc-300">Connect Xero</strong> below</li>
              <li>2. Sign in with your Xero account (demo credentials work)</li>
              <li>3. Select <strong className="text-emerald-400">Demo Company (UK)</strong></li>
            </ol>
            <a
              href={`/api/xero/connect?connection_id=${connectionId}`}
              className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-4 text-sm font-bold text-white shadow-lg shadow-violet-500/25 hover:opacity-90 transition-opacity"
            >
              <Link2 className="size-4" /> Connect Xero — Demo Company UK
            </a>
          </div>
        )}

        {phase === "reading" && (
          <div className="text-center animate-fadeIn">
            <Loader2 className="size-10 text-violet-400 animate-spin mx-auto" />
            <h2
              className="mt-6 font-black text-white"
              style={{ fontSize: "clamp(1.5rem, 4vw, 2.25rem)" }}
            >
              Reading Xero profile…
            </h2>
            <p className="mt-3 text-sm text-zinc-500">
              Detecting organisation and region from your connected org.
            </p>
          </div>
        )}

        {phase === "region" && (
          <div className="text-center animate-fadeIn">
            <CheckCircle2 className="size-10 text-emerald-400 mx-auto" />
            <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.3em] text-emerald-400/80">
              Xero connected
            </p>
            <h2
              className="mt-3 font-black text-white leading-tight"
              style={{ fontSize: "clamp(1.75rem, 5vw, 2.75rem)" }}
            >
              {companyName}
            </h2>

            <div className="mt-8 rounded-2xl border border-blue-500/30 bg-blue-500/[0.08] px-5 py-5">
              <div className="flex items-center justify-center gap-2 mb-2">
                <Globe2 className="size-4 text-blue-400" />
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-400/80">
                  Region detected from Xero
                </p>
              </div>
              <p
                className="font-black text-white tabular-nums"
                style={{ fontSize: "clamp(2.5rem, 8vw, 4rem)" }}
              >
                {region.flag} {region.short}
              </p>
              <p className="mt-2 text-base font-semibold text-zinc-300">{region.name}</p>
              <p className="mt-1 text-xs text-zinc-500 flex items-center justify-center gap-1">
                <MapPin className="size-3" />
                Source: Xero → Organisation.country_code ({org.country_code ?? "GB"})
              </p>
              {org.base_currency && (
                <p className="mt-2 text-xs text-zinc-600">Base currency: {org.base_currency}</p>
              )}
            </div>

            <p className="mt-6 text-sm text-zinc-400">
              {ARIA_NAME} will now run the <strong className="text-violet-300">UK rules engine</strong> — HMRC
              entitlements, GOV.UK grants, and cash runway.
            </p>
            <button
              type="button"
              onClick={advanceToScanning}
              className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-4 text-sm font-bold text-white shadow-lg shadow-violet-500/25 hover:opacity-90 transition-opacity"
            >
              Continue — start full scan
            </button>
          </div>
        )}

        {phase === "scanning" && (
          <div className="text-center animate-fadeIn w-full">
            <div className="flex size-12 items-center justify-center rounded-xl bg-violet-500/20 ring-1 ring-violet-500/30 mx-auto">
              <Sparkles className="size-6 text-violet-400" />
            </div>
            <h2
              className="mt-5 font-black text-white"
              style={{ fontSize: "clamp(1.5rem, 4vw, 2.25rem)" }}
            >
              {scanning ? "Running full scan" : "Scan complete"}
            </h2>
            <p className="mt-2 text-sm text-zinc-500">
              {region.flag} {companyName} · {region.name}
            </p>

            <div className="mt-6 space-y-2.5 text-left max-w-sm mx-auto">
              {steps.map((step, i) => {
                const isDone = step.status === "done";
                const isRunning = step.status === "running" || (!isDone && i === steps.findIndex(s => s.status !== "done"));
                return (
                  <div key={step.tool} className="flex items-center gap-3">
                    {isDone && <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />}
                    {!isDone && isRunning && <Loader2 className="size-4 text-violet-400 animate-spin shrink-0" />}
                    {!isDone && !isRunning && <div className="size-4 rounded-full border border-zinc-700 shrink-0" />}
                    <p className={`text-xs leading-snug ${isDone ? "text-zinc-500" : isRunning ? "text-white font-medium" : "text-zinc-700"}`}>
                      {step.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export const DEMO_FLOW_KEY = "aria_demo_flow_v1";

export function hasCompletedDemoFlow(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(DEMO_FLOW_KEY) === "1";
}

export function markDemoFlowComplete(): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(DEMO_FLOW_KEY, "1");
}
