/**
 * In-memory warm Firecrawl sessions for demo speed.
 * Reuse scrapeId + liveViewUrl while the browser session is still alive (~5 min).
 */

export type WarmSession = {
  scrapeId: string;
  liveViewUrl: string;
  portalUrl: string;
  warmedAt: number;
};

const TTL_MS = 4 * 60 * 1000; // under Firecrawl 5min inactivity timeout
const cache = new Map<string, WarmSession>();
const activeScrapeIds = new Set<string>();

function keyFor(portalUrl: string) {
  return portalUrl.replace(/\/$/, "").toLowerCase();
}

export function registerActiveSession(scrapeId: string) {
  activeScrapeIds.add(scrapeId);
}

export function unregisterActiveSession(scrapeId: string) {
  activeScrapeIds.delete(scrapeId);
  clearByScrapeId(scrapeId);
}

/** Kill every tracked browser session — frees Firecrawl concurrent slots for demo reruns */
export async function destroyAllActiveSessions(apiKey: string) {
  const ids = [...activeScrapeIds];
  activeScrapeIds.clear();
  cache.clear();
  await Promise.allSettled(
    ids.map(id =>
      fetch(`https://api.firecrawl.dev/v2/scrape/${id}/interact`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${apiKey}` },
      })
    )
  );
}

export function getWarmSession(portalUrl: string): WarmSession | null {
  const k = keyFor(portalUrl);
  const hit = cache.get(k);
  if (!hit) return null;
  if (Date.now() - hit.warmedAt > TTL_MS) {
    cache.delete(k);
    return null;
  }
  return hit;
}

export function setWarmSession(portalUrl: string, scrapeId: string, liveViewUrl: string) {
  cache.set(keyFor(portalUrl), {
    scrapeId,
    liveViewUrl,
    portalUrl,
    warmedAt: Date.now(),
  });
}

export function clearWarmSession(portalUrl: string) {
  cache.delete(keyFor(portalUrl));
}

export function clearByScrapeId(scrapeId: string) {
  activeScrapeIds.delete(scrapeId);
  for (const [k, v] of cache.entries()) {
    if (v.scrapeId === scrapeId) cache.delete(k);
  }
}
