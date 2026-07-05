export interface ApplyInsightItem {
  label: string;
  value: string;
  source?: string;
}

export interface ApplyNavigationGuide {
  title: string;
  message: string;
  nextAction: string;
  arrow?: { top: string; left: string };
  spotlight?: { top: string; left: string; width: string; height: string };
}

export interface StoredApplyInsights {
  grantId: string;
  grantName: string;
  company: string;
  completedAt: string;
  officialUrl: string;
  destinationLabel?: string;
  navigationGuide: ApplyNavigationGuide | null;
  aiPrefilled: ApplyInsightItem[];
  accountantTasks: ApplyInsightItem[];
  qualifyingEstimate?: {
    estimated_core_gbp: number;
    total_expenses_gbp: number;
    estimated_relief_range_gbp: [number, number];
  } | null;
  completedSteps: number[];
}

const KEY = "aria_apply_insights";

export function loadApplyInsights(connectionId: string): Record<string, StoredApplyInsights> {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(`${KEY}:${connectionId}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveApplyInsight(connectionId: string, insight: StoredApplyInsights): void {
  if (typeof window === "undefined") return;
  const all = loadApplyInsights(connectionId);
  all[insight.grantId] = insight;
  sessionStorage.setItem(`${KEY}:${connectionId}`, JSON.stringify(all));
}

export function clearApplyInsight(connectionId: string, grantId: string): void {
  if (typeof window === "undefined") return;
  const all = loadApplyInsights(connectionId);
  delete all[grantId];
  sessionStorage.setItem(`${KEY}:${connectionId}`, JSON.stringify(all));
}
