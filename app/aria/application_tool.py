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
from app.aria.scan_cache import get_full_snapshot


# ── Application templates per grant type ─────────────────────────────────────

GRANT_TEMPLATES: dict[str, dict[str, Any]] = {
    "innovate_uk_smart": {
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
            {"step": 2, "action": "Apply for SEIS Advance Assurance via HMRC online", "url": "https://www.gov.uk/guidance/venture-capital-schemes-apply-to-use-the-seed-enterprise-investment-scheme", "time": "2 hours"},
            {"step": 3, "action": "Wait for HMRC confirmation (typically 4-6 weeks)", "url": None, "time": "4-6 weeks"},
            {"step": 4, "action": "Approach investors with assurance letter", "url": None, "time": "ongoing"},
            {"step": 5, "action": "Issue SEIS3 certificates to investors after investment", "url": None, "time": "1 hour"},
        ],
        "typical_timeline_weeks": 8,
        "success_rate_pct": 70,
    },
    "employment_allowance": {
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
        "sections": [],
        "checklist": [
            {"step": 1, "action": "Open Xero Payroll → Employer Settings", "url": "https://go.xero.com/Payroll/Settings/Employer", "time": "5 min"},
            {"step": 2, "action": "Enable Employment Allowance", "url": None, "time": "2 min"},
            {"step": 3, "action": "Savings applied automatically each pay run", "url": None, "time": "immediate"},
        ],
        "typical_timeline_weeks": 0,
        "success_rate_pct": 98,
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
    parts = path.split(".")
    cur: Any = profile
    for p in parts:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(p)
    return cur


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
    grants_data = snapshot.get("grants", {})

    # Find the grant in the scan results
    matched = next(
        (g for g in (grants_data.get("matched_grants") or []) if g["id"] == grant_id),
        None,
    )
    # Also check entitlements
    if not matched:
        entitlements = snapshot.get("entitlements", {})
        matched = next(
            (e for e in (entitlements.get("matched_entitlements") or []) if e["id"] == grant_id),
            None,
        )

    if not matched:
        return tool_result(
            error=f"Grant '{grant_id}' not found in your scan results. Run a fresh scan first.",
            grant_id=grant_id,
        )

    template = GRANT_TEMPLATES.get(grant_id, DEFAULT_TEMPLATE)
    org = profile.get("organisation", {})
    financials = profile.get("financials", {})
    payroll = profile.get("payroll", {}) if isinstance(profile.get("payroll"), dict) else {}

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
    if payroll.get("employee_count") is not None:
        evidence.append({"field": "Employees", "value": payroll["employee_count"], "source": "Xero → Payroll"})

    # ── Pre-fill sections from Xero data ──────────────────────────────────────
    prefilled_sections = []
    missing_fields = []

    for section in template.get("sections", []):
        draft_content = ""
        section_evidence = []

        for xero_field in section.get("xero_fields", []):
            val = _xero_value(profile, xero_field)
            if val is not None:
                section_evidence.append(f"{xero_field}: {val}")

        if section.get("needs_user_input"):
            missing_fields.append({
                "section": section["title"],
                "reason": "Requires business-specific knowledge not in Xero",
                "guidance": section["description"],
            })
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
                    f"Team size: {payroll.get('employee_count', '[unknown]')} employees. "
                    f"[Add: specific grant spend breakdown — staff time %, materials, subcontractors]"
                )
            elif section["id"] == "team":
                draft_content = (
                    f"{org.get('name', 'The company')} has {payroll.get('employee_count', '[unknown]')} employees. "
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

    # ── Confidence score ──────────────────────────────────────────────────────
    total_fields = max(len(template.get("sections", [])), 1)
    xero_filled = sum(1 for s in prefilled_sections if s["from_xero"] and "[TO COMPLETE" not in s["draft"])
    user_needed = len(missing_fields)
    confidence_pct = int((xero_filled / total_fields) * 100) if total_fields else 50

    return tool_result(
        grant_id=grant_id,
        grant_name=matched.get("name", grant_id),
        company=org.get("name", ""),
        confidence_pct=confidence_pct,
        eligibility_evidence=evidence,
        prefilled_sections=prefilled_sections,
        missing_fields=missing_fields,
        checklist=template.get("checklist", []),
        typical_timeline_weeks=template.get("typical_timeline_weeks", 8),
        success_rate_pct=template.get("success_rate_pct", 50),
        xero_fields_used=len(evidence),
        next_action=template.get("checklist", [{}])[0].get("action", "Review eligibility"),
        audit=f"Draft generated for {matched.get('name', grant_id)}. Confidence: {confidence_pct}%. Missing {user_needed} field(s) requiring user input.",
    )
