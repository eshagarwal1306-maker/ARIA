/** Which matched grants support Agentic Apply for the UK demo */

export interface GrantApplyShape {
  id: string;
  category: string;
  pool?: string;
  apply_url?: string;
  canonical_url?: string;
  source_url?: string;
  eligibility_blockers?: string[];
}

/** Hide stale / irrelevant matches (e.g. World Bank for UK Ltd) */
export function isDisplayableGrant(grant: GrantApplyShape): boolean {
  if (grant.id === "world_bank_sme_finance") return false;
  if (grant.category === "international_fund" && grant.pool === "GLOBAL") return false;
  if (grant.eligibility_blockers?.some(b => b.includes("UK businesses"))) return false;
  return true;
}

export function canAIApply(grant: GrantApplyShape): boolean {
  if (!isDisplayableGrant(grant)) return false;
  const url = grant.apply_url || grant.canonical_url || grant.source_url;
  return !!(url && url !== "#");
}

/** Grants that skip Firecrawl entirely in demo mode */
export const DEMO_SKIP_FIRECRAWL_IDS = new Set([
  "creative_industry_tax",
  "patent_box",
  "national_living_wage_uplift",
  "seed_enterprise_scheme",
  "eis_enterprise_scheme",
]);
