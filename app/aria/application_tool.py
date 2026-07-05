"""Grant application drafter — uses full Xero financial profile to:
1. Verify eligibility with Xero data evidence
2. Generate a complete step-by-step application guide
3. Pre-fill the application with real company data
4. Calculate a confidence score based on data completeness
5. List exactly what's missing and how to get it

This is genuinely agentic: it uses Xero data as evidence, not just
as context. Every eligibility claim is backed by a specific data point.
"""

from __future__ import annotations

import json
from datetime import date
from typing import Any

import ai

from app.agent.tools.xero_serialize import tool_result
from app.aria.grants_tool import GRANT_SOURCES
from app.aria.scan_cache import get_full_snapshot


def _grant_by_id(grant_id: str) -> dict[str, Any] | None:
    for pool in GRANT_SOURCES.values():
        for g in pool:
            if g["id"] == grant_id:
                return g
    return None


def _find_scanned_grant(grant_id: str, snapshot: dict) -> dict[str, Any] | None:
    grants_data = snapshot.get("grants", {})
    for g in (grants_data.get("matched_grants") or []) + (grants_data.get("considered_grants") or []):
        if g.get("id") == grant_id:
            return g
    entitlements = snapshot.get("entitlements", {})
    for e in entitlements.get("matched_entitlements") or []:
        if e.get("id") == grant_id:
            return e
    raw = _grant_by_id(grant_id)
    if not raw:
        return None
    return {
        "id": raw["id"],
        "name": raw["name"],
        "apply_url": raw.get("apply_url", ""),
        "source_url": raw.get("source_url", ""),
        "canonical_url": raw.get("apply_url") or raw.get("source_url", ""),
    }


# ── Application templates per grant type ─────────────────────────────────────

GRANT_TEMPLATES: dict[str, dict[str, Any]] = {
    "innovate_uk_smart": {
        "grant_type": "competitive_grant",
        "verification_required": [
            "Genuinely innovative, disruptive project — not routine business improvement",
            "UK-registered company with fewer than 250 employees",
            "You can match fund or provide co-investment where required",
        ],
        "sections": [
            {
                "id": "business_overview",
                "title": "Business Overview",
                "description": "Describe your business, what you do, and your market.",
                "xero_fields": ["organisation.name", "organisation.legal_name", "financials.estimated_annual_revenue"],
                "word_limit": 200,
            },
            {
                "id": "innovation_description",
                "title": "The Innovation",
                "description": "What is the innovative idea? What makes it technically novel?",
                "xero_fields": [],
                "word_limit": 400,
                "needs_user_input": True,
            },
            {
                "id": "market_opportunity",
                "title": "Market Opportunity",
                "description": "Who are your customers? What is the market size?",
                "xero_fields": ["financials.estimated_annual_revenue", "tracking_categories"],
                "word_limit": 300,
            },
            {
                "id": "project_costs",
                "title": "Project Costs & Justification",
                "description": "Break down how you will spend the grant.",
                "xero_fields": ["financials.estimated_annual_expenses", "payroll.employee_count"],
                "word_limit": 300,
            },
            {
                "id": "team",
                "title": "The Team",
                "description": "Who is leading this project and why are they qualified?",
                "xero_fields": ["payroll.employee_count"],
                "word_limit": 200,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Register on the Innovate UK Funding Service", "url": "https://apply-for-innovation-funding.service.gov.uk/", "time": "30 min"},
            {"step": 2, "action": "Check the current competition brief and eligibility", "url": "https://www.ukri.org/councils/innovate-uk/", "time": "1 hour"},
            {"step": 3, "action": "Prepare project team and assign lead applicant", "url": None, "time": "1 day"},
            {"step": 4, "action": "Draft innovation description (technical narrative)", "url": None, "time": "1-2 days"},
            {"step": 5, "action": "Complete financial projections (3-year forecast)", "url": None, "time": "1 day"},
            {"step": 6, "action": "Submit application before deadline", "url": "https://apply-for-innovation-funding.service.gov.uk/", "time": "2 hours"},
        ],
        "typical_timeline_weeks": 12,
        "success_rate_pct": 15,
    },
    "seed_enterprise_scheme": {
        "grant_type": "investment_scheme",
        "verification_required": [
            "UK Ltd company trading less than 3 years",
            "Fewer than 25 full-time employees",
            "Gross assets under £350,000",
            "Not listed on a recognised stock exchange",
        ],
        "sections": [
            {
                "id": "advance_assurance",
                "title": "SEIS Advance Assurance Application",
                "description": "Apply to HMRC for advance assurance that your company qualifies for SEIS before approaching investors.",
                "xero_fields": ["organisation.name", "organisation.legal_name", "financials.estimated_annual_revenue", "organisation.financial_year_end_month"],
                "word_limit": 500,
            },
            {
                "id": "business_plan",
                "title": "Business Plan Summary",
                "description": "A brief business plan showing the intended use of funds and growth potential.",
                "xero_fields": ["financials.estimated_annual_revenue", "financials.estimated_annual_expenses"],
                "word_limit": 300,
                "needs_user_input": True,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Confirm company is UK-registered Ltd, less than 3 years old, under 25 employees", "url": None, "time": "30 min"},
            {"step": 2, "action": "Apply for SEIS Advance Assurance via HMRC online", "url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance", "time": "2 hours"},
            {"step": 3, "action": "Wait for HMRC confirmation (typically 4-6 weeks)", "url": None, "time": "4-6 weeks"},
            {"step": 4, "action": "Approach investors with assurance letter", "url": None, "time": "ongoing"},
            {"step": 5, "action": "Issue SEIS3 certificates to investors after investment", "url": None, "time": "1 hour"},
        ],
        "typical_timeline_weeks": 8,
        "success_rate_pct": 70,
    },
    "eis_enterprise_scheme": {
        "grant_type": "investment_scheme",
        "verification_required": [
            "UK Ltd company with fewer than 250 employees",
            "Gross assets under £15M (or £16M post-2023 rules)",
            "Qualifying trade — not excluded activities (e.g. property, finance)",
            "Advance assurance from HMRC before raising",
        ],
        "sections": [
            {
                "id": "advance_assurance",
                "title": "EIS Advance Assurance",
                "description": "Apply to HMRC for advance assurance before raising investment.",
                "xero_fields": ["organisation.name", "organisation.legal_name", "financials.estimated_annual_revenue"],
                "word_limit": 500,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Read EIS eligibility on GOV.UK", "url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-the-enterprise-investment-scheme", "time": "30 min"},
            {"step": 2, "action": "Apply for advance assurance online", "url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance", "time": "2 hours"},
            {"step": 3, "action": "Prepare business plan and financial forecasts", "url": None, "time": "1-2 days"},
            {"step": 4, "action": "Approach investors with assurance letter", "url": None, "time": "ongoing"},
        ],
        "typical_timeline_weeks": 10,
        "success_rate_pct": 65,
    },
    "gbf_growth_finance": {
        "sections": [
            {
                "id": "business_summary",
                "title": "Business Summary for Lender",
                "description": "Overview for accredited lender under Growth Guarantee Scheme.",
                "xero_fields": ["organisation.name", "financials.estimated_annual_revenue", "financials.estimated_annual_expenses"],
                "word_limit": 250,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Find an accredited lender", "url": "https://www.british-business-bank.co.uk/finance-hub/find-a-finance-provider/", "time": "30 min"},
            {"step": 2, "action": "Prepare last 2 years accounts from Xero", "url": None, "time": "1 hour"},
            {"step": 3, "action": "Apply through lender portal", "url": "https://www.british-business-bank.co.uk/finance-hub/growth-guarantee-scheme/", "time": "1-2 hours"},
        ],
        "typical_timeline_weeks": 4,
        "success_rate_pct": 55,
    },
    "gov_uk_find_a_grant": {
        "sections": [],
        "checklist": [
            {"step": 1, "action": "Search live grants by sector and region", "url": "https://www.find-government-grants.service.gov.uk/grants", "time": "15 min"},
            {"step": 2, "action": "Filter by company size and location", "url": "https://www.find-government-grants.service.gov.uk/grants", "time": "15 min"},
            {"step": 3, "action": "Apply to matching open competitions", "url": "https://www.find-government-grants.service.gov.uk/grants", "time": "varies"},
        ],
        "typical_timeline_weeks": 6,
        "success_rate_pct": 40,
    },
    "employment_allowance": {
        "grant_type": "payroll_claim",
        "verification_required": [
            "You pay employer National Insurance on employee wages",
            "Your total NI bill last year was under £100,000",
            "You have not already claimed Employment Allowance through another payroll",
        ],
        "sections": [
            {
                "id": "claim_via_payroll",
                "title": "Claim via Payroll Software",
                "description": "Employment Allowance is claimed through your payroll software each tax year. No formal application required.",
                "xero_fields": ["payroll.employee_count", "organisation.name"],
                "word_limit": 0,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Open Xero Payroll → Employer Settings", "url": "https://go.xero.com/Payroll/Settings/Employer", "time": "5 min"},
            {"step": 2, "action": "Enable Employment Allowance for this tax year", "url": None, "time": "2 min"},
            {"step": 3, "action": "Confirm you haven't already used it elsewhere", "url": None, "time": "5 min"},
            {"step": 4, "action": "Done — savings applied automatically each payroll run", "url": None, "time": "immediate"},
        ],
        "typical_timeline_weeks": 0,
        "success_rate_pct": 98,
    },
    "national_living_wage_uplift": {
        "grant_type": "payroll_claim",
        "verification_required": [
            "You pay employer National Insurance on employee wages",
            "Your total NI bill last year was under £100,000",
            "You have not already claimed Employment Allowance through another payroll",
            "Connect Xero Payroll to confirm employee count",
        ],
        "sections": [
            {
                "id": "claim_via_payroll",
                "title": "Claim via Payroll Software",
                "description": "Employment Allowance is claimed through your payroll software each tax year. No formal application required.",
                "xero_fields": ["payroll.employee_count", "organisation.name"],
                "word_limit": 0,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Open Xero Payroll → Employer Settings", "url": "https://go.xero.com/Payroll/Settings/Employer", "time": "5 min"},
            {"step": 2, "action": "Enable Employment Allowance for this tax year", "url": None, "time": "2 min"},
            {"step": 3, "action": "Confirm you haven't already used it elsewhere", "url": None, "time": "5 min"},
            {"step": 4, "action": "Done — savings applied automatically each payroll run", "url": None, "time": "immediate"},
        ],
        "typical_timeline_weeks": 0,
        "success_rate_pct": 98,
    },
    "creative_industry_tax": {
        "grant_type": "tax_return",
        "verification_required": [
            "Your company carries out qualifying creative production (film, TV, games, theatre, etc.)",
            "Production passes the cultural test or qualifies as British",
            "Costs are core production expenditure — not distribution or marketing",
        ],
        "sections": [
            {
                "id": "qualifying_production",
                "title": "Qualifying Production Summary",
                "description": "Describe the creative work and how it meets HMRC cultural tests.",
                "xero_fields": ["organisation.name", "financials.estimated_annual_expenses"],
                "word_limit": 400,
                "needs_user_input": True,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Read Creative Industry Tax Reliefs guidance on GOV.UK", "url": "https://www.gov.uk/guidance/corporation-tax-creative-industry-tax-reliefs", "time": "45 min"},
            {"step": 2, "action": "Confirm your production type and cultural test", "url": None, "time": "1 day"},
            {"step": 3, "action": "Calculate qualifying core expenditure with accountant", "url": None, "time": "1-2 days"},
            {"step": 4, "action": "Claim via corporation tax return (CT600)", "url": "https://www.gov.uk/guidance/corporation-tax-creative-industry-tax-reliefs", "time": "2 hours"},
        ],
        "typical_timeline_weeks": 4,
        "success_rate_pct": 60,
    },
    "patent_box": {
        "grant_type": "tax_return",
        "verification_required": [
            "You hold a qualifying UK or European patent",
            "Profits are attributable to patented inventions",
            "Patent Box election filed with HMRC",
        ],
        "sections": [
            {
                "id": "patent_profits",
                "title": "Patent-Attributed Profits",
                "description": "Identify profits linked to qualifying patented products or processes.",
                "xero_fields": ["organisation.name", "financials.estimated_annual_revenue"],
                "word_limit": 300,
                "needs_user_input": True,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Read Patent Box guidance", "url": "https://www.gov.uk/guidance/corporation-tax-the-patent-box", "time": "1 hour"},
            {"step": 2, "action": "Map revenue streams to patented products", "url": None, "time": "1 day"},
            {"step": 3, "action": "Elect into Patent Box on CT600", "url": "https://www.gov.uk/guidance/corporation-tax-the-patent-box", "time": "2 hours"},
        ],
        "typical_timeline_weeks": 6,
        "success_rate_pct": 55,
    },
    "ukri_edge_fund": {
        "grant_type": "competitive_grant",
        "verification_required": [
            "Breakthrough technology in AI, biotech, clean energy, or advanced manufacturing",
            "UK SME with under 250 employees",
            "Revenue under £50M",
        ],
        "sections": [
            {
                "id": "technology_narrative",
                "title": "Technology & Innovation",
                "description": "Describe the breakthrough and commercial potential.",
                "xero_fields": ["organisation.name", "financials.estimated_annual_revenue"],
                "word_limit": 400,
                "needs_user_input": True,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Check open UKRI Edge Fund opportunities", "url": "https://www.ukri.org/opportunity/", "time": "30 min"},
            {"step": 2, "action": "Register on UKRI funding service if required", "url": "https://apply-for-innovation-funding.service.gov.uk/", "time": "30 min"},
            {"step": 3, "action": "Prepare technical narrative and financials", "url": None, "time": "2-3 days"},
            {"step": 4, "action": "Submit before competition deadline", "url": "https://www.ukri.org/opportunity/", "time": "2 hours"},
        ],
        "typical_timeline_weeks": 14,
        "success_rate_pct": 12,
    },
    "rd_sme_intensive": {
        "sections": [
            {
                "id": "pre_notification",
                "title": "HMRC Pre-Notification (if first claim)",
                "description": "For first-time R&D claimants, notify HMRC within 6 months of the end of the accounting period.",
                "xero_fields": ["organisation.name", "organisation.financial_year_end_month"],
                "word_limit": 0,
            },
            {
                "id": "technical_narrative",
                "title": "Technical Narrative",
                "description": "Describe the scientific or technological uncertainty you sought to resolve.",
                "xero_fields": ["financials.estimated_annual_expenses"],
                "word_limit": 500,
                "needs_user_input": True,
            },
            {
                "id": "cost_breakdown",
                "title": "R&D Cost Breakdown",
                "description": "List qualifying costs: staff, subcontractors, consumables, software.",
                "xero_fields": ["financials.estimated_annual_expenses", "payroll.employee_count"],
                "word_limit": 300,
            },
        ],
        "checklist": [
            {"step": 1, "action": "Submit pre-notification to HMRC (if first claim)", "url": "https://www.gov.uk/guidance/corporation-tax-research-and-development-rd-relief", "time": "1 hour"},
            {"step": 2, "action": "Prepare Additional Information Form (AIF) with technical narrative", "url": "https://www.gov.uk/guidance/corporation-tax-research-and-development-rd-relief", "time": "2 days"},
            {"step": 3, "action": "Calculate qualifying R&D costs with accountant", "url": None, "time": "1 day"},
            {"step": 4, "action": "File CT600 with R&D supplementary pages", "url": None, "time": "1 day"},
            {"step": 5, "action": "HMRC processes claim — refund or tax reduction applied", "url": None, "time": "4-8 weeks"},
        ],
        "typical_timeline_weeks": 10,
        "success_rate_pct": 85,
    },
}

DEFAULT_TEMPLATE = {
    "sections": [],
    "checklist": [
        {"step": 1, "action": "Review eligibility criteria on the funder's website", "url": None, "time": "1 hour"},
        {"step": 2, "action": "Prepare company financials and supporting documents", "url": None, "time": "1 day"},
        {"step": 3, "action": "Complete and submit application", "url": None, "time": "varies"},
    ],
    "typical_timeline_weeks": 8,
    "success_rate_pct": 50,
}


def _xero_value(profile: dict, path: str) -> Any:
    """Safely resolve a dot-path into the profile dict."""
    if path == "payroll.employee_count":
        payroll = profile.get("payroll", {})
        if isinstance(payroll, dict):
            return (
                payroll.get("employee_count")
                or payroll.get("total_employees")
                or payroll.get("post_june_2026_hire_count")
            )
    parts = path.split(".")
    cur: Any = profile
    for p in parts:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(p)
    return cur


# Grants with a real online application form (not just GOV.UK guidance)
INTERACTIVE_FORM_IDS = frozenset({"innovate_uk_smart", "gov_uk_find_a_grant"})

# Official apply pathway per grant — what the agent follows
APPLICATION_PATHWAYS: dict[str, dict[str, Any]] = {
    "innovate_uk_smart": {
        "apply_method": "online_form",
        "start_url": "https://www.ukri.org/councils/innovate-uk/",
        "destination_url": "https://apply-for-innovation-funding.service.gov.uk/",
        "destination_label": "Innovate UK Funding Service",
        "steps": [
            {"id": 1, "label": "Check open competitions on Innovate UK", "where": "ukri.org"},
            {"id": 2, "label": "Register on the Funding Service portal", "where": "apply-for-innovation-funding.service.gov.uk"},
            {"id": 3, "label": "Pre-fill application with Xero company data", "where": "Funding Service form"},
            {"id": 4, "label": "Review & submit before deadline", "where": "Portal"},
        ],
    },
    "gov_uk_find_a_grant": {
        "apply_method": "online_form",
        "start_url": "https://www.find-government-grants.service.gov.uk/",
        "destination_url": "https://www.find-government-grants.service.gov.uk/grants",
        "destination_label": "Find a Grant search",
        "steps": [
            {"id": 1, "label": "Search grants matching your sector & region", "where": "Find a Grant"},
            {"id": 2, "label": "Open a live competition", "where": "Grant detail page"},
            {"id": 3, "label": "Follow link to funder's application portal", "where": "External portal"},
        ],
    },
    "creative_industry_tax": {
        "apply_method": "tax_return",
        "start_url": "https://www.gov.uk/guidance/corporation-tax-creative-industry-tax-reliefs",
        "destination_url": "https://www.gov.uk/corporation-tax",
        "destination_label": "Corporation Tax return (CT600) via HMRC / accountant",
        "steps": [
            {"id": 1, "label": "Confirm production qualifies (cultural test)", "where": "GOV.UK guidance"},
            {"id": 2, "label": "Calculate qualifying core expenditure", "where": "Xero + accountant"},
            {"id": 3, "label": "Complete additional CT600 supplementary pages", "where": "HMRC CT600"},
            {"id": 4, "label": "File with annual corporation tax return", "where": "HMRC / Making Tax Digital"},
        ],
    },
    "patent_box": {
        "apply_method": "tax_return",
        "start_url": "https://www.gov.uk/guidance/corporation-tax-the-patent-box",
        "destination_url": "https://www.gov.uk/corporation-tax",
        "destination_label": "Patent Box election on CT600",
        "steps": [
            {"id": 1, "label": "Confirm qualifying patent & IP profits", "where": "GOV.UK guidance"},
            {"id": 2, "label": "Elect into Patent Box", "where": "CT600"},
            {"id": 3, "label": "Calculate reduced 10% tax rate on patent profits", "where": "Accountant / Xero P&L"},
        ],
    },
    "seed_enterprise_scheme": {
        "apply_method": "advance_assurance",
        "start_url": "https://www.gov.uk/guidance/venture-capital-schemes-raise-money-by-offering-tax-reliefs-to-investors",
        "destination_url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
        "destination_label": "HMRC advance assurance application",
        "steps": [
            {"id": 1, "label": "Read SEIS investor relief rules", "where": "GOV.UK"},
            {"id": 2, "label": "Apply for advance assurance from HMRC", "where": "Advance assurance form"},
            {"id": 3, "label": "Raise investment with SEIS-compliant shares", "where": "Company"},
        ],
    },
    "eis_enterprise_scheme": {
        "apply_method": "advance_assurance",
        "start_url": "https://www.gov.uk/guidance/venture-capital-schemes-raise-money-by-offering-tax-reliefs-to-investors",
        "destination_url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-for-advance-assurance",
        "destination_label": "HMRC advance assurance application",
        "steps": [
            {"id": 1, "label": "Read EIS investor relief rules", "where": "GOV.UK"},
            {"id": 2, "label": "Apply for advance assurance from HMRC", "where": "Advance assurance"},
            {"id": 3, "label": "Raise investment with EIS-compliant shares", "where": "Company"},
        ],
    },
    "national_living_wage_uplift": {
        "apply_method": "payroll",
        "start_url": "https://www.gov.uk/claim-employment-allowance",
        "destination_url": "https://www.gov.uk/claim-employment-allowance",
        "destination_label": "Xero Payroll → Settings → Employer",
        "steps": [
            {"id": 1, "label": "Confirm NI bill under £100k last year", "where": "GOV.UK"},
            {"id": 2, "label": "Enable Employment Allowance in payroll software", "where": "Xero Payroll"},
            {"id": 3, "label": "Savings apply automatically each pay run", "where": "Payroll"},
        ],
    },
    "employment_allowance": {
        "apply_method": "payroll",
        "start_url": "https://www.gov.uk/claim-employment-allowance",
        "destination_url": "https://www.gov.uk/claim-employment-allowance",
        "destination_label": "Xero Payroll → Settings → Employer",
        "steps": [
            {"id": 1, "label": "Confirm NI bill under £100k last year", "where": "GOV.UK"},
            {"id": 2, "label": "Enable Employment Allowance in payroll software", "where": "Xero Payroll"},
            {"id": 3, "label": "Savings apply automatically each pay run", "where": "Payroll"},
        ],
    },
    "rd_sme_intensive": {
        "apply_method": "tax_return",
        "start_url": "https://www.gov.uk/guidance/corporation-tax-research-and-development-rd-relief",
        "destination_url": "https://www.gov.uk/guidance/corporation-tax-research-and-development-rd-relief#how-to-claim",
        "destination_label": "R&D supplementary pages on CT600",
        "steps": [
            {"id": 1, "label": "Read R&D relief guidance on GOV.UK", "where": "GOV.UK"},
            {"id": 2, "label": "Prepare technical narrative & cost breakdown", "where": "Accountant / Xero"},
            {"id": 3, "label": "File CT600 with R&D supplementary pages", "where": "HMRC"},
        ],
    },
    "late_payment_interest": {
        "apply_method": "guidance",
        "start_url": "https://www.gov.uk/late-commercial-payments-interest-debt-recovery",
        "destination_url": "https://www.gov.uk/late-commercial-payments-interest-debt-recovery/charging-interest-commercial-debts",
        "destination_label": "Statutory interest on overdue invoices",
        "steps": [
            {"id": 1, "label": "Identify overdue B2B invoices in Xero", "where": "Xero AR"},
            {"id": 2, "label": "Calculate statutory interest & recovery costs", "where": "GOV.UK guidance"},
            {"id": 3, "label": "Send formal demand or chase letter", "where": "Aria / email"},
        ],
    },
}


def _application_pathway(
    grant_id: str,
    portal_url: str,
    apply_url: str,
    checklist: list[dict],
) -> dict[str, Any]:
    base = APPLICATION_PATHWAYS.get(grant_id)
    if base:
        return {
            **base,
            "entry_url": base.get("start_url") or portal_url,
        }
    steps = [
        {"id": i + 1, "label": c.get("action", f"Step {i + 1}"), "where": "Checklist"}
        for i, c in enumerate(checklist[:5])
    ]
    return {
        "apply_method": "guidance",
        "start_url": portal_url,
        "destination_url": apply_url or portal_url,
        "destination_label": "Official funder portal",
        "entry_url": portal_url,
        "steps": steps or [{"id": 1, "label": "Review eligibility on official site", "where": "Portal"}],
    }


def _portal_mode(grant_id: str, grant_type: str, category: str) -> str:
    if grant_id in INTERACTIVE_FORM_IDS:
        return "interactive_form"
    if grant_type == "payroll_claim":
        return "payroll"
    return "guidance"


def _verified_urls(grant_id: str, matched: dict[str, Any]) -> tuple[str, str]:
    """Always prefer live GRANT_SOURCES URLs over stale scan cache."""
    src = _grant_by_id(grant_id)
    if src:
        portal = src.get("portal_url") or src.get("apply_url") or src.get("source_url") or ""
        apply = src.get("apply_url") or src.get("source_url") or portal
        return apply, portal
    apply = (
        matched.get("apply_url")
        or matched.get("application_url")
        or matched.get("canonical_url")
        or matched.get("source_url")
        or ""
    )
    learn = matched.get("learn_more_url") or ""
    if learn and "gov.uk" in learn:
        return apply or learn, learn
    portal = matched.get("portal_url") or apply or learn
    return apply or portal, portal


def _recompute_eligibility_confidence(matched: dict[str, Any], inner: dict) -> int:
    """Recompute match confidence when scan cache predates confidence_pct."""
    if matched.get("confidence_pct") is not None:
        return int(matched["confidence_pct"])

    blockers = matched.get("eligibility_blockers") or []
    reasons = matched.get("eligibility_reasons") or []
    conf = 40
    if not blockers:
        conf += 30
    conf += min(20, len(reasons) * 5)
    conf -= len(blockers) * 20

    payroll = inner.get("payroll", {}) if isinstance(inner.get("payroll"), dict) else {}
    has_payroll = bool(
        payroll.get("employee_count")
        or payroll.get("total_employees")
        or not inner.get("payroll_error")
    )
    if inner.get("organisation", {}).get("name"):
        conf += 8
    if inner.get("financials", {}).get("estimated_annual_revenue"):
        conf += 8
    if not has_payroll and inner.get("payroll_error"):
        conf -= 6

    return max(15, min(92, conf))


_CORE_EXPENSE_KEYWORDS = (
    "wage", "salary", "payroll", "contractor", "subcontract", "freelance",
    "software", "licence", "license", "production", "design", "develop",
    "studio", "consult", "hosting", "server", "asset", "equipment", "cost of sales",
    "cogs", "direct cost",
)
_NON_CORE_EXPENSE_KEYWORDS = (
    "marketing", "advert", "promotion", "rent", "rates", "insurance",
    "legal", "account", "bank charge", "finance", "travel", "entertain",
    "office", "admin", "subscription", "telephone", "utilities",
)


def _estimate_qualifying_core_expenditure(inner: dict[str, Any]) -> dict[str, Any]:
    """Draft core vs non-core split from Xero P&L line items (accountant must confirm)."""
    financials = inner.get("financials", {}) if isinstance(inner.get("financials"), dict) else {}
    total = float(financials.get("estimated_annual_expenses") or 0)
    breakdown = financials.get("expense_breakdown") or []
    core = 0.0
    non_core = 0.0
    core_lines: list[dict[str, Any]] = []
    non_core_lines: list[dict[str, Any]] = []

    for line in breakdown:
        name = str(line.get("name", "")).lower()
        amt = float(line.get("amount") or 0)
        if not amt:
            continue
        is_non = any(k in name for k in _NON_CORE_EXPENSE_KEYWORDS)
        is_core = any(k in name for k in _CORE_EXPENSE_KEYWORDS)
        if is_non and not is_core:
            non_core += amt
            non_core_lines.append(line)
        elif is_core:
            core += amt
            core_lines.append(line)
        else:
            core += amt * 0.6
            non_core += amt * 0.4

    if not breakdown and total > 0:
        core = round(total * 0.72, 2)
        non_core = round(total - core, 2)
        confidence = "low"
        note = (
            f"No expense line detail in Xero — estimated ~72% (£{core:,.0f}) as potential core "
            f"from total £{total:,.0f}. Accountant must split for CT600."
        )
    else:
        core = round(core, 2)
        non_core = round(non_core, 2)
        confidence = "medium" if len(breakdown) >= 3 else "low"
        note = (
            f"Mapped {len(breakdown)} Xero expense accounts — "
            f"£{core:,.0f} likely core, £{non_core:,.0f} likely non-core. Confirm with accountant."
        )

    relief_low = round(core * 0.20, 2)
    relief_high = round(core * 0.45, 2)

    return {
        "total_expenses_gbp": round(total, 2),
        "estimated_core_gbp": core,
        "estimated_non_core_gbp": non_core,
        "estimated_relief_range_gbp": [relief_low, relief_high],
        "confidence": confidence,
        "core_accounts": core_lines[:8],
        "non_core_accounts": non_core_lines[:5],
        "accountant_note": note,
    }


def _split_prefill_tasks(
    evidence: list[dict],
    prefilled_sections: list[dict],
    missing_fields: list[dict],
    qualifying_estimate: dict[str, Any] | None,
    grant_id: str,
    pathway_steps: list[dict] | None = None,
) -> tuple[list[dict], list[dict]]:
    """Clubbed AI copy-paste pack vs clear accountant / user checklist."""
    ai_items: list[dict] = []
    acct_items: list[dict] = []

    company_lines: list[str] = []
    financial_lines: list[str] = []
    for e in evidence:
        field = e.get("field", "")
        if field.startswith("Eligibility") or field.startswith("Check required"):
            continue
        val = str(e.get("value", ""))
        if field in ("Company name", "UK registered"):
            company_lines.append(f"{field}: {val}")
        elif field in ("Annual revenue", "Annual expenses", "Employees"):
            financial_lines.append(f"{field}: {val}")
        else:
            financial_lines.append(f"{field}: {val}")

    if company_lines:
        ai_items.append({
            "label": "Company snapshot",
            "value": "\n".join(company_lines),
            "source": "Xero → Organisation",
        })
    if financial_lines:
        ai_items.append({
            "label": "Financials for filing",
            "value": "\n".join(financial_lines),
            "source": "Xero → P&L / Payroll",
        })
    if qualifying_estimate and grant_id in ("creative_industry_tax", "patent_box"):
        q = qualifying_estimate
        ai_items.append({
            "label": "Qualifying spend draft",
            "value": (
                f"Total expenses: £{q['total_expenses_gbp']:,.0f}\n"
                f"Est. core (production): £{q['estimated_core_gbp']:,.0f}\n"
                f"Est. non-core: £{q['estimated_non_core_gbp']:,.0f}\n"
                f"Draft relief range: £{q['estimated_relief_range_gbp'][0]:,.0f} – £{q['estimated_relief_range_gbp'][1]:,.0f}"
            ),
            "source": f"Xero account mapping ({q['confidence']} confidence)",
        })

    for m in missing_fields:
        acct_items.append({
            "label": m.get("section", "Your input"),
            "value": m.get("guidance", m.get("reason", "")),
            "source": "Not in Xero",
        })

    pathway_acct = {
        "creative_industry_tax": [
            ("Cultural test", "Confirm production passes British cultural test — production docs required"),
            ("Production narrative", "Describe the creative work (game/film/TV) — your words, not in Xero"),
            ("Core expenditure split", "Accountant validates Xero draft vs HMRC rules on CT600 supplementary pages"),
            ("File CT600", "Submit with annual corporation tax return via accountant / HMRC"),
        ],
        "patent_box": [
            ("Patent register", "Confirm qualifying UK/EU patent and IP profits"),
            ("Profit allocation", "Accountant maps revenue streams to patented products"),
            ("CT600 election", "Elect into Patent Box on corporation tax return"),
        ],
        "national_living_wage_uplift": [
            ("Enable in Xero", "Payroll → Settings → Employer → tick Employment Allowance"),
            ("Confirm eligibility", "NI bill under £100k — not claimed elsewhere"),
        ],
        "seed_enterprise_scheme": [
            ("Advance assurance", "Apply to HMRC before approaching investors"),
            ("Share structure", "SEIS-compliant shares — solicitor + accountant"),
        ],
        "eis_enterprise_scheme": [
            ("Advance assurance", "HMRC advance assurance before share issue"),
            ("Investor certificates", "Issue EIS3 certificates after investment"),
        ],
    }
    for title, detail in pathway_acct.get(grant_id, []):
        acct_items.append({"label": title, "value": detail, "source": "Accountant / you"})

    if qualifying_estimate:
        acct_items.append({
            "label": "Accountant sign-off",
            "value": qualifying_estimate.get("accountant_note", "Confirm figures before filing."),
            "source": "HMRC",
        })

    if not acct_items and grant_id in pathway_acct:
        pass  # already added above

    return ai_items, acct_items


async def precompute_grant_drafts(connection_id: str) -> dict[str, Any]:
    """Pre-build grant + entitlement drafts after scan so Apply with AI opens instantly."""
    snapshot = get_full_snapshot(connection_id)
    if not snapshot:
        return {}
    drafts: dict[str, Any] = {}
    seen: set[str] = set()

    async def _add_draft(item_id: str | None) -> None:
        if not item_id or item_id in seen:
            return
        seen.add(item_id)
        try:
            raw = await draft_grant_application.fn(grant_id=item_id, connection_id=connection_id)
            parsed = json.loads(raw)
            if not parsed.get("error"):
                drafts[item_id] = parsed
        except Exception:
            pass

    for g in (snapshot.get("grants") or {}).get("matched_grants") or []:
        await _add_draft(g.get("id"))

    for e in (snapshot.get("entitlements") or {}).get("matched_entitlements") or []:
        await _add_draft(e.get("id"))

    return drafts


@ai.tool
async def draft_grant_application(grant_id: str, connection_id: str) -> str:
    """
    Generate a complete, pre-filled grant application draft for a specific grant,
    using the company's real Xero financial data.

    Returns:
    - Eligibility verification with Xero data as evidence
    - Confidence score (how complete the application can be from Xero data alone)
    - Pre-filled sections using real company data
    - Step-by-step checklist with URLs and time estimates
    - List of missing data fields the user needs to provide
    - A timeline from start to decision

    Call this when the user wants to start a grant application.
    """
    snapshot = get_full_snapshot(connection_id)
    if not snapshot or not snapshot.get("profile"):
        return tool_result(
            error="No scan data found. Run a full scan first.",
            grant_id=grant_id,
        )

    profile = snapshot["profile"]
    if isinstance(profile, dict) and "profile" in profile:
        inner = profile["profile"]
    else:
        inner = profile

    matched = _find_scanned_grant(grant_id, snapshot)
    if not matched:
        return tool_result(
            error=f"Grant '{grant_id}' not found. Run a fresh scan first.",
            grant_id=grant_id,
        )

    template = GRANT_TEMPLATES.get(grant_id, DEFAULT_TEMPLATE)
    org = inner.get("organisation", {})
    financials = inner.get("financials", {})
    payroll = inner.get("payroll", {}) if isinstance(inner.get("payroll"), dict) else {}
    employee_count = (
        payroll.get("employee_count")
        or payroll.get("total_employees")
        or 0
    )

    apply_url, portal_url = _verified_urls(grant_id, matched)
    grant_src = _grant_by_id(grant_id)
    grant_category = matched.get("category") or (grant_src or {}).get("category", "")
    grant_type = template.get("grant_type", "application")
    portal_mode = _portal_mode(grant_id, grant_type, grant_category)
    application_pathway = _application_pathway(
        grant_id, portal_url, apply_url, template.get("checklist", [])
    )

    # ── Evidence: map Xero data to eligibility claims ─────────────────────────
    evidence: list[dict] = []
    if org.get("name"):
        evidence.append({"field": "Company name", "value": org["name"], "source": "Xero → Organisation"})
    if org.get("country_code"):
        evidence.append({"field": "UK registered", "value": org["country_code"] == "GB", "source": "Xero → Organisation.country_code"})
    if financials.get("estimated_annual_revenue"):
        evidence.append({"field": "Annual revenue", "value": f"£{financials['estimated_annual_revenue']:,.0f}", "source": "Xero → P&L"})
    if financials.get("estimated_annual_expenses"):
        evidence.append({"field": "Annual expenses", "value": f"£{financials['estimated_annual_expenses']:,.0f}", "source": "Xero → P&L"})
    if payroll.get("employee_count") is not None or employee_count:
        evidence.append({"field": "Employees", "value": employee_count, "source": "Xero → Payroll"})
    elif inner.get("payroll_error"):
        evidence.append({"field": "Employees", "value": "Unavailable (payroll not connected)", "source": "Xero — payroll API blocked"})

    for reason in matched.get("eligibility_reasons") or []:
        evidence.append({"field": "Eligibility signal", "value": reason, "source": "Grant rules + Xero profile"})
    for blocker in matched.get("eligibility_blockers") or []:
        evidence.append({"field": "Check required", "value": blocker, "source": "Grant rules"})

    # ── Pre-fill sections from Xero data ──────────────────────────────────────
    prefilled_sections = []
    missing_fields = []

    for section in template.get("sections", []):
        draft_content = ""
        section_evidence = []

        for xero_field in section.get("xero_fields", []):
            val = _xero_value(inner, xero_field)
            if val is not None:
                section_evidence.append(f"{xero_field}: {val}")

        if section.get("needs_user_input"):
            missing_fields.append({
                "section": section["title"],
                "reason": "Requires business-specific knowledge not in Xero",
                "guidance": section["description"],
            })
            if grant_type == "tax_return" and section_evidence:
                name = org.get("name", "The company")
                expenses = financials.get("estimated_annual_expenses", 0) or 0
                revenue = financials.get("estimated_annual_revenue", 0) or 0
                draft_content = (
                    f"{name}: revenue ~£{revenue:,.0f}, costs ~£{expenses:,.0f} (Xero P&L). "
                    f"Your accountant needs: {section['description']}"
                )
            elif section_evidence:
                draft_content = " | ".join(section_evidence) + f"\n[TO COMPLETE: {section['description']}]"
            else:
                draft_content = f"[TO COMPLETE: {section['description']}]"
        elif section_evidence:
            # Build a draft from available data
            if section["id"] == "business_overview":
                draft_content = (
                    f"{org.get('name', 'The company')} is a UK-registered "
                    f"{org.get('organisation_type', 'company').lower()} with "
                    f"annual revenue of approximately £{financials.get('estimated_annual_revenue', 0):,.0f}. "
                    f"[Add: product/service description, target market, USP]"
                )
            elif section["id"] == "project_costs":
                draft_content = (
                    f"Total annual operating expenses: £{financials.get('estimated_annual_expenses', 0):,.0f}. "
                    f"Team size: {employee_count or '[connect payroll]'} employees. "
                    f"[Add: specific grant spend breakdown — staff time %, materials, subcontractors]"
                )
            elif section["id"] == "team":
                draft_content = (
                    f"{org.get('name', 'The company')} has {employee_count or '[connect payroll]'} employees. "
                    f"[Add: names, roles, relevant experience of key team members]"
                )
            elif section["id"] == "claim_via_payroll":
                draft_content = "No application text required — claim via payroll software settings."
            else:
                draft_content = " | ".join(section_evidence) + "\n[Expand with your specific details]"

        prefilled_sections.append({
            "id": section["id"],
            "title": section["title"],
            "description": section["description"],
            "draft": draft_content,
            "word_limit": section.get("word_limit", 0),
            "from_xero": bool(section_evidence),
        })

    # ── Confidence: eligibility vs application readiness (separate concerns) ──
    total_sections = len(template.get("sections", []))
    xero_filled = sum(1 for s in prefilled_sections if s["from_xero"] and "[TO COMPLETE" not in s["draft"])
    user_needed = len(missing_fields)

    if total_sections == 0:
        application_readiness_pct = 100 if grant_type in ("payroll_claim", "portal_search") else 35
    else:
        application_readiness_pct = int((xero_filled / total_sections) * 100)

    eligibility_confidence_pct = _recompute_eligibility_confidence(matched, inner)
    blockers = matched.get("eligibility_blockers") or []
    if blockers:
        eligibility_confidence_pct = max(15, eligibility_confidence_pct - len(blockers) * 12)

    xero_evidence_count = len([e for e in evidence if "Xero" in e.get("source", "")])
    xero_score = min(30, xero_evidence_count * 6)
    rules_score = 25 if not blockers else max(8, 25 - len(blockers) * 8)
    prefill_score = int((application_readiness_pct / 100) * 25)
    match_score = eligibility_confidence_pct

    def _status(score: int, confirmed_threshold: int = 18) -> str:
        if score >= confirmed_threshold:
            return "confirmed"
        if score >= 10:
            return "partial"
        return "missing"

    confidence_breakdown = [
        {"label": "Xero data available", "score": xero_score, "status": _status(xero_score, 15)},
        {"label": "Eligibility rules passed", "score": rules_score, "status": "confirmed" if not blockers else "review"},
        {"label": "Application pre-fill", "score": prefill_score, "status": _status(prefill_score, 12) if total_sections else "n/a"},
        {"label": "Grant match confidence", "score": match_score, "status": _status(match_score, 50)},
    ]

    verification_required = list(template.get("verification_required") or [])
    for blocker in blockers:
        verification_required.append(blocker)

    eligibility_rules = {
        "passed": matched.get("eligibility_reasons") or [],
        "blockers": blockers,
        "must_verify": verification_required,
    }

    # Primary headline score = eligibility; readiness shown separately in UI
    confidence_pct = eligibility_confidence_pct

    xero_action_url = None
    if grant_type == "payroll_claim":
        xero_action_url = "https://central.xero.com/s/article/Claim-the-Employment-Allowance-UK"

    qualifying_expenditure_estimate = None
    if grant_id in ("creative_industry_tax", "patent_box"):
        qualifying_expenditure_estimate = _estimate_qualifying_core_expenditure(inner)

    ai_prefilled, accountant_tasks = _split_prefill_tasks(
        evidence, prefilled_sections, missing_fields, qualifying_expenditure_estimate, grant_id,
        application_pathway.get("steps"),
    )

    return tool_result(
        grant_id=grant_id,
        grant_name=matched.get("name", grant_id),
        grant_category=grant_category,
        grant_type=grant_type,
        portal_mode=portal_mode,
        application_pathway=application_pathway,
        company=org.get("name", ""),
        confidence_pct=confidence_pct,
        application_readiness_pct=application_readiness_pct,
        confidence_breakdown=confidence_breakdown,
        eligibility_rules=eligibility_rules,
        eligibility_evidence=evidence,
        prefilled_sections=prefilled_sections,
        missing_fields=missing_fields,
        checklist=template.get("checklist", []),
        typical_timeline_weeks=template.get("typical_timeline_weeks", 8),
        success_rate_pct=template.get("success_rate_pct", 50),
        xero_fields_used=xero_evidence_count,
        apply_url=apply_url,
        portal_url=portal_url,
        xero_action_url=xero_action_url,
        qualifying_expenditure_estimate=qualifying_expenditure_estimate,
        ai_prefilled=ai_prefilled,
        accountant_tasks=accountant_tasks,
        system_note=(
            "Apply with AI: Firecrawl agent follows the official pathway from GOV.UK to the real "
            "application destination, drafting from your Xero scan."
        ),
        next_action=template.get("checklist", [{}])[0].get("action", "Review eligibility"),
        audit=f"Draft for {matched.get('name', grant_id)}: {eligibility_confidence_pct}% eligibility, {application_readiness_pct}% pre-fill ready. {user_needed} section(s) need your input.",
    )
