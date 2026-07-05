/** Which matched grants / entitlements support Agentic Apply for the UK demo */

export interface GrantApplyShape {
  id: string;
  category: string;
  pool?: string;
  apply_url?: string;
  canonical_url?: string;
  source_url?: string;
  eligibility_blockers?: string[];
}

export interface EntitlementApplyShape {
  id: string;
  category?: string;
  application_url?: string;
  learn_more_url?: string;
}

export interface ApplyTarget {
  id: string;
  name: string;
  description: string;
  apply_url: string;
  eligibility_reasons: string[];
  confidence_pct?: number;
}

/** Hide stale / irrelevant matches (e.g. World Bank for UK Ltd) */
export function isDisplayableGrant(grant: GrantApplyShape): boolean {
  if (grant.id === "world_bank_sme_finance") return false;
  if (grant.category === "international_fund" && grant.pool === "GLOBAL") return false;
  if (grant.eligibility_blockers?.some(b => b.includes("UK businesses"))) return false;
  return true;
}

export function resolveEntitlementPortalUrl(opp: EntitlementApplyShape): string {
  const learn = opp.learn_more_url ?? "";
  const apply = opp.application_url ?? "";
  if (learn.includes("gov.uk")) return learn;
  if (apply.includes("gov.uk")) return apply;
  return learn || apply;
}

export function canAIApply(grant: GrantApplyShape): boolean {
  if (!isDisplayableGrant(grant)) return false;
  const url = grant.apply_url || grant.canonical_url || grant.source_url;
  return !!(url && url !== "#");
}

/** Entitlements with official guidance or application URL (prefer GOV.UK for live agent) */
export function canAIApplyEntitlement(opp: EntitlementApplyShape): boolean {
  const portal = resolveEntitlementPortalUrl(opp);
  if (!portal || portal === "#") return false;
  if (portal.includes("find-local-council")) return false;
  return true;
}

export function grantToApplyTarget(grant: {
  id: string;
  name: string;
  description: string;
  apply_url?: string;
  canonical_url?: string;
  source_url?: string;
  eligibility_reasons: string[];
  confidence_pct?: number;
}): ApplyTarget {
  return {
    id: grant.id,
    name: grant.name,
    description: grant.description,
    apply_url: grant.apply_url || grant.canonical_url || grant.source_url || "",
    eligibility_reasons: grant.eligibility_reasons,
    confidence_pct: grant.confidence_pct,
  };
}

export function opportunityToApplyTarget(opp: {
  id: string;
  name: string;
  plain_english: string;
  application_url?: string;
  learn_more_url?: string;
  eligibility_notes: string[];
}): ApplyTarget {
  return {
    id: opp.id,
    name: opp.name,
    description: opp.plain_english,
    apply_url: resolveEntitlementPortalUrl(opp),
    eligibility_reasons: opp.eligibility_notes,
  };
}

/** Grants that skip Firecrawl entirely in demo mode */
export const DEMO_SKIP_FIRECRAWL_IDS = new Set([
  "creative_industry_tax",
  "patent_box",
  "national_living_wage_uplift",
  "employment_allowance",
  "seed_enterprise_scheme",
  "eis_enterprise_scheme",
]);
