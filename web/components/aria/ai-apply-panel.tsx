"use client";

import {
  CheckCircle2, Copy, ExternalLink, Loader2, Monitor, X, MapPin,
  Circle, ArrowUpRight, Sparkles, Briefcase, RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StoredApplyInsights } from "@/lib/apply-insights-storage";

export interface AIApplyProps {
  grant: {
    id: string;
    name: string;
    apply_url: string;
    description: string;
    eligibility_reasons: string[];
    confidence_pct?: number;
  };
  connectionId: string;
  onClose: () => void;
  onComplete?: (insights: StoredApplyInsights) => void;
  onRerun?: () => void;
}

interface PathwayStep { id: number; label: string; where?: string }
interface Pathway {
  apply_method?: string;
  destination_label?: string;
  destination_url?: string;
  entry_url?: string;
  start_url?: string;
  steps?: PathwayStep[];
}
interface PrefillItem { label: string; value: string; source?: string }
interface NavigationGuide {
  title: string;
  message: string;
  nextAction: string;
  arrow?: { top: string; left: string };
  spotlight?: { top: string; left: string; width: string; height: string };
}
interface QualifyingEstimate {
  total_expenses_gbp: number;
  estimated_core_gbp: number;
  estimated_non_core_gbp: number;
  estimated_relief_range_gbp: [number, number];
  confidence: string;
  accountant_note: string;
}

const DEFAULT_NAVIGATION_GUIDE: NavigationGuide = {
  title: "How to claim — official guidance",
  message: "How to claim section is on screen.",
  nextAction: "Copy qualifying spend from the panel → your accountant files CT600",
  spotlight: { top: "48%", left: "10%", width: "80%", height: "28%" },
};

function closeFirecrawlSession(scrapeId: string, portalUrl?: string): Promise<void> {
  return fetch("/api/aria/ai-apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phase: "close", scrape_id: scrapeId, portal_url: portalUrl }),
    keepalive: true,
  }).then(() => {}).catch(() => {});
}

type RevealStep = "none" | "site" | "finished" | "panel" | "official";

const REVEAL_SITE_MS = 4500;
const REVEAL_FINISHED_MS = 2000;
const REVEAL_PANEL_MS = 5000;

function CopyField({ label, value, source, variant = "ai", highlighted = false }: {
  label: string; value: string; source?: string;
  variant?: "ai" | "accountant";
  highlighted?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  const border = variant === "ai" ? "border-violet-500/30 bg-violet-500/10" : "border-amber-500/25 bg-amber-500/[0.06]";
  const labelColor = variant === "ai" ? "text-violet-300" : "text-amber-300/90";
  const highlightRing = highlighted ? "ring-2 ring-red-500 shadow-[0_0_12px_rgba(239,68,68,0.35)]" : "";

  return (
    <div className={`rounded-xl border px-3 py-2.5 transition-all duration-500 ${border} ${highlightRing}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={`text-[10px] font-bold ${labelColor}`}>{label}</p>
          {source && <p className="text-[8px] text-zinc-600 mt-0.5">{source}</p>}
        </div>
        {variant === "ai" && (
          <button type="button" onClick={copy}
            className="shrink-0 inline-flex items-center gap-1 rounded-md bg-zinc-800 hover:bg-zinc-700 px-2 py-1 text-[9px] font-bold text-zinc-300">
            <Copy className="size-3" /> {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      <p className="text-xs text-zinc-300 mt-1 leading-relaxed whitespace-pre-line">{value}</p>
    </div>
  );
}

function AgentCursor() {
  return (
    <div
      className="absolute z-30 pointer-events-none size-6 drop-shadow-lg"
      style={{ animation: "agentCursor 2.2s ease-in-out infinite", top: "28%", left: "22%" }}
    >
      <svg viewBox="0 0 24 24" className="size-6 fill-violet-400 stroke-white stroke-[1.5]">
        <path d="M5 3l14 8-6 1.5 2.5 7.5-3-1.5-2.5-7.5z" />
      </svg>
    </div>
  );
}

function SpotlightOverlay({ guide }: { guide: NavigationGuide }) {
  const spot = guide.spotlight ?? { top: "48%", left: "10%", width: "80%", height: "28%" };

  return (
    <div className="absolute inset-0 z-10 pointer-events-none">
      <div
        className="absolute rounded-lg ring-[3px] ring-emerald-400 bg-transparent shadow-[0_0_0_9999px_rgba(0,0,0,0.68)]"
        style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
      />
    </div>
  );
}

function RedArrow() {
  return (
    <div className="absolute -top-8 right-1 pointer-events-none z-10 animate-bounce">
      <ArrowUpRight className="size-7 text-red-500 drop-shadow-[0_2px_8px_rgba(239,68,68,0.6)]" style={{ transform: "rotate(180deg)" }} />
    </div>
  );
}

export function AIApplyPanel({ grant, connectionId, onClose, onComplete, onRerun }: AIApplyProps) {
  const [liveViewUrl, setLiveViewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<"booting" | "agent" | "done" | "error">("booting");
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [pathway, setPathway] = useState<Pathway>({});
  const [company, setCompany] = useState("Your company");
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
  const [agentPhase, setAgentPhase] = useState("Starting…");
  const [formFilled, setFormFilled] = useState(false);
  const [aiPrefilled, setAiPrefilled] = useState<PrefillItem[]>([]);
  const [accountantTasks, setAccountantTasks] = useState<PrefillItem[]>([]);
  const [qualifyingEstimate, setQualifyingEstimate] = useState<QualifyingEstimate | null>(null);
  const [navigationGuide, setNavigationGuide] = useState<NavigationGuide | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [revealStep, setRevealStep] = useState<RevealStep>("none");

  const scrapeIdRef = useRef<string | null>(null);
  const portalUrlRef = useRef<string | null>(null);
  const entryUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const userClosedRef = useRef(false);
  const insightsRef = useRef<StoredApplyInsights | null>(null);
  const insightsSavedRef = useRef(false);

  const destroySession = useCallback(() => {
    const sid = scrapeIdRef.current;
    const portal = portalUrlRef.current ?? undefined;
    scrapeIdRef.current = null;
    if (sid) void closeFirecrawlSession(sid, portal);
  }, []);

  const buildInsights = useCallback((): StoredApplyInsights => ({
    grantId: grant.id,
    grantName: grant.name,
    company,
    completedAt: new Date().toISOString(),
    officialUrl: entryUrlRef.current ?? grant.apply_url,
    destinationLabel: pathway.destination_label,
    navigationGuide,
    aiPrefilled,
    accountantTasks,
    qualifyingEstimate: qualifyingEstimate ? {
      estimated_core_gbp: qualifyingEstimate.estimated_core_gbp,
      total_expenses_gbp: qualifyingEstimate.total_expenses_gbp,
      estimated_relief_range_gbp: qualifyingEstimate.estimated_relief_range_gbp,
    } : null,
    completedSteps: [...completedSteps],
  }), [grant, company, pathway, navigationGuide, aiPrefilled, accountantTasks, qualifyingEstimate, completedSteps]);

  const handleClose = useCallback(() => {
    userClosedRef.current = true;
    abortRef.current?.abort();
    if (phase === "done" && onComplete && !insightsSavedRef.current) {
      onComplete(buildInsights());
      insightsSavedRef.current = true;
    }
    destroySession();
    onClose();
  }, [onClose, destroySession, phase, onComplete, buildInsights]);

  useEffect(() => {
    userClosedRef.current = false;
    setOfflineMode(false);
    setRevealStep("none");
    insightsSavedRef.current = false;
    const ac = new AbortController();
    abortRef.current = ac;

    (async () => {
      try {
        setPhase("booting");
        setAgentPhase("Loading Xero draft…");

        const startRes = await fetch("/api/aria/ai-apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phase: "start",
            grant_id: grant.id,
            grant_name: grant.name,
            apply_url: grant.apply_url,
            connection_id: connectionId,
          }),
          signal: ac.signal,
        });
        if (userClosedRef.current) return;

        const startData = await startRes.json();
        if (!startRes.ok) {
          setError(startData.error ?? "Could not start agent.");
          setPhase("error");
          return;
        }

        setPathway(startData.pathway ?? {});
        setCompany(startData.company ?? "Your company");
        setAiPrefilled(startData.aiPrefilled ?? []);
        setAccountantTasks(startData.accountantTasks ?? []);
        setQualifyingEstimate(startData.qualifyingEstimate ?? null);
        setLog(startData.log ?? []);

        portalUrlRef.current = startData.entryUrl ?? startData.portalUrl;
        entryUrlRef.current = startData.entryUrl ?? startData.portalUrl ?? grant.apply_url;

        if (startData.offline) {
          setOfflineMode(true);
          if (startData.navigationGuide) setNavigationGuide(startData.navigationGuide);
          if (Array.isArray(startData.completedSteps)) {
            setCompletedSteps(new Set(startData.completedSteps as number[]));
          }
          setAgentPhase(startData.pathway?.destination_label ?? "Pathway ready");
          setPhase("done");
          insightsRef.current = {
            grantId: grant.id,
            grantName: grant.name,
            company: startData.company ?? "Your company",
            completedAt: new Date().toISOString(),
            officialUrl: startData.entryUrl ?? startData.portalUrl ?? grant.apply_url,
            destinationLabel: startData.pathway?.destination_label,
            navigationGuide: startData.navigationGuide ?? null,
            aiPrefilled: startData.aiPrefilled ?? [],
            accountantTasks: startData.accountantTasks ?? [],
            qualifyingEstimate: startData.qualifyingEstimate ? {
              estimated_core_gbp: startData.qualifyingEstimate.estimated_core_gbp,
              total_expenses_gbp: startData.qualifyingEstimate.total_expenses_gbp,
              estimated_relief_range_gbp: startData.qualifyingEstimate.estimated_relief_range_gbp,
            } : null,
            completedSteps: startData.completedSteps ?? [],
          };
          return;
        }

        if (startData.scrapeId) scrapeIdRef.current = startData.scrapeId;
        if (startData.liveViewUrl) setLiveViewUrl(startData.liveViewUrl);

        setPhase("agent");
        setAgentPhase("Live agent → How to claim…");

        const agentRes = await fetch("/api/aria/ai-apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phase: "agent",
            grant_id: grant.id,
            scrape_id: startData.scrapeId,
            grant_name: startData.grant_name ?? grant.name,
            company: startData.company,
            prefill: startData.prefill,
            pathway: startData.pathway,
          }),
          signal: ac.signal,
        });
        if (userClosedRef.current) return;

        const agentData = await agentRes.json();
        if (!agentRes.ok) {
          setError(agentData.error ?? "Agent failed.");
          setPhase("error");
          return;
        }

        if (agentData.log) setLog(l => [...l, ...agentData.log]);
        if (
          agentData.liveViewUrl?.startsWith("http") &&
          agentData.liveViewUrl !== startData.liveViewUrl
        ) {
          setLiveViewUrl(agentData.liveViewUrl);
        }
        if (Array.isArray(agentData.completedSteps)) {
          setCompletedSteps(new Set(agentData.completedSteps as number[]));
        }
        if (agentData.navigationGuide) setNavigationGuide(agentData.navigationGuide);
        else setNavigationGuide(DEFAULT_NAVIGATION_GUIDE);
        setFormFilled(!!agentData.formFilled);
        setAgentPhase(agentData.destinationLabel ?? "Ready");
        setPhase("done");

        insightsRef.current = {
          grantId: grant.id,
          grantName: grant.name,
          company: startData.company ?? "Your company",
          completedAt: new Date().toISOString(),
          officialUrl: startData.entryUrl ?? startData.portalUrl ?? grant.apply_url,
          destinationLabel: startData.pathway?.destination_label,
          navigationGuide: agentData.navigationGuide ?? DEFAULT_NAVIGATION_GUIDE,
          aiPrefilled: startData.aiPrefilled ?? [],
          accountantTasks: startData.accountantTasks ?? [],
          qualifyingEstimate: startData.qualifyingEstimate ? {
            estimated_core_gbp: startData.qualifyingEstimate.estimated_core_gbp,
            total_expenses_gbp: startData.qualifyingEstimate.total_expenses_gbp,
            estimated_relief_range_gbp: startData.qualifyingEstimate.estimated_relief_range_gbp,
          } : null,
          completedSteps: agentData.completedSteps ?? [],
        };
      } catch (err: unknown) {
        if (userClosedRef.current || (err instanceof DOMException && err.name === "AbortError")) return;
        setError("Agent unavailable — wait 10s and retry");
        setPhase("error");
      }
    })();

    return () => {
      userClosedRef.current = true;
      ac.abort();
      destroySession();
    };
  }, [grant.id, grant.name, grant.apply_url, connectionId, destroySession]);

  // Save insights when agent finishes — panel stays open with visuals until user closes
  useEffect(() => {
    if (phase !== "done" || insightsSavedRef.current) return;
    const insights = insightsRef.current ?? buildInsights();
    onComplete?.(insights);
    insightsSavedRef.current = true;
  }, [phase, onComplete, buildInsights]);

  // Staged reveal after agent completes: site → finished → panel → official arrow
  useEffect(() => {
    if (phase !== "done") {
      setRevealStep("none");
      return;
    }

    const startAt = offlineMode ? "finished" : "site";
    setRevealStep(startAt);

    const timers: ReturnType<typeof setTimeout>[] = [];

    if (!offlineMode) {
      timers.push(setTimeout(() => setRevealStep("finished"), REVEAL_SITE_MS));
      timers.push(setTimeout(() => setRevealStep("panel"), REVEAL_SITE_MS + REVEAL_FINISHED_MS));
      timers.push(setTimeout(
        () => setRevealStep("official"),
        REVEAL_SITE_MS + REVEAL_FINISHED_MS + REVEAL_PANEL_MS,
      ));
    } else {
      timers.push(setTimeout(() => setRevealStep("panel"), REVEAL_FINISHED_MS));
      timers.push(setTimeout(() => setRevealStep("official"), REVEAL_FINISHED_MS + REVEAL_PANEL_MS));
    }

    return () => timers.forEach(clearTimeout);
  }, [phase, offlineMode]);

  const showSiteSpotlight = revealStep === "site" || revealStep === "finished";
  const showPanelHighlight = revealStep === "panel";
  const showOfficialArrow = revealStep === "official";
  const officialUrl = pathway.destination_url ?? entryUrlRef.current ?? grant.apply_url;

  const steps = pathway.steps ?? [];
  const firstIncomplete = steps.find(s => !completedSteps.has(s.id))?.id ?? null;

  const statusLabel =
    phase === "booting" ? (liveViewUrl ? "Live page open…" : "Opening live portal…") :
    phase === "agent" ? agentPhase :
    revealStep === "site" ? "How to claim on screen…" :
    revealStep === "finished" ? "Finished" :
    revealStep === "panel" ? "Your Xero draft — copy to accountant" :
    revealStep === "official" ? "Finished" :
    "Finished";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-3">
      <div className="absolute inset-0 bg-black/90 backdrop-blur-sm" onClick={handleClose} />
      <div className="relative w-[98vw] max-w-[1400px] h-[96vh] flex flex-col rounded-2xl border border-white/[0.08] bg-[#0a0a0c] shadow-2xl overflow-hidden">

        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-2">
            <Monitor className="size-5 text-violet-400" />
            <div>
              <p className="text-[10px] font-bold uppercase text-violet-400/80">Agentic Apply</p>
              <h2 className="text-base font-bold text-white">{grant.name}</h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {phase === "done" && (
              <button type="button" onClick={() => { destroySession(); onRerun?.(); }}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-300 hover:text-violet-200 px-2 py-1 rounded-lg border border-violet-500/30">
                <RotateCcw className="size-3" /> Rerun
              </button>
            )}
            {(phase === "booting" || phase === "agent") && <Loader2 className="size-4 text-violet-400 animate-spin" />}
            {phase === "done" && revealStep === "finished" && (
              <CheckCircle2 className="size-4 text-emerald-400" />
            )}
            <span className={`text-xs hidden sm:inline ${
              revealStep === "finished" ? "text-emerald-400 font-semibold" : "text-zinc-400"
            }`}>{statusLabel}</span>
            <button onClick={handleClose} className="p-2 text-zinc-500 hover:bg-white/5 rounded-lg"><X className="size-4" /></button>
          </div>
        </div>

        <div className="shrink-0 px-3 py-2 border-b border-white/[0.05] bg-zinc-950/60 overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max">
            <MapPin className="size-3 text-violet-400 shrink-0 mr-1" />
            {steps.map((s, i) => {
              const done = completedSteps.has(s.id);
              const active = !done && s.id === firstIncomplete && phase === "agent";
              const yours = !done && s.id === firstIncomplete && phase === "done";
              return (
                <div key={s.id} className="flex items-center gap-1">
                  <div className={`rounded-lg px-2.5 py-1.5 border text-[10px] whitespace-nowrap transition-all duration-500 ${
                    done ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : active ? "border-violet-500/50 bg-violet-500/20 text-violet-100 ring-1 ring-violet-500/30"
                      : yours ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                      : "border-white/[0.05] text-zinc-600"
                  }`}>
                    {done ? <CheckCircle2 className="inline size-3 text-emerald-400 mr-1" />
                      : active ? <Loader2 className="inline size-3 text-violet-400 mr-1 animate-spin" />
                      : yours ? <Circle className="inline size-3 text-amber-400 mr-1" />
                      : <Circle className="inline size-3 text-zinc-600 mr-1" />}
                    {s.label}
                  </div>
                  {i < steps.length - 1 && <span className="text-zinc-700">→</span>}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          <div className="flex-[2] min-h-[50vh] lg:min-h-0 relative bg-black border-b lg:border-b-0 lg:border-r border-white/[0.06]">
            {showPanelHighlight && (
              <div className="absolute inset-0 z-20 bg-black/55 pointer-events-none transition-opacity duration-500" />
            )}
            {error ? (
              <div className="flex flex-col items-center justify-center h-full p-6 text-center">
                <p className="text-sm text-red-400 mb-3">{error}</p>
                <button onClick={handleClose} className="text-xs text-zinc-500 hover:text-zinc-300">Close</button>
              </div>
            ) : liveViewUrl ? (
              <>
                <iframe src={liveViewUrl} className="w-full h-full border-0" title="Live agent" />
                {phase === "agent" && <AgentCursor />}
                {showSiteSpotlight && navigationGuide && <SpotlightOverlay guide={navigationGuide} />}
              </>
            ) : offlineMode && phase === "done" ? (
              <div className="relative flex flex-col items-center justify-center h-full p-8 text-center bg-zinc-950">
                <p className="text-sm text-amber-200/90 mb-2">Live browser busy — pathway saved</p>
                <p className="text-xs text-zinc-500 max-w-sm">
                  Xero draft and accountant checklist are ready in the panel. Use Official site below.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full gap-3">
                <Loader2 className="size-10 text-violet-400 animate-spin" />
                <p className="text-xs text-zinc-500">{agentPhase}</p>
              </div>
            )}
          </div>

          <div className={`flex-1 min-w-0 lg:max-w-md flex flex-col bg-zinc-950/50 overflow-hidden relative transition-all duration-500 ${
            showPanelHighlight ? "ring-2 ring-red-500 ring-inset" : ""
          }`}>
            {(revealStep === "site" || revealStep === "finished") && liveViewUrl && (
              <div className="absolute inset-0 z-20 bg-black/45 pointer-events-none transition-opacity duration-500" />
            )}
            <div className="flex-1 overflow-y-auto relative z-0">
              <div className={`px-3 py-2 border-b border-white/[0.05] bg-violet-500/[0.03] transition-all duration-500 ${
                showPanelHighlight ? "ring-2 ring-red-500 ring-inset bg-violet-500/[0.08]" : ""
              }`}>
                <p className="text-[9px] font-bold uppercase text-violet-400/70 flex items-center gap-1">
                  <Sparkles className="size-3" /> AI pre-filled (3 fields)
                </p>
              </div>
              <div className="px-3 py-2 space-y-2">
                {aiPrefilled.map((item, i) => (
                  <CopyField key={`ai-${i}`} label={item.label} value={item.value} source={item.source} variant="ai" highlighted={showPanelHighlight} />
                ))}
              </div>

              <div className={`px-3 py-2 border-t-2 border-amber-500/20 bg-amber-500/[0.03] transition-all duration-500 ${
                showPanelHighlight ? "ring-2 ring-red-500 ring-inset bg-amber-500/[0.08]" : ""
              }`}>
                <p className="text-[9px] font-bold uppercase text-amber-400 flex items-center gap-1 mb-2">
                  <Briefcase className="size-3" /> Accountant must complete ({accountantTasks.length} items)
                </p>
                <div className="space-y-2 pb-2">
                  {accountantTasks.map((item, i) => (
                    <CopyField key={`acct-${i}`} label={item.label} value={item.value} source={item.source} variant="accountant" highlighted={showPanelHighlight} />
                  ))}
                </div>
              </div>
            </div>

            <div className="shrink-0 px-3 py-2 border-t border-white/[0.04] max-h-20 overflow-y-auto">
              {log.map((line, i) => (
                <p key={i} className="text-[10px] text-zinc-600 leading-snug">{line}</p>
              ))}
            </div>
          </div>
        </div>

        <div className={`shrink-0 px-4 py-2.5 border-t border-white/[0.06] flex items-center gap-3 bg-zinc-900/40 relative transition-all duration-500 ${
          showOfficialArrow ? "ring-2 ring-red-500 ring-inset" : ""
        }`}>
          <p className="text-[10px] text-zinc-500 flex-1">
            {phase === "agent" ? "Agent navigating to How to claim…" : "\u00a0"}
          </p>
          {officialUrl && (
            <div className="relative shrink-0">
              {showOfficialArrow && <RedArrow />}
              <a href={officialUrl} target="_blank" rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[10px] font-bold text-white transition-all duration-500 ${
                  showOfficialArrow
                    ? "bg-emerald-600 ring-2 ring-red-500 shadow-[0_0_14px_rgba(239,68,68,0.4)]"
                    : "bg-emerald-600"
                }`}>
                Official site <ExternalLink className="size-3" />
              </a>
            </div>
          )}
        </div>

        <style>{`
          @keyframes agentCursor {
            0%   { transform: translate(0, 0); }
            25%  { transform: translate(140px, 80px); }
            50%  { transform: translate(50px, 160px); }
            75%  { transform: translate(180px, 100px); }
            100% { transform: translate(90px, 40px); }
          }
        `}</style>
      </div>
    </div>
  );
}
