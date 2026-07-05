"""Stella tools — money recovery for UK SMBs via Xero data."""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import ai

from app.agent.tools.xero_serialize import tool_result
from app.session_context import xero_connection_id
from app.xero_client import get_accounting_api, get_asset_api, get_payroll_uk_api

_KB_PATH = Path(__file__).parent / "entitlements.json"
_KB: dict[str, Any] | None = None


def _kb() -> dict[str, Any]:
    global _KB
    if _KB is None:
        _KB = json.loads(_KB_PATH.read_text())
    return _KB


def _entitlement(eid: str) -> dict[str, Any] | None:
    return next((e for e in _kb()["entitlements"] if e["id"] == eid), None)


# ---------------------------------------------------------------------------
# Step 1: Build financial profile from Xero
# ---------------------------------------------------------------------------


@ai.tool
async def build_financial_profile() -> str:
    """
    Read the business's Xero data and build a comprehensive financial profile
    for money recovery scanning. Returns organisation info, annual revenue/expenses,
    overdue invoices, accounts payable, fixed assets, tracking categories, and
    payroll headcount. Call this first — all other tools depend on it.
    """
    cid = xero_connection_id()
    accounting, tenant_id = get_accounting_api(cid)

    profile: dict[str, Any] = {}

    # Organisation
    try:
        org_result = accounting.get_organisations(tenant_id)
        if org_result.organisations:
            org = org_result.organisations[0]
            profile["organisation"] = {
                "name": org.name,
                "legal_name": org.legal_name,
                "country_code": str(org.country_code).replace("CountryCode.", "") if org.country_code else "GB",
                "organisation_type": org.organisation_type,
                "financial_year_end_month": org.financial_year_end_month,
            }
    except Exception as e:
        profile["organisation_error"] = str(e)

    # P&L for the last 12 months (current year)
    today = date.today()
    try:
        start_12m = today.replace(year=today.year - 1)
        pl = accounting.get_report_profit_and_loss(
            tenant_id, from_date=start_12m.isoformat(), to_date=today.isoformat()
        )
        revenue = 0.0
        total_expenses = 0.0
        if pl.reports:
            for row in pl.reports[0].rows or []:
                if row.title and "income" in row.title.lower():
                    for r in row.rows or []:
                        for cell in r.cells or []:
                            try:
                                revenue += abs(float(cell.value or 0))
                            except (ValueError, TypeError):
                                pass
                if row.title and "expense" in row.title.lower():
                    for r in row.rows or []:
                        for cell in r.cells or []:
                            try:
                                total_expenses += abs(float(cell.value or 0))
                            except (ValueError, TypeError):
                                pass
        profile["financials"] = {
            "period_start": start_12m.isoformat(),
            "period_end": today.isoformat(),
            "estimated_annual_revenue": round(revenue, 2),
            "estimated_annual_expenses": round(total_expenses, 2),
        }
        # Line-item expense breakdown for grant qualifying-spend estimates
        expense_lines: list[dict[str, Any]] = []
        if pl.reports:
            for row in pl.reports[0].rows or []:
                if not row.title or "expense" not in row.title.lower():
                    continue
                for r in row.rows or []:
                    cells = r.cells or []
                    if len(cells) < 2:
                        continue
                    name = str(cells[0].value or "").strip()
                    try:
                        amount = abs(float(cells[-1].value or 0))
                    except (ValueError, TypeError):
                        continue
                    if name and amount > 0 and name.lower() not in ("total", "total expenses"):
                        expense_lines.append({"name": name, "amount": round(amount, 2)})
        if expense_lines:
            profile["financials"]["expense_breakdown"] = sorted(
                expense_lines, key=lambda x: x["amount"], reverse=True
            )[:25]
    except Exception as e:
        profile["financials_error"] = str(e)

    # P&L for prior 2 years (for backdated R&D)
    try:
        prior_years = []
        for years_back in range(1, 3):
            fy_end = today.replace(year=today.year - years_back, month=3, day=31)
            fy_start = fy_end.replace(year=fy_end.year - 1, month=4, day=1)
            pl_prior = accounting.get_report_profit_and_loss(
                tenant_id, from_date=fy_start.isoformat(), to_date=fy_end.isoformat()
            )
            prior_expenses = 0.0
            if pl_prior.reports:
                for row in pl_prior.reports[0].rows or []:
                    if row.title and "expense" in row.title.lower():
                        for r in row.rows or []:
                            for cell in r.cells or []:
                                try:
                                    prior_expenses += abs(float(cell.value or 0))
                                except (ValueError, TypeError):
                                    pass
            prior_years.append({
                "fy_label": f"FY{fy_start.year}-{str(fy_end.year)[2:]}",
                "period_start": fy_start.isoformat(),
                "period_end": fy_end.isoformat(),
                "total_expenses": round(prior_expenses, 2),
            })
        profile["prior_year_financials"] = prior_years
    except Exception as e:
        profile["prior_year_error"] = str(e)

    # Overdue invoices (receivables — for late payment interest)
    try:
        overdue = accounting.get_invoices(
            tenant_id,
            statuses=["AUTHORISED"],
            where='Type=="ACCREC" AND AmountDue>0',
        )
        overdue_items = []
        total_overdue_principal = 0.0
        total_interest_accrued = 0.0
        total_recovery_costs = 0.0
        statutory_rate = 0.1325  # 8% + 5.25% BoE base

        for inv in (overdue.invoices or []):
            due_date_raw = getattr(inv, "due_date", None)
            if due_date_raw is None:
                continue
            if hasattr(due_date_raw, "date"):
                due_date = due_date_raw.date()
            else:
                try:
                    from datetime import datetime
                    due_date = datetime.fromisoformat(str(due_date_raw)).date()
                except Exception:
                    continue

            if due_date >= today:
                continue  # not yet overdue

            days_overdue = (today - due_date).days
            amount_due = float(getattr(inv, "amount_due", 0) or 0)
            interest = round(amount_due * statutory_rate * (days_overdue / 365), 2)

            if amount_due < 1000:
                recovery_cost = 40
            elif amount_due < 10000:
                recovery_cost = 70
            else:
                recovery_cost = 100

            total_overdue_principal += amount_due
            total_interest_accrued += interest
            total_recovery_costs += recovery_cost

            overdue_items.append({
                "invoice_id": str(getattr(inv, "invoice_id", "")),
                "invoice_number": getattr(inv, "invoice_number", ""),
                "contact_name": getattr(getattr(inv, "contact", None), "name", "Unknown"),
                "amount_due": amount_due,
                "due_date": due_date.isoformat(),
                "days_overdue": days_overdue,
                "statutory_interest": interest,
                "recovery_costs": recovery_cost,
                "total_claimable": round(interest + recovery_cost, 2),
            })

        profile["overdue_receivables"] = {
            "count": len(overdue_items),
            "total_principal": round(total_overdue_principal, 2),
            "total_interest_accrued": round(total_interest_accrued, 2),
            "total_recovery_costs": round(total_recovery_costs, 2),
            "total_claimable": round(total_interest_accrued + total_recovery_costs, 2),
            "statutory_rate_used": statutory_rate,
            "boe_base_rate": 0.0525,
            "items": overdue_items[:20],  # cap at 20 for display
        }
    except Exception as e:
        profile["overdue_receivables_error"] = str(e)

    # Accounts payable — supplier bill history (for overcharge audit)
    try:
        ap_start = today.replace(year=today.year - 1)
        ap_start_str = ap_start.isoformat()
        ap_invoices = accounting.get_invoices(
            tenant_id,
            where=f'Type=="ACCPAY" AND Date>=DateTime({ap_start.year},{ap_start.month},{ap_start.day})',
        )
        supplier_totals: dict[str, dict[str, Any]] = {}
        for inv in (ap_invoices.invoices or []):
            contact = getattr(getattr(inv, "contact", None), "name", "Unknown")
            amount = float(getattr(inv, "total", 0) or 0)
            inv_date_raw = getattr(inv, "date", None)
            if inv_date_raw and hasattr(inv_date_raw, "date"):
                inv_month = inv_date_raw.date().strftime("%Y-%m")
            else:
                inv_month = "unknown"

            if contact not in supplier_totals:
                supplier_totals[contact] = {"total": 0.0, "count": 0, "months": [], "amounts_by_month": {}}
            supplier_totals[contact]["total"] += amount
            supplier_totals[contact]["count"] += 1
            if inv_month not in supplier_totals[contact]["months"]:
                supplier_totals[contact]["months"].append(inv_month)
            supplier_totals[contact]["amounts_by_month"][inv_month] = (
                supplier_totals[contact]["amounts_by_month"].get(inv_month, 0) + amount
            )

        # Flag zombie and price-creep patterns
        flagged_suppliers = []
        for supplier, data in supplier_totals.items():
            flags = []
            months = sorted(data["months"])
            if months:
                last_seen_month = months[-1]
                months_since_last = (
                    (today.year - int(last_seen_month[:4])) * 12 +
                    (today.month - int(last_seen_month[5:7]))
                )
                if data["count"] >= 3 and months_since_last >= 3:
                    flags.append(f"zombie_subscription: last seen {last_seen_month}, {months_since_last}mo ago")

            amounts = list(data["amounts_by_month"].values())
            if len(amounts) >= 3:
                avg_first_half = sum(amounts[:len(amounts)//2]) / (len(amounts)//2)
                avg_second_half = sum(amounts[len(amounts)//2:]) / (len(amounts) - len(amounts)//2)
                if avg_first_half > 0 and (avg_second_half - avg_first_half) / avg_first_half > 0.15:
                    pct = round((avg_second_half - avg_first_half) / avg_first_half * 100, 1)
                    flags.append(f"price_creep: +{pct}% increase over 12 months")

            if flags:
                flagged_suppliers.append({
                    "supplier": supplier,
                    "total_paid_12m": round(data["total"], 2),
                    "invoice_count": data["count"],
                    "flags": flags,
                })

        profile["supplier_audit"] = {
            "total_suppliers": len(supplier_totals),
            "total_ap_spend_12m": round(sum(d["total"] for d in supplier_totals.values()), 2),
            "flagged_count": len(flagged_suppliers),
            "flagged_suppliers": flagged_suppliers[:15],
        }
    except Exception as e:
        profile["supplier_audit_error"] = str(e)

    # Fixed assets (for capital allowances AIA) — uses AssetApi, not AccountingApi
    try:
        asset_api_result = get_asset_api(cid)
        if asset_api_result:
            asset_api, asset_tenant_id = asset_api_result
            from xero_python.assets.models import AssetStatusQueryParam
            assets_result = asset_api.get_assets(asset_tenant_id, status=AssetStatusQueryParam.REGISTERED)
        else:
            assets_result = None
        assets = []
        total_qualifying = 0.0
        qualifying_types = {"plant", "machinery", "equipment", "computer", "server", "vehicle", "fixture", "fitting", "security"}

        for asset in (getattr(assets_result, "items", None) or [] if assets_result else []):
            asset_name = (getattr(asset, "asset_name", "") or "").lower()
            purchase_price = float(getattr(asset, "purchase_price", 0) or 0)
            purchase_date_raw = getattr(asset, "purchase_date", None)

            if purchase_date_raw and hasattr(purchase_date_raw, "date"):
                purchase_date = purchase_date_raw.date()
            else:
                purchase_date = None

            is_qualifying = any(kw in asset_name for kw in qualifying_types)
            # Also match by common office/tech equipment names
            qualifying_names = {"lcd", "display", "monitor", "photocopier", "printer", "scanner",
                               "laptop", "desktop", "server", "camera", "projector", "phone", "tablet"}
            if not is_qualifying:
                is_qualifying = any(kw in asset_name for kw in qualifying_names)
            if is_qualifying:
                total_qualifying += purchase_price

            assets.append({
                "name": getattr(asset, "asset_name", ""),
                "type": getattr(asset, "asset_type", ""),
                "purchase_price": purchase_price,
                "purchase_date": purchase_date.isoformat() if purchase_date else None,
                "likely_qualifies_for_aia": is_qualifying,
            })

        aia_limit = 1_000_000
        aia_claimable = min(total_qualifying, aia_limit)
        estimated_tax_saving = round(aia_claimable * 0.25, 2)

        profile["fixed_assets"] = {
            "total_assets": len(assets),
            "total_qualifying_spend": round(total_qualifying, 2),
            "aia_claimable": round(aia_claimable, 2),
            "estimated_tax_saving": estimated_tax_saving,
            "assets": assets[:20],
            "api_available": asset_api_result is not None,
        }
    except Exception as e:
        profile["fixed_assets_error"] = str(e)

    # Tracking categories (R&D tagging)
    try:
        tc = accounting.get_tracking_categories(tenant_id)
        categories = []
        for c in tc.tracking_categories or []:
            options = [o.name for o in (c.options or [])]
            categories.append({"name": c.name, "options": options})
            if any("r&d" in opt.lower() or "research" in opt.lower() for opt in options):
                profile["rd_tracking_detected"] = True
        profile["tracking_categories"] = categories
    except Exception as e:
        profile["tracking_error"] = str(e)

    # Payroll (optional — graceful fallback if unavailable)
    payroll = get_payroll_uk_api(cid)
    if payroll:
        payroll_api, _ = payroll
        try:
            employees_result = payroll_api.get_employees(tenant_id)
            employees = employees_result.employees or []
            cutoff = date(2026, 6, 30)
            post_cutoff_hires = []
            for emp in employees:
                start_date = getattr(emp, "start_date", None)
                if start_date and hasattr(start_date, "date"):
                    sd = start_date.date()
                elif start_date:
                    try:
                        from datetime import datetime
                        sd = datetime.fromisoformat(str(start_date)).date()
                    except Exception:
                        sd = None
                else:
                    sd = None

                emp_data = {
                    "employee_id": str(getattr(emp, "employee_id", "")),
                    "first_name": getattr(emp, "first_name", ""),
                    "last_name": getattr(emp, "last_name", ""),
                    "start_date": sd.isoformat() if sd else None,
                    "status": str(getattr(emp, "status", "")),
                }
                if sd and sd > cutoff:
                    post_cutoff_hires.append(emp_data)

            profile["payroll"] = {
                "total_employees": len(employees),
                "post_june_2026_hires": post_cutoff_hires,
                "post_june_2026_hire_count": len(post_cutoff_hires),
            }
        except Exception as e:
            profile["payroll_error"] = str(e)
    else:
        profile["payroll"] = {"available": False, "note": "Payroll API not accessible — Youth Jobs Grant scan skipped."}

    return tool_result(profile=profile, audit="Full money recovery profile built from Xero data.")


# ---------------------------------------------------------------------------
# Step 2: Run full money recovery scan
# ---------------------------------------------------------------------------


@ai.tool
async def run_entitlement_scan(financial_profile_json: str) -> str:
    """
    Given a financial profile (from build_financial_profile), scan ALL money recovery
    opportunities: government entitlements, late payment interest, supplier overcharges,
    backdated R&D, and capital allowances. Returns all matches with estimated £ values.
    Call this after build_financial_profile.
    """
    try:
        profile = json.loads(financial_profile_json)
    except json.JSONDecodeError:
        return tool_result(error="Invalid financial profile JSON.")

    kb = _kb()
    matches = []

    org = profile.get("profile", {}).get("organisation", {})
    financials = profile.get("profile", {}).get("financials", {})
    payroll = profile.get("profile", {}).get("payroll", {})
    overdue = profile.get("profile", {}).get("overdue_receivables", {})
    supplier_audit = profile.get("profile", {}).get("supplier_audit", {})
    fixed_assets = profile.get("profile", {}).get("fixed_assets", {})
    prior_years = profile.get("profile", {}).get("prior_year_financials", [])
    country_code = org.get("country_code", "GB")  # used by all eligibility checks

    for entitlement in kb["entitlements"]:
        eid = entitlement["id"]

        match = {
            "id": eid,
            "name": entitlement["name"],
            "short_name": entitlement["short_name"],
            "category": entitlement["category"],
            "plain_english": entitlement["plain_english"],
            "display_mode": entitlement.get("display_mode", "full"),
            "demo_framing": entitlement.get("demo_framing", "current"),
            "estimated_value_note": entitlement["estimated_value_note"],
            "learn_more_url": entitlement.get("learn_more_url"),
            "application_url": entitlement.get("application_url"),
            "eligible": False,
            "eligibility_notes": [],
            "estimated_gbp_value": None,
            "data_gaps": entitlement.get("data_gaps", []),
        }

        if eid == "rd_sme_intensive":
            revenue = financials.get("estimated_annual_revenue", 0)
            expenses = financials.get("estimated_annual_expenses", 0)
            country = org.get("country_code", "GB")

            if country != "GB":
                match["eligibility_notes"].append("Not a UK organisation.")
            elif revenue > 100_000_000:
                match["eligibility_notes"].append("Revenue exceeds SME threshold (£100M).")
            else:
                if expenses > 0:
                    if profile.get("profile", {}).get("rd_tracking_detected"):
                        match["eligible"] = True
                        match["eligibility_notes"].append("R&D tracking categories detected — qualifying spend identifiable.")
                        estimated = round(expenses * 0.10 * 0.86 * 0.145, 0)
                        match["estimated_gbp_value"] = max(int(estimated), 5000)
                    else:
                        match["eligible"] = True
                        match["eligibility_notes"].append("No R&D tracking categories found — estimate based on typical 10% of expenses.")
                        estimated = round(expenses * 0.10 * 0.86 * 0.145, 0)
                        match["estimated_gbp_value"] = max(int(estimated), 5000)
                else:
                    match["eligible"] = True
                    match["estimated_gbp_value"] = 5000

        elif eid == "late_payment_interest":
            claimable = overdue.get("total_claimable", 0)
            count = overdue.get("count", 0)
            if count > 0 and claimable > 0:
                match["eligible"] = True
                match["estimated_gbp_value"] = int(claimable)
                match["eligibility_notes"].append(
                    f"{count} overdue invoice(s) with £{claimable:,.2f} in statutory interest + recovery costs accrued."
                )
                match["eligibility_notes"].append(
                    "Stella can draft a formal statutory demand letter for each — legally enforceable, no court required."
                )
                match["overdue_items"] = overdue.get("items", [])
            elif count > 0:
                match["eligibility_notes"].append(f"{count} overdue invoices found but amounts are minimal.")
            else:
                match["eligibility_notes"].append("No overdue B2B receivables found.")

        elif eid == "supplier_overcharges":
            flagged = supplier_audit.get("flagged_count", 0)
            flagged_items = supplier_audit.get("flagged_suppliers", [])
            if flagged > 0:
                estimated_savings = sum(
                    s["total_paid_12m"] * 0.3 for s in flagged_items
                    if "zombie" in " ".join(s.get("flags", []))
                )
                estimated_savings += sum(
                    s["total_paid_12m"] * 0.1 for s in flagged_items
                    if "price_creep" in " ".join(s.get("flags", []))
                )
                match["eligible"] = True
                match["estimated_gbp_value"] = max(int(estimated_savings), 200)
                match["eligibility_notes"].append(
                    f"{flagged} supplier(s) flagged: zombie subscriptions or price creep detected."
                )
                match["flagged_suppliers"] = flagged_items
            else:
                match["eligibility_notes"].append("No overcharge patterns detected across your supplier invoices.")

        elif eid == "backdated_rd_claim":
            country = org.get("country_code", "GB")
            if country == "GB" and prior_years:
                total_backdated = 0
                year_summaries = []
                for yr in prior_years:
                    expenses = yr.get("total_expenses", 0)
                    if expenses > 0:
                        est = round(expenses * 0.10 * 0.86 * 0.145, 0)
                        est_val = max(int(est), 5000)
                        total_backdated += est_val
                        year_summaries.append(f"{yr['fy_label']}: ~£{est_val:,}")

                if total_backdated > 0:
                    match["eligible"] = True
                    match["estimated_gbp_value"] = total_backdated
                    match["eligibility_notes"].append(
                        "Prior year expenses found — estimated backdated R&D credits based on typical 10% R&D intensity."
                    )
                    match["eligibility_notes"].append(
                        "⚠️ Only valid if you have not already claimed R&D for these periods. Confirm with your accountant."
                    )
                    match["eligibility_notes"].extend(year_summaries)
            else:
                match["eligibility_notes"].append("Prior year P&L data not available or organisation is not UK-based.")

        elif eid == "capital_allowances_aia":
            aia_saving = fixed_assets.get("estimated_tax_saving", 0)
            qualifying_spend = fixed_assets.get("aia_claimable", 0)
            total_assets = fixed_assets.get("total_assets", 0)
            if qualifying_spend > 0:
                match["eligible"] = True
                match["estimated_gbp_value"] = int(aia_saving)
                match["eligibility_notes"].append(
                    f"£{qualifying_spend:,.2f} in qualifying capital assets found in Xero fixed asset register."
                )
                match["eligibility_notes"].append(
                    f"Estimated tax saving at 25% Corporation Tax rate: £{aia_saving:,.2f}."
                )
                match["eligibility_notes"].append(
                    "⚠️ Only valid if AIA not already claimed on these assets in your CT600. Confirm with your accountant."
                )
            elif total_assets == 0:
                match["eligibility_notes"].append("No registered fixed assets found in Xero — add assets to the fixed asset register to scan.")
            else:
                match["eligibility_notes"].append("Fixed assets found but none matched qualifying AIA categories.")

        elif eid == "youth_jobs_grant":
            post_hires = payroll.get("post_june_2026_hires", [])
            hire_count = len(post_hires)
            if not payroll.get("available", True) and payroll.get("available") is False:
                match["eligibility_notes"].append("Payroll API unavailable — cannot assess Youth Jobs Grant.")
            elif hire_count > 0:
                match["eligible"] = True
                match["estimated_gbp_value"] = hire_count * 3000
                match["eligibility_notes"].append(
                    f"{hire_count} employee(s) hired after June 30 2026 — each could qualify for £3,000."
                )
                match["eligibility_notes"].append(
                    "Grant is forward-looking: 16-week employment period required (~October 2026). Register now."
                )
                match["post_cutoff_hires"] = post_hires
            else:
                match["eligibility_notes"].append("No employees hired after June 30 2026 found in payroll.")

        elif eid == "ssbr_2026":
            match["eligible"] = True
            match["eligibility_notes"].append(
                "Surface as informational — check with your local authority if business rates bill increased after April 2026."
            )
            match["estimated_gbp_value"] = 800

        elif eid == "employment_allowance":
            emp_count = payroll.get("employee_count", 0) if isinstance(payroll, dict) else 0
            # Eligible if they have employees (payroll error = likely have employees)
            has_payroll = emp_count > 0 or isinstance(payroll.get("payroll_error"), str)
            if has_payroll or country_code == "GB":
                match["eligible"] = True
                match["estimated_gbp_value"] = 5000
                match["eligibility_notes"].append(
                    f"UK employer with {emp_count or 'unknown'} employee(s) — up to £5,000 NI reduction per year."
                )
                match["eligibility_notes"].append(
                    "Enable in Xero Payroll → Employer Settings. Takes 5 minutes."
                )
            else:
                match["eligibility_notes"].append("Requires UK payroll — connect Xero Payroll to verify.")

        elif eid == "vat_flat_rate_check":
            revenue = financials.get("estimated_annual_revenue", 0) or 0
            if country_code == "GB" and revenue > 0 and revenue < 150_000:
                match["eligible"] = True
                match["estimated_gbp_value"] = 1500
                match["eligibility_notes"].append(
                    f"Annual revenue ~£{revenue:,.0f} — under £150,000 VAT threshold. Flat Rate Scheme may apply."
                )
                match["eligibility_notes"].append(
                    "Compare your current VAT payments against your sector's FRS rate to calculate savings."
                )
            elif revenue >= 150_000:
                match["eligibility_notes"].append("Revenue exceeds £150,000 — above FRS eligibility threshold.")
            else:
                match["eligibility_notes"].append("Surface as informational — check current VAT scheme with accountant.")

        elif eid == "overpaid_paye_recovery":
            emp_count = payroll.get("employee_count", 0) if isinstance(payroll, dict) else 0
            has_payroll = emp_count > 0 or isinstance(payroll.get("payroll_error"), str)
            if has_payroll and country_code == "GB":
                match["eligible"] = True
                match["estimated_gbp_value"] = 800
                match["eligibility_notes"].append(
                    "Payroll detected — overpaid PAYE/NIC is common with tax code changes or staff turnover."
                )
                match["eligibility_notes"].append(
                    "Review Xero Payroll RTI submissions for the last 2 years to identify any overpayments."
                )
            else:
                match["eligibility_notes"].append("Requires payroll history — connect Xero Payroll to check.")

        if match["eligible"]:
            matches.append(match)

    matches.sort(key=lambda m: m.get("estimated_gbp_value") or 0, reverse=True)
    total_estimated = sum(m.get("estimated_gbp_value") or 0 for m in matches)

    return tool_result(
        matched_entitlements=matches,
        total_matches=len(matches),
        total_estimated_gbp=total_estimated,
        kb_updated_at=kb["_meta"]["updated_at"],
        audit=f"Scanned {len(kb['entitlements'])} money recovery opportunities. {len(matches)} matches. Total estimated: £{total_estimated:,}.",
    )


# ---------------------------------------------------------------------------
# Step 3: Generate pre-fill / outputs for a specific opportunity
# ---------------------------------------------------------------------------


@ai.tool
async def generate_prefill(entitlement_id: str, financial_profile_json: str) -> str:
    """
    Generate pre-filled application data or output documents for a specific money recovery
    opportunity using Xero data. Also handles demand_letter for late_payment_interest.
    Entitlement IDs: rd_sme_intensive, late_payment_interest, supplier_overcharges,
    backdated_rd_claim, capital_allowances_aia, youth_jobs_grant, ssbr_2026.
    Returns structured pre-fill fields or a draft document for review.
    """
    try:
        profile_wrapper = json.loads(financial_profile_json)
        profile = profile_wrapper.get("profile", profile_wrapper)
    except json.JSONDecodeError:
        return tool_result(error="Invalid financial profile JSON.")

    entitlement = _entitlement(entitlement_id)
    if not entitlement:
        return tool_result(error=f"Unknown entitlement: {entitlement_id}")

    org = profile.get("organisation", {})
    financials = profile.get("financials", {})
    payroll = profile.get("payroll", {})
    overdue = profile.get("overdue_receivables", {})
    fixed_assets = profile.get("fixed_assets", {})
    prior_years = profile.get("prior_year_financials", [])
    supplier_audit = profile.get("supplier_audit", {})

    prefilled: list[dict[str, Any]] = []
    instructions = ""
    disclaimer = ""
    output_format = entitlement.get("output_format", "prefill_form")
    demand_letters: list[dict[str, Any]] = []

    if entitlement_id == "rd_sme_intensive":
        expenses = financials.get("estimated_annual_expenses", 0)
        estimated_rd = round(expenses * 0.10, 2)
        prefilled = [
            {"field": "Company name", "value": org.get("name", ""), "source": "Xero Organisation", "editable": True},
            {"field": "UTR (Corporation Tax reference)", "value": "", "source": "user_input", "editable": True, "placeholder": "Enter your 10-digit UTR"},
            {"field": "Accounting period start", "value": financials.get("period_start", ""), "source": "Xero P&L period", "editable": True},
            {"field": "Accounting period end", "value": financials.get("period_end", ""), "source": "Xero P&L period", "editable": True},
            {"field": "Total company expenditure", "value": f"£{expenses:,.2f}", "source": "Xero P&L (12 months)", "editable": False},
            {"field": "Estimated qualifying R&D expenditure", "value": f"£{estimated_rd:,.2f}", "source": "Estimated (10% of expenses — adjust to actual)", "editable": True},
            {"field": "R&D intensity % (R&D spend / total spend)", "value": "10%" if expenses else "", "source": "Calculated", "editable": True},
            {"field": "Headcount", "value": str(payroll.get("total_employees", "")), "source": "Xero Payroll (if available)", "editable": True},
            {"field": "Technical narrative (describe R&D activities)", "value": "", "source": "user_input", "editable": True, "placeholder": "Describe the scientific/technical uncertainties your team worked to resolve..."},
        ]
        instructions = (
            "Review these pre-filled fields carefully. The R&D expenditure figure is estimated at 10% of total expenses — "
            "adjust this to your actual qualifying R&D costs. The technical narrative must describe specific scientific or "
            "technological uncertainties your team worked to resolve. Submit the AIF to HMRC before filing your CT600."
        )
        disclaimer = "This is a pre-fill scaffold for review purposes only. Submit with your accountant or directly via HMRC's portal."

    elif entitlement_id == "late_payment_interest":
        output_format = "demand_letter"
        items = overdue.get("items", [])
        org_name = org.get("name", "Your Company")
        today_str = date.today().strftime("%d %B %Y")

        for item in items:
            letter = f"""
{org_name}
{today_str}

STATUTORY DEMAND FOR PAYMENT — LATE PAYMENT OF COMMERCIAL DEBTS ACT 1998

To: {item['contact_name']}

Re: Invoice {item['invoice_number']}

Dear Sir/Madam,

We write in respect of the outstanding invoice referenced above, which fell due on {item['due_date']} and remains unpaid after {item['days_overdue']} days.

OUTSTANDING AMOUNTS:

  Principal due:           £{item['amount_due']:>10,.2f}
  Statutory interest:      £{item['statutory_interest']:>10,.2f}
    (8% + Bank of England base rate = 13.25% p.a., accruing from due date)
  Debt recovery costs:     £{item['recovery_costs']:>10,.2f}
    (pursuant to Late Payment of Commercial Debts Act 1998, s.5A)
  ─────────────────────────────────────────────
  TOTAL NOW DUE:           £{item['total_claimable'] + item['amount_due']:>10,.2f}

Under the Late Payment of Commercial Debts (Interest) Act 1998, we are entitled to claim
statutory interest on this debt at 8% per annum above the Bank of England base rate, plus
fixed debt recovery costs. This right applies automatically — no further notice is required.

Please arrange immediate payment of the full amount to our account.

If payment is not received within 7 days, we reserve the right to:
  1. Issue a County Court claim for the full amount including interest and costs
  2. Continue to accrue statutory interest at the daily rate of £{(item['amount_due'] * 0.1325 / 365):.2f}

Yours faithfully,

[Authorised Signatory]
{org_name}

---
This letter was generated by Stella. Review and sign before sending. This is not legal advice.
            """.strip()

            demand_letters.append({
                "invoice_number": item["invoice_number"],
                "debtor": item["contact_name"],
                "total_claimable": item["total_claimable"],
                "letter_text": letter,
            })

        prefilled = [
            {"field": "Creditor (your company)", "value": org_name, "source": "Xero Organisation", "editable": True},
            {"field": "Overdue invoices", "value": len(items), "source": "Xero Invoices", "editable": False},
            {"field": "Total principal outstanding", "value": f"£{overdue.get('total_principal', 0):,.2f}", "source": "Xero Invoices", "editable": False},
            {"field": "Total statutory interest accrued", "value": f"£{overdue.get('total_interest_accrued', 0):,.2f}", "source": "Calculated (13.25% p.a.)", "editable": False},
            {"field": "Total recovery costs", "value": f"£{overdue.get('total_recovery_costs', 0):,.2f}", "source": "Late Payment Act schedule", "editable": False},
        ]
        instructions = (
            f"Stella has drafted {len(demand_letters)} statutory demand letter(s). Each is legally valid under the Late Payment "
            "of Commercial Debts Act 1998. Review, add your signatory details, and send by post or email with read receipt. "
            "You do not need a court — this right exists automatically by law."
        )
        disclaimer = "Review each letter before sending. Stella is not a solicitor. For disputes over £10,000, consider engaging a solicitor."

    elif entitlement_id == "supplier_overcharges":
        output_format = "audit_report"
        flagged = supplier_audit.get("flagged_suppliers", [])
        prefilled = [
            {"field": "Total supplier spend (12 months)", "value": f"£{supplier_audit.get('total_ap_spend_12m', 0):,.2f}", "source": "Xero AP Invoices", "editable": False},
            {"field": "Suppliers audited", "value": supplier_audit.get("total_suppliers", 0), "source": "Xero", "editable": False},
            {"field": "Flagged for review", "value": len(flagged), "source": "Stella analysis", "editable": False},
            {"field": "Flagged suppliers", "value": flagged, "source": "Stella analysis", "editable": False, "type": "table"},
        ]
        instructions = (
            "Review each flagged supplier. For zombie subscriptions, cancel the service and request a refund for any months "
            "paid after cancellation. For price creep, contact the supplier to renegotiate or switch. "
            "Stella estimates potential savings based on typical recovery rates — actual savings depend on supplier response."
        )
        disclaimer = "Flagged suppliers are identified by pattern — review each individually before taking action."

    elif entitlement_id == "backdated_rd_claim":
        prefilled = [
            {"field": "Company name", "value": org.get("name", ""), "source": "Xero Organisation", "editable": True},
            {"field": "UTR", "value": "", "source": "user_input", "editable": True, "placeholder": "10-digit UTR"},
        ]
        for yr in prior_years:
            expenses = yr.get("total_expenses", 0)
            estimated_rd = round(expenses * 0.10, 2)
            prefilled.extend([
                {"field": f"{yr['fy_label']} — Total expenses", "value": f"£{expenses:,.2f}", "source": "Xero P&L", "editable": False},
                {"field": f"{yr['fy_label']} — Estimated R&D spend (10%)", "value": f"£{estimated_rd:,.2f}", "source": "Estimated — adjust to actual", "editable": True},
            ])
        instructions = (
            "Backdated R&D claims require an amended CT600 for each prior period. You must not have already claimed R&D "
            "for these years. Work with your accountant or an R&D specialist to prepare the technical narrative and file "
            "the amended returns. HMRC window is 2 years from the CT600 filing deadline."
        )
        disclaimer = "Only claim if you have not already claimed R&D for these periods. This requires an accountant or R&D specialist to file correctly."

    elif entitlement_id == "capital_allowances_aia":
        assets = fixed_assets.get("assets", [])
        qualifying = [a for a in assets if a.get("likely_qualifies_for_aia")]
        prefilled = [
            {"field": "Company name", "value": org.get("name", ""), "source": "Xero Organisation", "editable": True},
            {"field": "Total qualifying capital spend", "value": f"£{fixed_assets.get('aia_claimable', 0):,.2f}", "source": "Xero Fixed Asset Register", "editable": True},
            {"field": "Estimated AIA deduction", "value": f"£{fixed_assets.get('aia_claimable', 0):,.2f}", "source": "min(qualifying, £1,000,000)", "editable": False},
            {"field": "Estimated Corporation Tax saving (25%)", "value": f"£{fixed_assets.get('estimated_tax_saving', 0):,.2f}", "source": "Calculated", "editable": False},
            {"field": "Qualifying assets identified", "value": qualifying, "source": "Xero Fixed Asset Register", "editable": False, "type": "table"},
        ]
        instructions = (
            "Include the AIA deduction in your CT600 Corporation Tax return for the period in which the assets were purchased. "
            "Eligible assets include plant, machinery, IT hardware, commercial vehicles, and certain fixtures. Cars do not qualify. "
            "If you purchased assets over multiple periods, each year's return must be filed separately."
        )
        disclaimer = "Only claim AIA once per asset, in the year of purchase. Confirm with your accountant before filing."

    elif entitlement_id == "youth_jobs_grant":
        post_hires = payroll.get("post_june_2026_hires", [])
        employee_rows = []
        for emp in post_hires:
            employee_rows.append({
                "name": f"{emp.get('first_name', '')} {emp.get('last_name', '')}".strip(),
                "start_date": emp.get("start_date", ""),
                "age_18_24": "Confirm with employee",
                "on_universal_credit": "Confirm with employee",
                "status": "Eligible to register — confirm age and UC status",
            })
        prefilled = [
            {"field": "Employer name", "value": org.get("name", ""), "source": "Xero Organisation", "editable": True},
            {"field": "Employees hired after June 30 2026", "value": employee_rows, "source": "Xero Payroll", "editable": False, "type": "table"},
            {"field": "Role description", "value": "", "source": "user_input", "editable": True, "placeholder": "Describe the role (must be genuine, min 25 hrs/week, min NMW)"},
            {"field": "Region of hire", "value": "", "source": "user_input", "editable": True, "placeholder": "Region where you intend to hire (e.g. Greater London)"},
        ]
        instructions = (
            "Confirm with each employee whether they are aged 18-24 and have been on Universal Credit for 6+ months. "
            "Register each qualifying vacancy on Find a Grant to be matched with eligible young people. "
            "The £3,000 grant is paid in stages once the employee has worked for 16 weeks."
        )
        disclaimer = "Forward-looking eligibility — the 16-week threshold is met approximately 16 weeks after hire date."

    elif entitlement_id == "ssbr_2026":
        prefilled = [
            {"field": "Business address", "value": org.get("name", "") + " — check your business rates bill", "source": "Xero Organisation", "editable": True},
        ]
        instructions = (
            "If your business rates bill increased after April 2026, contact your local authority to check SSBR eligibility. "
            "Eligible businesses have bill increases capped at £800/year. Most eligible businesses are automatically enrolled — "
            "check your bill or call your council."
        )
        disclaimer = "Stella cannot pre-fill this claim as the rateable value is held by the Valuation Office Agency, not Xero."

    else:
        return tool_result(error=f"No pre-fill template for entitlement: {entitlement_id}")

    result = tool_result(
        entitlement_id=entitlement_id,
        entitlement_name=entitlement["name"],
        output_format=output_format,
        prefilled_fields=prefilled,
        instructions=instructions,
        disclaimer=disclaimer,
        learn_more_url=entitlement.get("learn_more_url"),
        application_url=entitlement.get("application_url"),
        audit=f"Pre-fill generated for {entitlement['name']}.",
    )

    if demand_letters:
        # Embed demand letters in the result JSON
        parsed = json.loads(result)
        parsed["demand_letters"] = demand_letters
        return json.dumps(parsed)

    return result


STELLA_TOOLS: list[ai.AgentTool] = [
    build_financial_profile,
    run_entitlement_scan,
    generate_prefill,
]
