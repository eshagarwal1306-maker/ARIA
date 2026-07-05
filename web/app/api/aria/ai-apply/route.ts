import { NextRequest, NextResponse } from "next/server";
import {
  clearByScrapeId,
  clearWarmSession,
  destroyAllActiveSessions,
  getWarmSession,
  registerActiveSession,
  setWarmSession,
} from "@/lib/firecrawl-session-cache";
import { getDemoPreset } from "@/lib/apply-demo-presets";

export const runtime = "nodejs";
export const maxDuration = 120;

type FirecrawlInteract = {
  success?: boolean;
  liveViewUrl?: string;
  interactiveLiveViewUrl?: string;
  output?: string;
  error?: string;
  data?: {
    liveViewUrl?: string;
    interactiveLiveViewUrl?: string;
    output?: string;
    metadata?: { liveViewUrl?: string; interactiveLiveViewUrl?: string };
  };
};

function pickWatchUrl(raw: FirecrawlInteract): string | null {
  return (
    raw.liveViewUrl ??
    raw.data?.liveViewUrl ??
    raw.data?.metadata?.liveViewUrl ??
    raw.interactiveLiveViewUrl ??
    raw.data?.interactiveLiveViewUrl ??
    null
  );
}

async function destroySession(scrapeId: string, apiKey: string, portalUrl?: string) {
  try {
    await fetch(`https://api.firecrawl.dev/v2/scrape/${scrapeId}/interact`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${apiKey}` },
    });
  } catch {
    // best-effort
  }
  clearByScrapeId(scrapeId);
  if (portalUrl) clearWarmSession(portalUrl);
}

/** If client closed the panel mid-request, kill the Firecrawl session we just created */
async function abortIfClientGone(signal: AbortSignal, scrapeId: string | null, apiKey: string) {
  if (signal.aborted && scrapeId) {
    await destroySession(scrapeId, apiKey);
    return true;
  }
  return signal.aborted;
}

async function loadDraft(grant_id: string, connection_id: string) {
  const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
  const draftRes = await fetch(
    `${backendUrl}/api/aria/grant-draft?grant_id=${encodeURIComponent(grant_id)}&connection_id=${encodeURIComponent(connection_id)}`
  );
  const draft = await draftRes.json();
  if (!draftRes.ok || draft.error) {
    throw new Error((draft.error as string) ?? "Run a scan first.");
  }
  return draft as Record<string, unknown>;
}

async function scrapePortal(portalUrl: string, apiKey: string, signal?: AbortSignal) {
  const scrapeRes = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ url: portalUrl, formats: [], waitFor: 500 }),
    signal,
  });
  const scrapeData = await scrapeRes.json();
  if (!scrapeRes.ok) {
    const errMsg = scrapeData?.error ?? scrapeData?.message ?? "Could not open portal";
    if (String(errMsg).toLowerCase().includes("concurrent")) throw new Error("CONCURRENT");
    throw new Error(errMsg);
  }
  const scrapeId = scrapeData?.data?.metadata?.scrapeId ?? scrapeData?.scrapeId;
  if (!scrapeId) throw new Error("No browser session from Firecrawl");
  registerActiveSession(scrapeId);
  return scrapeId as string;
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function openPortalWithRetry(entryUrl: string, apiKey: string, signal: AbortSignal) {
  let lastErr = "CONCURRENT";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    if (attempt > 0) {
      await destroyAllActiveSessions(apiKey);
      await sleep(3000 + attempt * 2000);
    } else {
      await destroyAllActiveSessions(apiKey);
    }
    try {
      const scrapeId = await scrapePortal(entryUrl, apiKey, signal);
      const liveViewUrl = await bootLiveView(scrapeId, apiKey, signal);
      return { scrapeId, liveViewUrl };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "unknown";
      if (msg === "CONCURRENT") {
        lastErr = msg;
        continue;
      }
      throw err;
    }
  }
  throw new Error(lastErr);
}

async function bootLiveView(scrapeId: string, apiKey: string, signal: AbortSignal) {
  const interactRes = await fetch(`https://api.firecrawl.dev/v2/scrape/${scrapeId}/interact`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      code: "return document.title || 'ready';",
      language: "node",
      timeout: 15,
    }),
    signal,
  });
  const interactData = (await interactRes.json().catch(() => ({}))) as FirecrawlInteract;
  const errMsg = interactData.error ?? "";
  if (String(errMsg).includes("concurrent")) throw new Error("CONCURRENT");
  const liveViewUrl = pickWatchUrl(interactData);
  if (!liveViewUrl) throw new Error(errMsg || "No live browser URL");
  return liveViewUrl;
}

function concurrentError() {
  return NextResponse.json(
    { error: "Firecrawl busy — close Apply with AI and wait ~10s, then try again." },
    { status: 429 }
  );
}

function clientGone() {
  return new NextResponse(null, { status: 499 });
}

type Pathway = {
  apply_method?: string;
  entry_url?: string;
  start_url?: string;
  destination_url?: string;
  destination_label?: string;
  steps?: { id: number; label: string; where?: string }[];
};

function prefillText(prefill: { field: string; value: unknown }[]) {
  return prefill
    .filter(e => e.value != null && String(e.value) !== "false")
    .map(e => `${e.field}: ${e.value}`)
    .join(". ");
}

function buildDiscoverPrompt(grantName: string, pathway: Pathway, company: string) {
  const steps = (pathway.steps ?? []).map(s => `${s.id}. ${s.label}`).join(" ");
  return [
    `You are Aria, a UK funding agent helping "${company}" with "${grantName}".`,
    `Official pathway: ${steps}`,
    "On this page: read eligibility and HOW TO CLAIM. Summarise 3-4 bullet points of what the business must do next.",
    "If you see a link to apply, register, or start — note the URL but do not click yet.",
    "Do NOT submit anything.",
  ].join(" ");
}

function buildGuidanceNavigatePrompt(grantName: string, pathway: Pathway, company: string) {
  const dest = pathway.destination_label ?? "how to claim";
  const steps = (pathway.steps ?? []).map(s => `${s.id}. ${s.label}`).join(" ");
  return [
    `You are Aria helping "${company}" with "${grantName}".`,
    `Pathway: ${steps}`,
    "In ONE pass: read eligibility on this page, then scroll/navigate to the 'How to claim', 'How to apply', or 'Claim relief' section.",
    "Click in-page anchors or table-of-contents links if present. Stop when that section is clearly visible.",
    `User files via: ${dest}. Do NOT submit. Do NOT leave this domain except official in-page links.`,
    "Briefly summarise what the user must do next in 2-3 sentences.",
  ].join(" ");
}

function buildHowToClaimPrompt(grantName: string, pathway: Pathway, company: string) {
  const dest = pathway.destination_label ?? "how to claim";
  return [
    `You are Aria helping "${company}" with "${grantName}".`,
    "On this official guidance page, scroll down and navigate to the section about HOW TO CLAIM or HOW TO APPLY.",
    "Click any on-page anchor or table-of-contents link for 'How to claim', 'Claim relief', 'Apply', or similar.",
    "Stop when the 'How to claim' / application instructions section is visible on screen.",
    `The user will file via: ${dest}. Do NOT submit anything. Do NOT leave this site unless following an official in-page link.`,
  ].join(" ");
}

function buildNavigatePrompt(grantName: string, pathway: Pathway, company: string) {
  const dest = pathway.destination_url ?? "";
  const label = pathway.destination_label ?? "application portal";
  return [
    `You are Aria helping "${company}" apply for "${grantName}".`,
    `Navigate to the real application destination: ${label} (${dest}).`,
    "Click Apply, Register, Sign in, or Start application links. Follow links until you reach a form or the funding portal.",
    `If not on ${dest} yet, get there via official links only.`,
    "Do NOT submit. Stop when you reach a form or the destination portal homepage.",
  ].join(" ");
}

function buildApplyPrompt(grantName: string, pathway: Pathway, company: string, prefill: { field: string; value: unknown }[]) {
  const data = prefillText(prefill);
  return [
    `You are Aria pre-filling "${grantName}" for "${company}".`,
    data ? `Xero data: ${data}.` : "",
    "Fill every visible registration or application field you can. Stay on this site.",
    "Do NOT click final Submit or Pay.",
  ].join(" ");
}

async function runInteract(
  scrapeId: string,
  apiKey: string,
  prompt: string,
  signal: AbortSignal,
  timeout = 75
) {
  const interactRes = await fetch(`https://api.firecrawl.dev/v2/scrape/${scrapeId}/interact`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ prompt, timeout }),
    signal,
  });
  const interactData = (await interactRes.json().catch(() => ({}))) as FirecrawlInteract;
  const errText = String(interactData.error ?? "").toLowerCase();
  const dead = errText.includes("job not found") || errText.includes("not found");
  if (dead) clearByScrapeId(scrapeId);
  return { ok: interactRes.ok && !dead, data: interactData, liveViewUrl: pickWatchUrl(interactData), dead };
}

function fallbackNavigation(pathway: Pathway, method: string) {
  return {
    title: "How to claim — official guidance",
    message: "Open the GOV.UK page below and scroll to the How to claim section.",
    nextAction:
      method === "tax_return"
        ? "Copy qualifying spend from the panel → your accountant files CT600"
        : method === "payroll"
          ? "Open Xero Payroll → Settings → Employer"
          : "Follow the highlighted section on the official site",
    arrow: { top: "56%", left: "48%" },
    spotlight: { top: "48%", left: "10%", width: "80%", height: "28%" },
  };
}

export async function POST(req: NextRequest) {
  const signal = req.signal;
  const body = await req.json();
  const {
    phase = "start",
    grant_id,
    grant_name,
    apply_url,
    connection_id,
    scrape_id,
    portal_url,
    prefill,
  } = body;

  const apiKey = process.env.FIRECRAWL_API_KEY;

  if (phase === "close") {
    if (apiKey && scrape_id) {
      await destroySession(scrape_id, apiKey);
    }
    if (portal_url) clearWarmSession(portal_url);
    return NextResponse.json({ ok: true, closed: scrape_id ?? null });
  }

  if (phase === "warm") {
    if (!apiKey || !portal_url) {
      return NextResponse.json({ ok: false, reason: "no key or url" });
    }
    const existing = getWarmSession(portal_url);
    if (existing) {
      return NextResponse.json({ ok: true, cached: true, ...existing });
    }
    let scrapeId: string | null = null;
    try {
      scrapeId = await scrapePortal(portal_url, apiKey);
      if (await abortIfClientGone(signal, scrapeId, apiKey)) return clientGone();

      const liveViewUrl = await bootLiveView(scrapeId, apiKey, signal);
      if (await abortIfClientGone(signal, scrapeId, apiKey)) return clientGone();

      setWarmSession(portal_url, scrapeId, liveViewUrl);
      return NextResponse.json({ ok: true, cached: false, scrapeId, liveViewUrl, portalUrl: portal_url });
    } catch (err: unknown) {
      if (scrapeId) await destroySession(scrapeId, apiKey);
      if (signal.aborted) return clientGone();
      const msg = err instanceof Error ? err.message : "unknown";
      if (msg === "CONCURRENT") return NextResponse.json({ ok: false, error: msg }, { status: 429 });
      return NextResponse.json({ ok: false, error: msg }, { status: 502 });
    }
  }

  if (phase === "start") {
    if (!grant_id || !connection_id) {
      return NextResponse.json({ error: "grant_id and connection_id required" }, { status: 400 });
    }
    const grantId = grant_id as string;
    const connId = connection_id as string;
    if (!apiKey) {
      return NextResponse.json({ error: "FIRECRAWL_API_KEY not set in web/.env.local" }, { status: 503 });
    }

    let scrapeId: string | null = null;
    try {
      const draft = await loadDraft(grantId, connId);
      if (signal.aborted) return clientGone();

      const resolvedPortal =
        (draft.portal_url as string) ??
        (draft.apply_url as string) ??
        apply_url ??
        "";

      if (!resolvedPortal || resolvedPortal === "#") {
        return NextResponse.json({ error: "No application portal for this grant." }, { status: 400 });
      }

      const company = (draft.company as string) ?? "Your company";
      const evidence = (draft.eligibility_evidence as { field: string; value: unknown }[]) ?? [];
      const portalMode = (draft.portal_mode as string) ?? "guidance";
      const pathway = (draft.application_pathway as Pathway) ?? {};
      const prefilledSections = (draft.prefilled_sections as { title: string; draft: string; from_xero?: boolean }[]) ?? [];
      const entryUrl = pathway.entry_url ?? pathway.start_url ?? resolvedPortal;

      // Always fresh session — reusing warm cache caused "Job not found" after close/rerun
      clearWarmSession(entryUrl);

      const key = apiKey!;

      const destLabel = pathway.destination_label ?? "application destination";
      const log = [
        `Loaded ${company} from Xero`,
        `Pathway → ${destLabel}`,
        `Eligibility: ${draft.confidence_pct}%`,
      ];

      try {
        const opened = await openPortalWithRetry(entryUrl, key, signal);
        scrapeId = opened.scrapeId;
        if (await abortIfClientGone(signal, scrapeId, key)) return clientGone();

        log.splice(1, 0, `Opened ${entryUrl.replace(/^https?:\/\//, "").split("/")[0]}`);

        return NextResponse.json({
          phase: "start",
          scrapeId,
          liveViewUrl: opened.liveViewUrl,
          portalUrl: resolvedPortal,
          entryUrl,
          portalMode,
          pathway,
          company,
          grant_name: grant_name ?? draft.grant_name,
          prefill: evidence,
          prefilledSections,
          aiPrefilled: draft.ai_prefilled ?? [],
          accountantTasks: draft.accountant_tasks ?? [],
          qualifyingEstimate: draft.qualifying_expenditure_estimate ?? null,
          log,
        });
      } catch (portalErr: unknown) {
        const portalMsg = portalErr instanceof Error ? portalErr.message : "unknown";
        if (portalMsg !== "CONCURRENT") throw portalErr;

        const method = pathway.apply_method ?? "guidance";
        const demo = getDemoPreset(grantId);
        const completedSteps = demo?.agentSteps.map(s => s.activePathwayStep) ?? [1];
        if (demo?.log) log.push(...demo.log);
        else log.push("Live browser busy — pathway + Xero draft still ready");

        return NextResponse.json({
          phase: "start",
          offline: true,
          scrapeId: null,
          liveViewUrl: null,
          portalUrl: resolvedPortal,
          entryUrl,
          portalMode,
          pathway,
          company,
          grant_name: grant_name ?? draft.grant_name,
          prefill: evidence,
          prefilledSections,
          aiPrefilled: draft.ai_prefilled ?? [],
          accountantTasks: draft.accountant_tasks ?? [],
          qualifyingEstimate: draft.qualifying_expenditure_estimate ?? null,
          navigationGuide: fallbackNavigation(pathway, method),
          completedSteps,
          log,
        });
      }
    } catch (err: unknown) {
      if (scrapeId && apiKey) await destroySession(scrapeId, apiKey);
      if (signal.aborted) return clientGone();
      const msg = err instanceof Error ? err.message : "unknown";
      if (msg === "CONCURRENT") return concurrentError();
      if (msg.toLowerCase().includes("job not found")) {
        return NextResponse.json(
          { error: "Browser session ended — wait ~10s, then Apply again." },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }

  if (phase === "agent") {
    const grantId = body.grant_id as string | undefined;
    const demo = grantId ? getDemoPreset(grantId) : null;
    const pathway = (body.pathway ?? {}) as Pathway;
    const method = pathway.apply_method ?? "guidance";
    const company = body.company ?? "Your company";
    const evidence = (prefill ?? []) as { field: string; value: unknown }[];

    if (!apiKey || !scrape_id) {
      return NextResponse.json({ error: "scrape_id required" }, { status: 400 });
    }

    const agentLog: string[] = [];
    const agentSteps: { step: string; output: string; completedStepId: number }[] = [];
    const completedSteps: number[] = [];
    let liveViewUrl: string | null = null;
    let formFilled = false;

    const guidanceMethods = new Set(["tax_return", "payroll", "advance_assurance", "guidance"]);
    const isGuidance = guidanceMethods.has(method);

    try {
      if (isGuidance) {
        agentLog.push("Agent navigating to How to claim…");
        const guide = await runInteract(
          scrape_id,
          apiKey,
          buildGuidanceNavigatePrompt(grant_name ?? "this grant", pathway, company),
          signal,
          55
        );
        if (signal.aborted) {
          await destroySession(scrape_id, apiKey);
          return clientGone();
        }
        liveViewUrl = guide.liveViewUrl ?? liveViewUrl;
        const guideOut = String(guide.data.output ?? "").slice(0, 500);
        if (guide.ok) {
          completedSteps.push(1);
          agentSteps.push({
            step: "guidance",
            output: guideOut || "How to claim section visible.",
            completedStepId: 1,
          });
          agentLog.push("How to apply is on screen — continue from the live page");
        } else {
          agentLog.push("Using saved pathway — open official link on the grant card");
          completedSteps.push(1);
        }

        if (method === "advance_assurance") {
          agentLog.push("Opening HMRC advance assurance route…");
          const navigate = await runInteract(
            scrape_id,
            apiKey,
            buildNavigatePrompt(grant_name ?? "this grant", pathway, company),
            signal,
            55
          );
          if (signal.aborted) {
            await destroySession(scrape_id, apiKey);
            return clientGone();
          }
          liveViewUrl = navigate.liveViewUrl ?? liveViewUrl;
          if (navigate.ok) {
            completedSteps.push(2);
            agentSteps.push({
              step: "navigate",
              output: String(navigate.data.output ?? "").slice(0, 400) || "Advance assurance page open.",
              completedStepId: 2,
            });
            agentLog.push("Advance assurance route open — paste Xero figures from panel");
          }
        }
      } else if (method === "online_form") {
        agentLog.push("Agent opening guidance then portal…");
        const guide = await runInteract(
          scrape_id,
          apiKey,
          buildGuidanceNavigatePrompt(grant_name ?? "this grant", pathway, company),
          signal,
          50
        );
        if (signal.aborted) {
          await destroySession(scrape_id, apiKey);
          return clientGone();
        }
        liveViewUrl = guide.liveViewUrl ?? liveViewUrl;
        if (guide.ok) {
          completedSteps.push(1);
          agentSteps.push({ step: "discover", output: String(guide.data.output ?? "").slice(0, 400), completedStepId: 1 });
        }
        agentLog.push(`Navigating to ${pathway.destination_label ?? "application portal"}…`);
        const navigate = await runInteract(
          scrape_id,
          apiKey,
          buildNavigatePrompt(grant_name ?? "this grant", pathway, company),
          signal,
          60
        );
        if (signal.aborted) {
          await destroySession(scrape_id, apiKey);
          return clientGone();
        }
        liveViewUrl = navigate.liveViewUrl ?? liveViewUrl;
        const navOut = String(navigate.data.output ?? "").slice(0, 400);
        if (navigate.ok) {
          completedSteps.push(2);
          agentSteps.push({ step: "navigate", output: navOut, completedStepId: 2 });
          if (navOut) agentLog.push(navOut.slice(0, 180));

          agentLog.push("Pre-filling application from Xero…");
          const apply = await runInteract(
            scrape_id,
            apiKey,
            buildApplyPrompt(grant_name ?? "this grant", pathway, company, evidence),
            signal,
            75
          );
          if (signal.aborted) {
            await destroySession(scrape_id, apiKey);
            return clientGone();
          }
          liveViewUrl = apply.liveViewUrl ?? liveViewUrl;
          const applyOut = String(apply.data.output ?? "").slice(0, 400);
          formFilled = apply.ok && !!applyOut;
          if (apply.ok) {
            completedSteps.push(3);
            agentSteps.push({ step: "apply", output: applyOut, completedStepId: 3 });
          }
          agentLog.push(formFilled ? "Form fields pre-filled — copy any gaps from the panel" : "Portal open — paste Xero fields from the panel");
        }
      }

      if (!completedSteps.length && demo) {
        agentLog.push(...demo.log);
        for (const s of demo.agentSteps) {
          if (!completedSteps.includes(s.activePathwayStep)) completedSteps.push(s.activePathwayStep);
          agentSteps.push({ step: s.step, output: s.output, completedStepId: s.activePathwayStep });
        }
      }

      const status = formFilled
        ? "form_filled"
        : isGuidance
          ? "guidance_ready"
          : completedSteps.length
            ? "pathway_done"
            : "pathway_draft";

      const lastOut = agentSteps[agentSteps.length - 1]?.output ?? "";
      const navigationGuide = {
        title: "How to claim — agent stopped here",
        message: lastOut.slice(0, 280) || "Read the highlighted section on the live page.",
        nextAction:
          method === "tax_return"
            ? "Copy qualifying spend from the panel → your accountant files CT600"
            : method === "payroll"
              ? "Open Xero Payroll → Settings → Employer"
              : method === "advance_assurance"
                ? "Complete HMRC advance assurance — paste Xero figures"
                : formFilled
                  ? "Review pre-filled fields before submit"
                  : "Follow the highlighted section — paste Xero data where needed",
        arrow: { top: "56%", left: "48%" },
        spotlight: { top: "48%", left: "10%", width: "80%", height: "28%" },
      };

      return NextResponse.json({
        phase: "agent",
        scrapeId: scrape_id,
        liveViewUrl,
        log: agentLog,
        agentSteps,
        completedSteps,
        formFilled,
        status,
        destinationLabel: pathway.destination_label ?? demo?.destinationLabel,
        userStepsRemain: (pathway.steps?.length ?? 1) - completedSteps.length,
        navigationGuide,
      });
    } catch (err: unknown) {
      if (signal.aborted) {
        await destroySession(scrape_id, apiKey);
        return clientGone();
      }
      agentLog.push("Live agent unavailable — pathway + Xero draft still saved");
      return NextResponse.json({
        phase: "agent",
        scrapeId: scrape_id,
        liveViewUrl,
        log: agentLog,
        agentSteps: demo?.agentSteps.map(s => ({ step: s.step, output: s.output, completedStepId: s.activePathwayStep })) ?? [],
        completedSteps: [1],
        formFilled: false,
        status: "guidance_ready",
        destinationLabel: pathway.destination_label ?? demo?.destinationLabel,
        navigationGuide: fallbackNavigation(pathway, method),
        fallback: true,
      });
    }
  }

  if (phase === "fill") {
    if (!apiKey || !scrape_id) {
      return NextResponse.json({ error: "scrape_id required" }, { status: 400 });
    }

    const portalMode = body.portal_mode ?? "interactive_form";
    if (portalMode !== "interactive_form") {
      return NextResponse.json({
        phase: "fill",
        skipped: true,
        log: ["No online form for this grant — Xero draft is in the panel below"],
        status: "draft_ready",
      });
    }

    const evidence = (prefill ?? []) as { field: string; value: unknown }[];
    const prefillText = evidence
      .filter(e => e.value != null && String(e.value) !== "false")
      .map(e => `${e.field}: ${e.value}`)
      .join(". ");

    const prompt = [
      `You are on a UK grant APPLICATION portal (e.g. apply-for-innovation-funding.service.gov.uk).`,
      `Pre-fill visible application or registration fields for "${grant_name}".`,
      prefillText ? `Xero data: ${prefillText}.` : "",
      "Stay on this page and domain. Do NOT open GOV.UK guidance articles.",
      "Fill company name, turnover, employees, and any visible fields. Do NOT click Submit.",
    ].filter(Boolean).join(" ");

    try {
      const interactRes = await fetch(`https://api.firecrawl.dev/v2/scrape/${scrape_id}/interact`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ prompt, timeout: 90 }),
        signal,
      });

      if (signal.aborted) {
        await destroySession(scrape_id, apiKey);
        return clientGone();
      }

      const interactData = (await interactRes.json().catch(() => ({}))) as FirecrawlInteract;
      const filled = interactRes.ok && !!(interactData.output || interactData.success);
      const log = filled
        ? ["AI filled application fields from Xero", String(interactData.output ?? "").slice(0, 300)]
        : ["Could not find a form on this page — use the Xero draft below"];

      return NextResponse.json({
        phase: "fill",
        scrapeId: scrape_id,
        liveViewUrl: pickWatchUrl(interactData),
        log,
        status: filled ? "form_filled" : "draft_only",
        filled,
      });
    } catch (err: unknown) {
      if (signal.aborted) {
        await destroySession(scrape_id, apiKey);
        return clientGone();
      }
      throw err;
    }
  }

  return NextResponse.json({ error: `Unknown phase: ${phase}` }, { status: 400 });
}
