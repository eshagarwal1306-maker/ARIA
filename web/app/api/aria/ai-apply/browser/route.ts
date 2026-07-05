import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Optional Firecrawl browser agent — opens a live session on the grant portal.
 * Requires FIRECRAWL_API_KEY. Does not submit forms; fills fields for user review.
 */
export async function POST(req: NextRequest) {
  const { portal_url, grant_name, company, prefill } = await req.json();

  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "FIRECRAWL_API_KEY not set — add to web/.env.local for live browser demo." },
      { status: 503 }
    );
  }

  if (!portal_url || portal_url === "#") {
    return NextResponse.json({ error: "No portal URL for this grant." }, { status: 400 });
  }

  if (portal_url.includes("go.xero.com")) {
    return NextResponse.json(
      { error: "This claim is done inside your logged-in Xero account — use the checklist steps instead." },
      { status: 400 }
    );
  }

  const prefillLines = (prefill ?? [])
    .slice(0, 12)
    .map((p: { field: string; value: string }) => `${p.field}: ${p.value}`)
    .join("\n");

  const prompt = [
    `You are helping pre-fill a UK government funding application for "${grant_name}".`,
    `Company: ${company ?? "UK SME"}.`,
    "Fill any visible form fields with the data below. Do NOT click final Submit or Pay buttons.",
    "Stop after filling fields and take a snapshot.",
    prefillLines ? `\nData to enter:\n${prefillLines}` : "",
  ].filter(Boolean).join("\n");

  try {
    const scrapeRes = await fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        url: portal_url,
        formats: ["markdown"],
        onlyMainContent: false,
        waitFor: 3000,
      }),
    });

    const scrapeJson = await scrapeRes.json();
    if (!scrapeRes.ok) {
      return NextResponse.json(
        { error: scrapeJson.error ?? scrapeJson.message ?? "Firecrawl scrape failed" },
        { status: scrapeRes.status }
      );
    }

    const scrapeId = scrapeJson?.data?.metadata?.scrapeId ?? scrapeJson?.scrapeId;
    const liveViewUrl =
      scrapeJson?.data?.metadata?.liveViewUrl ??
      scrapeJson?.data?.liveViewUrl ??
      null;

    if (!scrapeId) {
      return NextResponse.json(
        { error: "No browser session returned from Firecrawl", liveViewUrl },
        { status: 502 }
      );
    }

    const interactRes = await fetch(`https://api.firecrawl.dev/v2/scrape/${scrapeId}/interact`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ prompt, timeout: 90 }),
    });

    const interactJson = await interactRes.json().catch(() => ({}));
    const interactLive =
      interactJson?.liveViewUrl ??
      interactJson?.data?.liveViewUrl ??
      interactJson?.data?.metadata?.liveViewUrl ??
      liveViewUrl;

    return NextResponse.json({
      scrapeId,
      liveViewUrl: interactLive,
      status: interactRes.ok ? "running" : "view_only",
      log: interactRes.ok
        ? ["Browser session opened", "Agent is filling visible fields…", "Review before you submit"]
        : ["Browser opened — agent step skipped", "You can watch the portal live"],
      mode: "firecrawl",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "unknown";
    return NextResponse.json({ error: `Firecrawl error: ${msg}` }, { status: 500 });
  }
}
