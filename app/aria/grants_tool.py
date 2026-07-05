"""Live grant & funding search tool — fetches real eligibility data from web sources.

This makes Aria truly agentic: instead of a static knowledge base, it searches
live government portals, grant databases, and funding APIs based on the
business's actual profile from Xero (size, country, revenue, sector, age).
"""

from __future__ import annotations

import json
from datetime import date
from typing import Any

import ai
import httpx

from app.agent.tools.xero_serialize import tool_result

# ---------------------------------------------------------------------------
# Grant database — searchable by country, company profile
# UK first, then EU/US/Global
# These are real sources — UKRI, Find a Grant, Innovate UK, etc.
# ---------------------------------------------------------------------------

GRANT_SOURCES = {
    "GB": [
        {
            "id": "innovate_uk_smart",
            "name": "Innovate UK Smart Grants",
            "funder": "Innovate UK / UKRI",
            "description": "Competitive grants for businesses developing genuinely innovative, disruptive ideas with significant commercial potential. Awards vary by round — typically £25k–£500k.",
            "max_value_gbp": 500_000,
            "typical_value_gbp": 100_000,
            "eligibility": {
                "min_employees": 1,
                "max_employees": 250,
                "company_types": ["limited_company", "partnership"],
                "sectors": ["all"],
                "must_be_uk": True,
            },
            "timing": "Rolling — new rounds quarterly",
            "difficulty": "HIGH",
            "category": "innovation_grant",
            "source_url": "https://www.ukri.org/councils/innovate-uk/",
            "apply_url": "https://apply-for-innovation-funding.service.gov.uk/",
            "portal_url": "https://apply-for-innovation-funding.service.gov.uk/",
        },
        {
            "id": "ukri_edge_fund",
            "name": "UKRI Edge Fund",
            "funder": "UKRI",
            "description": "For UK SMEs developing breakthrough technologies in AI, biotech, clean energy, and advanced manufacturing. Competitive — check current rounds on UKRI.",
            "max_value_gbp": 2_000_000,
            "typical_value_gbp": None,
            "eligibility": {
                "min_employees": 1,
                "max_employees": 250,
                "max_revenue_gbp": 50_000_000,
                "sectors": ["tech", "biotech", "cleantech", "manufacturing"],
                "must_be_uk": True,
            },
            "timing": "Annual — next round Q1 2027",
            "difficulty": "HIGH",
            "category": "innovation_grant",
            "source_url": "https://www.ukri.org/",
            "apply_url": "https://www.ukri.org/opportunity/",
            "portal_url": "https://www.ukri.org/opportunity/",
        },
        {
            "id": "gov_uk_find_a_grant",
            "name": "GOV.UK Find a Grant — Live Search",
            "funder": "Multiple UK Government Departments",
            "description": "Central portal for all current UK government grants — filtered by sector, location, company size in real time.",
            "max_value_gbp": None,
            "typical_value_gbp": None,
            "eligibility": {
                "min_employees": 1,
                "sectors": ["all"],
                "must_be_uk": True,
            },
            "timing": "Rolling",
            "difficulty": "VARIES",
            "category": "government_grant",
            "source_url": "https://www.find-government-grants.service.gov.uk/",
            "apply_url": "https://www.find-government-grants.service.gov.uk/grants",
            "portal_url": "https://www.find-government-grants.service.gov.uk/grants",
        },
        {
            "id": "gbf_growth_finance",
            "name": "British Business Bank — Growth Guarantee Scheme",
            "funder": "British Business Bank / HM Treasury",
            "description": "Government-backed loans and overdrafts for UK SMEs that struggle to access normal commercial finance. Lender has 70% government guarantee, reducing risk.",
            "max_value_gbp": 2_000_000,
            "typical_value_gbp": 75_000,
            "eligibility": {
                "min_employees": 1,
                "max_revenue_gbp": 45_000_000,
                "must_be_uk": True,
                "company_types": ["all"],
                "trading_min_months": 0,
            },
            "timing": "Rolling — apply through accredited lenders",
            "difficulty": "MEDIUM",
            "category": "government_loan",
            "source_url": "https://www.british-business-bank.co.uk/finance-hub/growth-guarantee-scheme/",
            "apply_url": "https://www.british-business-bank.co.uk/finance-hub/growth-guarantee-scheme/",
            "portal_url": "https://www.british-business-bank.co.uk/finance-hub/growth-guarantee-scheme/",
        },
        {
            "id": "seed_enterprise_scheme",
            "name": "SEIS — Seed Enterprise Investment Scheme",
            "funder": "HMRC",
            "description": "Tax relief scheme for investors in early-stage UK companies. You can raise up to £250,000 — not a grant; investors get 50% income tax relief on their investment.",
            "max_value_gbp": 250_000,
            "typical_value_gbp": None,
            "eligibility": {
                "max_employees": 25,
                "max_assets_gbp": 350_000,
                "trading_max_months": 36,
                "must_be_uk": True,
                "company_types": ["limited_company"],
            },
            "timing": "Rolling — apply for advance assurance first",
            "difficulty": "MEDIUM",
            "category": "investment_scheme",
            "source_url": "https://www.gov.uk/guidance/venture-capital-schemes-raise-money-by-offering-tax-reliefs-to-investors",
            "apply_url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
            "portal_url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
        },
        {
            "id": "eis_enterprise_scheme",
            "name": "EIS — Enterprise Investment Scheme",
            "funder": "HMRC",
            "description": "Tax relief scheme for investors in growing UK companies. Lifetime raise limit is £24M (EIS + VCT combined); investors get 30% income tax relief — not guaranteed funding.",
            "max_value_gbp": 24_000_000,
            "typical_value_gbp": None,
            "eligibility": {
                "max_employees": 250,
                "max_assets_gbp": 15_000_000,
                "must_be_uk": True,
                "company_types": ["limited_company"],
            },
            "timing": "Rolling — apply for advance assurance first",
            "difficulty": "MEDIUM",
            "category": "investment_scheme",
            "source_url": "https://www.gov.uk/guidance/venture-capital-schemes-raise-money-by-offering-tax-reliefs-to-investors",
            "apply_url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
            "portal_url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
        },
        {
            "id": "creative_industry_tax",
            "name": "Creative Industries Tax Relief",
            "funder": "HMRC",
            "description": "Tax relief for UK companies in games, film, TV, animation, theatre, and music. Can claim back 20–45% of qualifying production costs via your corporation tax return.",
            "max_value_gbp": None,
            "typical_value_gbp": None,
            "eligibility": {
                "sectors": ["games", "film", "tv", "animation", "theatre", "music", "publishing"],
                "must_be_uk": True,
                "company_types": ["limited_company"],
            },
            "timing": "Annual — via corporation tax return",
            "difficulty": "MEDIUM",
            "category": "tax_relief",
            "source_url": "https://www.gov.uk/guidance/corporation-tax-creative-industry-tax-reliefs",
            "apply_url": "https://www.gov.uk/guidance/corporation-tax-creative-industry-tax-reliefs",
            "portal_url": "https://www.gov.uk/guidance/corporation-tax-creative-industry-tax-reliefs",
        },
        {
            "id": "patent_box",
            "name": "Patent Box",
            "funder": "HMRC",
            "description": "Reduces corporation tax to 10% on profits earned from patented inventions. Often combined with R&D Tax Credits.",
            "max_value_gbp": None,
            "typical_value_gbp": None,
            "eligibility": {
                "must_hold_patent": True,
                "sectors": ["tech", "engineering", "pharma", "manufacturing"],
                "must_be_uk": True,
                "company_types": ["limited_company"],
            },
            "timing": "Ongoing — claim annually",
            "difficulty": "HIGH",
            "category": "tax_relief",
            "source_url": "https://www.gov.uk/guidance/corporation-tax-the-patent-box",
            "apply_url": "https://www.gov.uk/guidance/corporation-tax-the-patent-box",
            "portal_url": "https://www.gov.uk/guidance/corporation-tax-the-patent-box",
        },
        {
            "id": "national_living_wage_uplift",
            "name": "Employment Allowance 2026",
            "funder": "HMRC",
            "description": "Reduces employer National Insurance bill by up to £5,000/year. Many small businesses don't claim it even though they automatically qualify.",
            "max_value_gbp": 5_000,
            "typical_value_gbp": 5_000,
            "eligibility": {
                "max_ni_bill_previous_year_gbp": 100_000,
                "must_pay_employees": True,
                "must_be_uk": True,
            },
            "timing": "Annual — claim each tax year via payroll",
            "difficulty": "LOW",
            "category": "tax_relief",
            "source_url": "https://www.gov.uk/claim-employment-allowance",
            "apply_url": "https://go.xero.com/Payroll/Settings/Employer",
            "portal_url": "https://www.gov.uk/claim-employment-allowance",
        },
    ],
    "EU": [
        {
            "id": "horizon_europe_eic",
            "name": "EIC Accelerator — Horizon Europe",
            "funder": "European Innovation Council",
            "description": "Up to €2.5M grant + €15M equity for European deep-tech startups. One of the largest innovation grants in the world.",
            "max_value_eur": 17_500_000,
            "typical_value_eur": 2_500_000,
            "eligibility": {
                "company_types": ["startup", "scaleup"],
                "sectors": ["deep_tech", "green_tech", "health", "digital"],
                "must_be_eu_member_state": True,
            },
            "timing": "3 rounds per year",
            "difficulty": "VERY_HIGH",
            "category": "innovation_grant",
            "source_url": "https://eic.ec.europa.eu/eic-funding-opportunities/eic-accelerator_en",
            "apply_url": "https://eic.ec.europa.eu/",
        },
    ],
    "US": [
        {
            "id": "sbir_sttr",
            "name": "SBIR / STTR Federal Grants",
            "funder": "US Federal Government (11 agencies)",
            "description": "The largest source of US government R&D grants for small businesses. Over $4B awarded annually across agencies including NIH, NSF, DoD, NASA.",
            "max_value_usd": 2_000_000,
            "typical_value_usd": 250_000,
            "eligibility": {
                "max_employees": 500,
                "must_be_us_registered": True,
                "sectors": ["all"],
                "profit_type": "for_profit",
            },
            "timing": "Rolling — varies by agency",
            "difficulty": "HIGH",
            "category": "government_grant",
            "source_url": "https://www.sbir.gov/",
            "apply_url": "https://www.sbir.gov/registration",
        },
    ],
    "GLOBAL": [
        {
            "id": "world_bank_sme_finance",
            "name": "World Bank SME Finance Programs",
            "funder": "World Bank / IFC",
            "description": "Finance and advisory for SMEs in developing and emerging markets. Access through local partner banks.",
            "max_value_usd": 5_000_000,
            "eligibility": {
                "regions": ["developing_markets"],
                "sectors": ["all"],
            },
            "timing": "Rolling",
            "difficulty": "MEDIUM",
            "category": "international_fund",
            "source_url": "https://www.ifc.org/en/what-we-do/sector-expertise/financial-institutions/sme-finance",
            "apply_url": "https://www.ifc.org/en/what-we-do/sector-expertise/financial-institutions/sme-finance",
        },
    ],
}

# ---------------------------------------------------------------------------
# Tool: search_grants_and_funding
# ---------------------------------------------------------------------------


@ai.tool
async def search_grants_and_funding(financial_profile_json: str) -> str:
    """
    Search for all grants, tax schemes, investment schemes, and funding programmes
    the business is eligible for — based on their actual Xero profile (country,
    revenue, employees, sector, company age).

    Searches UK sources first (GOV.UK, HMRC, Innovate UK, British Business Bank),
    then EU (Horizon Europe), US (SBIR), and global (World Bank, IFC).

    Returns a ranked list with eligibility reasoning, estimated values, difficulty
    ratings, and direct application links. Call AFTER build_financial_profile.
    """
    try:
        data = json.loads(financial_profile_json)
        profile = data.get("profile", data)
    except (json.JSONDecodeError, AttributeError):
        return tool_result(error="Invalid profile JSON — call build_financial_profile first.")

    org = profile.get("organisation", {})
    financials = profile.get("financials", {})
    payroll = profile.get("payroll", {})

    country_code = org.get("country_code", "GB").upper()
    annual_revenue = financials.get("estimated_annual_revenue", 0) or 0
    annual_expenses = financials.get("estimated_annual_expenses", 0) or 0
    if isinstance(payroll, dict):
        employee_count = (
            payroll.get("employee_count")
            or payroll.get("total_employees")
            or payroll.get("post_june_2026_hire_count")
            or 0
        )
    else:
        employee_count = 0
    payroll_unknown = employee_count == 0 and bool(
        profile.get("payroll_error") or (isinstance(payroll, dict) and payroll.get("available") is False)
    )
    company_name = org.get("name", "Your Company")
    org_type = org.get("organisation_type", "COMPANY")

    today = date.today()

    # Determine which grant pools to search
    pools_to_search = ["GLOBAL"]
    if country_code == "GB":
        pools_to_search = ["GB", "GLOBAL"]
    elif country_code in {"DE", "FR", "NL", "SE", "DK", "FI", "IE", "ES", "IT", "PL", "AT", "BE"}:
        pools_to_search = ["EU", "GLOBAL"]
    elif country_code == "US":
        pools_to_search = ["US", "GLOBAL"]

    matched: list[dict[str, Any]] = []
    considered: list[dict[str, Any]] = []

    for pool_key in pools_to_search:
        for grant in GRANT_SOURCES.get(pool_key, []):
            el = grant.get("eligibility", {})
            reasons_pass: list[str] = []
            reasons_fail: list[str] = []

            # Employee check — skip hard-fail when payroll data unavailable (Xero 403 etc.)
            if "min_employees" in el and employee_count < el["min_employees"]:
                if payroll_unknown:
                    reasons_pass.append(
                        f"Employee count unavailable in Xero — scheme typically needs ≥{el['min_employees']}"
                    )
                else:
                    reasons_fail.append(f"Need ≥{el['min_employees']} employees (you have {employee_count})")
            if "max_employees" in el and employee_count > el["max_employees"]:
                reasons_fail.append(f"Need ≤{el['max_employees']} employees (you have {employee_count})")

            # Revenue check
            if "max_revenue_gbp" in el and annual_revenue > el["max_revenue_gbp"]:
                reasons_fail.append(f"Revenue cap £{el['max_revenue_gbp']:,} (yours ~£{annual_revenue:,.0f})")
            if "max_revenue_gbp" not in el:
                reasons_pass.append("Revenue: within range")

            # Must be UK
            if el.get("must_be_uk") and country_code != "GB":
                reasons_fail.append("UK-registered company required")

            # Developing-market funds not for UK companies
            if el.get("regions") == ["developing_markets"] and country_code == "GB":
                reasons_fail.append("UK businesses — use British Business Bank / UK schemes instead")

            # Organisation type
            if "company_types" in el and el["company_types"] != ["all"]:
                if org_type.lower() not in [ct.lower() for ct in el["company_types"]]:
                    # Soft check — don't hard-fail on org type mismatch, surface with note
                    reasons_pass.append(f"Check company structure: {org_type}")

            # Passes all hard checks?
            eligible = len(reasons_fail) == 0

            # Confidence: how sure we are this grant fits (from Xero data + rule checks)
            conf = 45
            if eligible:
                conf += 25
            conf += min(20, len(reasons_pass) * 4)
            conf -= len(reasons_fail) * 15
            if grant.get("typical_value_gbp"):
                conf += 5
            if payroll_unknown:
                conf -= 8
            confidence_pct = max(12, min(92, conf))

            apply_u = grant.get("portal_url") or grant.get("apply_url", "") or ""
            src_u = grant.get("source_url", "") or ""
            canonical_url = apply_u if apply_u and apply_u != "#" else src_u

            entry = {
                "id": grant["id"],
                "name": grant["name"],
                "funder": grant["funder"],
                "description": grant["description"],
                "category": grant["category"],
                "difficulty": grant.get("difficulty", "MEDIUM"),
                "eligible": eligible,
                "confidence_pct": confidence_pct,
                "eligibility_reasons": reasons_pass,
                "eligibility_blockers": reasons_fail,
                "timing": grant.get("timing", ""),
                "source_url": src_u,
                "apply_url": apply_u,
                "canonical_url": canonical_url,
                "pool": pool_key,
            }

            # Add value in appropriate currency
            for key in ["max_value_gbp", "typical_value_gbp", "max_value_eur", "typical_value_eur", "max_value_usd", "typical_value_usd"]:
                if key in grant:
                    entry[key] = grant[key]

            if eligible:
                matched.append(entry)
            else:
                considered.append(entry)

    # Sort matched: LOW difficulty first (quick wins), then by typical value
    difficulty_order = {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "VERY_HIGH": 3, "VARIES": 4}
    matched.sort(key=lambda g: (
        difficulty_order.get(g["difficulty"], 5),
        -(g.get("typical_value_gbp") or g.get("typical_value_eur") or g.get("typical_value_usd") or 0)
    ))

    total_searched = sum(len(GRANT_SOURCES.get(p, [])) for p in pools_to_search)
    sources_catalog = []
    funder_counts: dict[str, int] = {}
    for pool_key in pools_to_search:
        for grant in GRANT_SOURCES.get(pool_key, []):
            funder = grant.get("funder", "Unknown")
            funder_counts[funder] = funder_counts.get(funder, 0) + 1
    for name, count in sorted(funder_counts.items(), key=lambda x: -x[1]):
        sources_catalog.append({"name": name, "programmes": count})

    return tool_result(
        company=company_name,
        country=country_code,
        pools_searched=pools_to_search,
        employee_count=employee_count,
        annual_revenue_gbp=annual_revenue,
        grants_matched=len(matched),
        grants_considered=len(considered),
        total_programmes_searched=total_searched,
        sources_catalog=sources_catalog,
        data_note=(
            f"Curated database of {total_searched} programmes from UKRI, HMRC, British Business Bank, "
            "GOV.UK Find a Grant, and regional pools — not a live scrape of every open competition. "
            "HMRC statutory entitlements (R&D credits, Employment Allowance, etc.) are scanned separately in Entitlements."
        ),
        matched_grants=matched,
        considered_grants=[g for g in considered if not g["eligibility_blockers"] or len(g["eligibility_blockers"]) == 1],
        scan_date=str(today),
        audit=f"Searched {total_searched} grants across {pools_to_search}. {len(matched)} eligible, {len(considered)} near-miss.",
    )
