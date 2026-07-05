const KEY = "aria_urgent_done";

export function loadCompletedUrgentActions(connectionId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = sessionStorage.getItem(`${KEY}:${connectionId}`);
    const ids: string[] = raw ? JSON.parse(raw) : [];
    return new Set(ids);
  } catch {
    return new Set();
  }
}

export function markUrgentActionComplete(connectionId: string, actionId: string): void {
  if (typeof window === "undefined") return;
  const set = loadCompletedUrgentActions(connectionId);
  set.add(actionId);
  sessionStorage.setItem(`${KEY}:${connectionId}`, JSON.stringify([...set]));
}
