/** Shared ARIA product branding — orchestrator + specialist agents */

export const ARIA_NAME = "ARIA";
export const ARIA_TAGLINE = "Autonomous Recovery & Intelligence Agent";
export const ARIA_SUBTITLE = "Your financial orchestrator for Xero";

export const ARIA_AGENTS = [
  {
    id: "orchestrator",
    name: "ARIA",
    role: "Orchestrator",
    emoji: "✦",
    color: "violet",
    description: "Runs the zero-token scan pipeline and routes work to specialist agents.",
  },
  {
    id: "profile",
    name: "Profile Agent",
    role: "Xero Reader",
    emoji: "📊",
    color: "sky",
    description: "Pulls P&L, invoices, fixed assets, and org profile from live Xero API.",
  },
  {
    id: "entitlements",
    name: "Entitlements Agent",
    role: "HMRC Specialist",
    emoji: "🏛️",
    color: "emerald",
    description: "Matches statutory rights — late payment interest, NI allowance, R&D, capital allowances.",
  },
  {
    id: "grants",
    name: "Grants Agent",
    role: "Funding Scout",
    emoji: "🎯",
    color: "purple",
    description: "Scores 10+ UK/EU programmes against your revenue, sector, and headcount.",
  },
  {
    id: "cash",
    name: "Cash Agent",
    role: "Runway Analyst",
    emoji: "💷",
    color: "amber",
    description: "Calculates burn rate, runway days, payables pressure, and chase priorities.",
  },
  {
    id: "apply",
    name: "Apply Agent",
    role: "GOV.UK Navigator",
    emoji: "🤖",
    color: "indigo",
    description: "Opens official grant pages, navigates how-to-claim, pre-fills from your Xero data.",
  },
] as const;

export const ARIA_STATS = [
  { value: "£26B", label: "unpaid UK B2B invoices right now" },
  { value: "49%", label: "of SME invoices paid late" },
  { value: "82%", label: "of business failures involve cash flow" },
  { value: "38/day", label: "UK firms close from late payment" },
] as const;

export const ARIA_INTRO_KEY = "aria_intro_v2";

/** Clear all intro/demo skip flags — call on /aria load so the full story always replays. */
export function resetAriaDemoSession(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(ARIA_INTRO_KEY);
  sessionStorage.removeItem("aria_demo_flow_v1");
  sessionStorage.removeItem("aria_intro_complete");
  localStorage.removeItem("aria_intro_complete");
}

export function hasSeenAriaIntro(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(ARIA_INTRO_KEY) === "1";
}

export function markAriaIntroComplete(): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(ARIA_INTRO_KEY, "1");
}
