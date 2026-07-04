"""Pulse tools — autonomous cash flow defense for UK SMBs via Xero data."""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import ai

from app.agent.tools.xero_serialize import tool_result
from app.session_context import xero_connection_id
from app.xero_client import get_accounting_api

_FS_PATH = Path(__file__).parent / "funding_sources.json"
_FS: dict[str, Any] | None = None


def _funding_sources() -> list[dict[str, Any]]:
    global _FS
    if _FS is None:
        _FS = json.loads(_FS_PATH.read_text())
    return _FS["funding_sources"]


# ---------------------------------------------------------------------------
# Tool 1: Cash runway analysis
# ---------------------------------------------------------------------------


@ai.tool
async def analyse_cash_runway() -> str:
    """
    Analyse the business's cash position and predict the cash-out date.
    Reads Xero bank balances, outstanding bills (payables), upcoming payroll,
    and overdue receivables. Returns days until cash-out, risk level, and
    the top actions that would extend runway. Call this first.
    """
    cid = xero_connection_id()
    accounting, tenant_id = get_accounting_api(cid)
    today = date.today()

    result: dict[str, Any] = {}

    # Bank account balances
    try:
        accounts = accounting.get_accounts(tenant_id, where='Type=="BANK" AND Status=="ACTIVE"')
        bank_accounts = []
        total_cash = 0.0
        for acc in (accounts.accounts or []):
            balance = float(getattr(acc, "balance", 0) or 0)
            total_cash += balance
            bank_accounts.append({
                "name": getattr(acc, "name", ""),
                "code": getattr(acc, "code", ""),
                "balance": balance,
            })
        result["bank"] = {
            "accounts": bank_accounts,
            "total_cash_gbp": round(total_cash, 2),
        }
    except Exception as e:
        result["bank_error"] = str(e)
        total_cash = 0.0

    # Outstanding bills (payables due within 90 days)
    upcoming_payments = 0.0
    try:
        bills = accounting.get_invoices(
            tenant_id,
            statuses=["AUTHORISED"],
            where='Type=="ACCPAY" AND AmountDue>0',
        )
        bill_schedule: list[dict[str, Any]] = []
        for bill in (bills.invoices or []):
            due_raw = getattr(bill, "due_date", None)
            if due_raw is None:
                continue
            due = due_raw.date() if hasattr(due_raw, "date") else today
            if due > today + timedelta(days=90):
                continue
            amount = float(getattr(bill, "amount_due", 0) or 0)
            days_until = (due - today).days
            upcoming_payments += amount
            bill_schedule.append({
                "supplier": getattr(getattr(bill, "contact", None), "name", "Unknown"),
                "invoice_number": getattr(bill, "invoice_number", ""),
                "amount_due": amount,
                "due_date": due.isoformat(),
                "days_until_due": days_until,
                "overdue": days_until < 0,
            })
        bill_schedule.sort(key=lambda b: b["days_until_due"])
        result["upcoming_payables"] = {
            "count": len(bill_schedule),
            "total_due_90_days": round(upcoming_payments, 2),
            "schedule": bill_schedule[:15],
        }
    except Exception as e:
        result["payables_error"] = str(e)

    # Overdue receivables (money owed to the business)
    expected_inflows = 0.0
    try:
        receivables = accounting.get_invoices(
            tenant_id,
            statuses=["AUTHORISED"],
            where='Type=="ACCREC" AND AmountDue>0',
        )
        receivable_schedule: list[dict[str, Any]] = []
        for inv in (receivables.invoices or []):
            due_raw = getattr(inv, "due_date", None)
            if due_raw is None:
                continue
            due = due_raw.date() if hasattr(due_raw, "date") else today
            amount = float(getattr(inv, "amount_due", 0) or 0)
            days_until = (due - today).days
            expected_inflows += amount
            receivable_schedule.append({
                "client": getattr(getattr(inv, "contact", None), "name", "Unknown"),
                "invoice_number": getattr(inv, "invoice_number", ""),
                "amount_due": amount,
                "due_date": due.isoformat(),
                "days_until_due": days_until,
                "overdue": days_until < 0,
                "days_overdue": abs(days_until) if days_until < 0 else 0,
            })
        receivable_schedule.sort(key=lambda r: r["days_until_due"])
        result["receivables"] = {
            "count": len(receivable_schedule),
            "total_expected": round(expected_inflows, 2),
            "overdue_count": sum(1 for r in receivable_schedule if r["overdue"]),
            "overdue_total": round(sum(r["amount_due"] for r in receivable_schedule if r["overdue"]), 2),
            "schedule": receivable_schedule[:15],
        }
    except Exception as e:
        result["receivables_error"] = str(e)

    # Monthly burn rate (last 3 months average expenses)
    monthly_burn = 0.0
    try:
        three_months_ago = today - timedelta(days=90)
        pl = accounting.get_report_profit_and_loss(
            tenant_id,
            from_date=three_months_ago.isoformat(),
            to_date=today.isoformat(),
        )
        total_expenses_3m = 0.0
        if pl.reports:
            for row in pl.reports[0].rows or []:
                if row.title and "expense" in row.title.lower():
                    for r in row.rows or []:
                        for cell in r.cells or []:
                            try:
                                total_expenses_3m += abs(float(cell.value or 0))
                            except (ValueError, TypeError):
                                pass
        monthly_burn = round(total_expenses_3m / 3, 2)
        result["burn_rate"] = {
            "monthly_average_gbp": monthly_burn,
            "period": "last 3 months",
        }
    except Exception as e:
        result["burn_rate_error"] = str(e)

    # Cash runway calculation
    net_cash = total_cash
    net_after_payables = net_cash - upcoming_payments
    net_with_receivables = net_after_payables + expected_inflows

    if monthly_burn > 0:
        runway_days_cash_only = int((net_cash / monthly_burn) * 30)
        runway_days_with_receivables = int((net_with_receivables / monthly_burn) * 30)
    else:
        runway_days_cash_only = 999
        runway_days_with_receivables = 999

    cash_out_date_pessimistic = today + timedelta(days=max(runway_days_cash_only, 0))
    cash_out_date_optimistic = today + timedelta(days=max(runway_days_with_receivables, 0))

    if runway_days_cash_only < 30:
        risk = "CRITICAL"
    elif runway_days_cash_only < 60:
        risk = "HIGH"
    elif runway_days_cash_only < 90:
        risk = "MEDIUM"
    else:
        risk = "HEALTHY"

    # Identify top actions to extend runway
    actions = []
    overdue_rec = result.get("receivables", {}).get("overdue_total", 0)
    if overdue_rec > 0:
        days_gained = int((overdue_rec / monthly_burn) * 30) if monthly_burn > 0 else 0
        actions.append({
            "action": "chase_overdue_invoices",
            "description": f"Chase £{overdue_rec:,.0f} in overdue invoices",
            "estimated_days_runway_gained": days_gained,
            "effort": "low — Pulse drafts the chase emails",
        })

    deferrable = [
        b for b in result.get("upcoming_payables", {}).get("schedule", [])
        if 0 < b["days_until_due"] <= 30 and b["amount_due"] > 500
    ]
    deferrable_total = sum(b["amount_due"] for b in deferrable[:3])
    if deferrable_total > 0:
        days_gained = int((deferrable_total / monthly_burn) * 30) if monthly_burn > 0 else 0
        actions.append({
            "action": "defer_supplier_payments",
            "description": f"Request 14-day deferral on £{deferrable_total:,.0f} due in the next 30 days",
            "estimated_days_runway_gained": days_gained,
            "deferrable_suppliers": [b["supplier"] for b in deferrable[:3]],
            "effort": "low — Pulse drafts the deferral request emails",
        })

    if runway_days_cash_only < 60:
        actions.append({
            "action": "invoice_finance",
            "description": f"Invoice finance on £{expected_inflows:,.0f} outstanding receivables (80% advance)",
            "estimated_days_runway_gained": int((expected_inflows * 0.8 / monthly_burn) * 30) if monthly_burn > 0 else 0,
            "effort": "medium — apply with Xero data pre-filled",
        })

    result["runway"] = {
        "total_cash_gbp": round(total_cash, 2),
        "monthly_burn_gbp": monthly_burn,
        "runway_days_cash_only": runway_days_cash_only,
        "runway_days_with_receivables": runway_days_with_receivables,
        "cash_out_date_pessimistic": cash_out_date_pessimistic.isoformat(),
        "cash_out_date_optimistic": cash_out_date_optimistic.isoformat(),
        "risk_level": risk,
        "recommended_actions": actions,
    }

    return tool_result(
        cash_analysis=result,
        audit=f"Cash runway: {runway_days_cash_only} days (cash only), {runway_days_with_receivables} days (with receivables). Risk: {risk}.",
    )


# ---------------------------------------------------------------------------
# Tool 2: Draft invoice chase emails
# ---------------------------------------------------------------------------


@ai.tool
async def draft_invoice_chase(overdue_profile_json: str) -> str:
    """
    Draft escalating invoice chase emails for overdue receivables.
    Takes the cash analysis result (from analyse_cash_runway) as JSON.
    Returns draft emails ranked by escalation level: polite reminder (3–7 days),
    firm notice (8–14 days), statutory demand (15+ days).
    These are ready to review and send — one click per invoice.
    """
    try:
        data = json.loads(overdue_profile_json)
    except json.JSONDecodeError:
        return tool_result(error="Invalid profile JSON.")

    cash_analysis = data.get("cash_analysis", data)
    receivables = cash_analysis.get("receivables", {})
    org_name = cash_analysis.get("bank", {}).get("accounts", [{}])[0].get("name", "Your Company")

    # Try to get org name from the analysis
    schedule = receivables.get("schedule", [])
    today = date.today()
    today_str = today.strftime("%d %B %Y")

    drafts: list[dict[str, Any]] = []

    for inv in schedule:
        if not inv.get("overdue"):
            continue

        days_overdue = inv["days_overdue"]
        client = inv["client"]
        amount = inv["amount_due"]
        inv_number = inv["invoice_number"]
        due_date = inv["due_date"]

        if days_overdue <= 7:
            level = "polite_reminder"
            subject = f"Friendly reminder — Invoice {inv_number} payment"
            body = f"""Hi,

I hope you're well. I wanted to send a quick note as invoice {inv_number} for £{amount:,.2f} was due on {due_date} and we haven't received payment yet.

Could you let me know when we can expect payment, or if there's anything you need from our side?

Many thanks,
[Your name]
{org_name}"""

        elif days_overdue <= 14:
            level = "firm_notice"
            subject = f"Payment overdue — Invoice {inv_number} ({days_overdue} days)"
            body = f"""Dear {client},

I'm following up on invoice {inv_number} for £{amount:,.2f}, which was due on {due_date} and is now {days_overdue} days overdue.

Please arrange payment at your earliest convenience. If you're experiencing any difficulty, please contact us to discuss payment arrangements.

If we don't hear from you within 5 working days, we may need to escalate this matter.

Regards,
[Your name]
{org_name}"""

        else:
            # 15+ days — statutory demand
            statutory_rate = 0.1325
            interest = round(amount * statutory_rate * (days_overdue / 365), 2)
            recovery_cost = 40 if amount < 1000 else (70 if amount < 10000 else 100)
            total_now_due = amount + interest + recovery_cost

            level = "statutory_demand"
            subject = f"STATUTORY DEMAND — Invoice {inv_number} — £{total_now_due:,.2f} now due"
            body = f"""NOTICE OF STATUTORY INTEREST CLAIM
Under the Late Payment of Commercial Debts (Interest) Act 1998

To: {client}
Date: {today_str}

Re: Invoice {inv_number}

Dear Sir/Madam,

Invoice {inv_number} for £{amount:,.2f} was due on {due_date} and remains unpaid after {days_overdue} days.

Under the Late Payment of Commercial Debts (Interest) Act 1998, we are now claiming:

  Principal:               £{amount:>10,.2f}
  Statutory interest:      £{interest:>10,.2f}
    (13.25% p.a. from due date — 8% + Bank of England base rate)
  Debt recovery costs:     £{recovery_cost:>10,.2f}
  ─────────────────────────────────────────────
  TOTAL NOW DUE:           £{total_now_due:>10,.2f}

Please arrange payment in full within 7 days. Interest continues to accrue at £{(amount * statutory_rate / 365):.2f} per day.

Failure to pay may result in County Court proceedings without further notice.

Yours faithfully,
[Authorised Signatory]
{org_name}"""

        drafts.append({
            "invoice_number": inv_number,
            "client": client,
            "amount_due": amount,
            "days_overdue": days_overdue,
            "level": level,
            "subject": subject,
            "body": body,
            "send_to": f"{client} <accounts@{client.lower().replace(' ', '')}.com>",
            "note": "Review recipient email before sending — Pulse estimated the address",
        })

    drafts.sort(key=lambda d: d["days_overdue"], reverse=True)

    total_chasing = sum(d["amount_due"] for d in drafts)
    statutory_count = sum(1 for d in drafts if d["level"] == "statutory_demand")

    return tool_result(
        invoice_chase_drafts=drafts,
        total_invoices=len(drafts),
        total_amount_chasing=round(total_chasing, 2),
        statutory_demand_count=statutory_count,
        audit=f"Drafted {len(drafts)} chase emails. {statutory_count} statutory demands. Chasing £{total_chasing:,.2f}.",
    )


# ---------------------------------------------------------------------------
# Tool 3: Draft supplier deferral requests
# ---------------------------------------------------------------------------


@ai.tool
async def draft_supplier_deferrals(cash_analysis_json: str) -> str:
    """
    When a cash crunch is approaching, draft polite deferral request emails
    for upcoming supplier payments. Identifies the largest bills due in the
    next 30 days and drafts a professional request to defer by 14 days.
    Takes the cash analysis result from analyse_cash_runway.
    """
    try:
        data = json.loads(cash_analysis_json)
    except json.JSONDecodeError:
        return tool_result(error="Invalid JSON.")

    cash_analysis = data.get("cash_analysis", data)
    payables = cash_analysis.get("upcoming_payables", {})
    runway = cash_analysis.get("runway", {})

    today_str = date.today().strftime("%d %B %Y")
    org_name = "Your Company"

    bills = payables.get("schedule", [])
    # Target bills due in next 30 days, not already overdue, over £200
    candidates = [
        b for b in bills
        if 0 < b.get("days_until_due", -1) <= 30 and b.get("amount_due", 0) > 200
    ]
    # Sort by largest first — biggest runway impact
    candidates.sort(key=lambda b: b["amount_due"], reverse=True)
    candidates = candidates[:5]

    drafts: list[dict[str, Any]] = []
    for bill in candidates:
        supplier = bill["supplier"]
        amount = bill["amount_due"]
        due_date = bill["due_date"]
        new_date_obj = date.fromisoformat(due_date) + timedelta(days=14)
        new_due = new_date_obj.strftime("%d %B %Y")
        original_due = date.fromisoformat(due_date).strftime("%d %B %Y")

        body = f"""Dear {supplier},

I'm writing to request a short extension on our upcoming payment of £{amount:,.2f} due on {original_due}.

We're currently managing a temporary cash flow timing issue and would appreciate the opportunity to defer this payment by 14 days to {new_due}.

We value our relationship and want to ensure we maintain clear communication. Please let me know if this is possible, or if an alternative arrangement works better for you.

Thank you for your understanding.

Kind regards,
[Your name]
{org_name}"""

        drafts.append({
            "supplier": supplier,
            "amount": amount,
            "original_due_date": due_date,
            "requested_new_date": new_date_obj.isoformat(),
            "subject": f"Payment deferral request — {original_due} payment of £{amount:,.2f}",
            "body": body,
        })

    total_deferred = sum(d["amount"] for d in drafts)
    monthly_burn = runway.get("monthly_burn_gbp", 0)
    days_gained = int((total_deferred / monthly_burn) * 30) if monthly_burn > 0 else 0

    return tool_result(
        deferral_drafts=drafts,
        total_suppliers=len(drafts),
        total_amount_deferred=round(total_deferred, 2),
        estimated_days_runway_gained=days_gained,
        audit=f"Drafted {len(drafts)} deferral requests. Total deferred: £{total_deferred:,.2f}. Estimated runway gain: {days_gained} days.",
    )


# ---------------------------------------------------------------------------
# Tool 4: Match funding options
# ---------------------------------------------------------------------------


@ai.tool
async def match_funding_options(cash_analysis_json: str) -> str:
    """
    When cash runway is below 60 days, match the business against available
    UK funding options: Growth Guarantee Scheme, Iwoca, Funding Circle,
    invoice finance. Returns ranked options with eligibility assessment and
    pre-fill data from Xero. Call this when runway risk is HIGH or CRITICAL.
    """
    try:
        data = json.loads(cash_analysis_json)
    except json.JSONDecodeError:
        return tool_result(error="Invalid JSON.")

    cash_analysis = data.get("cash_analysis", data)
    runway = cash_analysis.get("runway", {})
    receivables = cash_analysis.get("receivables", {})

    # Get org info separately for eligibility matching
    cid = xero_connection_id()
    accounting, tenant_id = get_accounting_api(cid)
    annual_revenue = 0.0
    try:
        today = date.today()
        pl = accounting.get_report_profit_and_loss(
            tenant_id,
            from_date=(today.replace(year=today.year - 1)).isoformat(),
            to_date=today.isoformat(),
        )
        if pl.reports:
            for row in pl.reports[0].rows or []:
                if row.title and "income" in row.title.lower():
                    for r in row.rows or []:
                        for cell in r.cells or []:
                            try:
                                annual_revenue += abs(float(cell.value or 0))
                            except (ValueError, TypeError):
                                pass
    except Exception:
        pass

    sources = _funding_sources()
    matched: list[dict[str, Any]] = []
    total_cash = runway.get("total_cash_gbp", 0)
    monthly_burn = runway.get("monthly_burn_gbp", 1)
    overdue_receivables = receivables.get("overdue_total", 0)
    risk = runway.get("risk_level", "MEDIUM")

    for source in sources:
        elig = source.get("eligibility", {})
        match = {
            "id": source["id"],
            "name": source["name"],
            "short_name": source["short_name"],
            "provider": source["provider"],
            "type": source["type"],
            "plain_english": source["plain_english"],
            "speed_of_access": source["speed_of_access"],
            "estimated_cost": source.get("estimated_apr_range") or source.get("estimated_cost", ""),
            "learn_more_url": source["learn_more_url"],
            "apply_url": source["apply_url"],
            "eligible": True,
            "notes": [],
            "recommended_amount": None,
        }

        # Invoice finance — only relevant if there are significant receivables
        if source["id"] == "invoice_finance":
            total_receivables = receivables.get("total_expected", 0)
            if total_receivables < 5000:
                match["eligible"] = False
                match["notes"].append("Outstanding receivables below minimum threshold (£5,000).")
            else:
                advance = round(total_receivables * 0.8, 0)
                match["recommended_amount"] = int(advance)
                match["notes"].append(f"80% advance on £{total_receivables:,.0f} receivables = ~£{advance:,.0f} immediate cash.")
                match["notes"].append("Best option if you want to avoid new debt — you're borrowing against money already owed to you.")

        # Funding Circle — 2 year minimum
        elif source["id"] == "funding_circle":
            match["recommended_amount"] = min(int(monthly_burn * 6), 200000)
            match["notes"].append(f"Suggested amount: ~£{match['recommended_amount']:,} (6 months burn).")
            if annual_revenue < 50000:
                match["notes"].append("⚠ Minimum annual revenue of £50,000 required — confirm eligibility.")

        # Iwoca — fast, good for emergencies
        elif source["id"] == "iwoca_flexi_loan":
            match["recommended_amount"] = min(int(monthly_burn * 3), 100000)
            match["notes"].append(f"Suggested amount: ~£{match['recommended_amount']:,} (3 months burn) — fastest option.")
            if risk in ("CRITICAL", "HIGH"):
                match["notes"].append("Recommended for your situation — same-day decision, Xero data pre-fills the application.")

        # GGS — best rates but slower
        elif source["id"] == "growth_guarantee_scheme":
            match["recommended_amount"] = min(int(monthly_burn * 12), 500000)
            match["notes"].append(f"Suggested amount: ~£{match['recommended_amount']:,} (12 months burn).")
            match["notes"].append("Best rates (government-backed) but takes 5–10 days. Apply in parallel with Iwoca if urgent.")

        # Tide — only if runway is very short and amount needed is small
        elif source["id"] == "tide_business_account_overdraft":
            if monthly_burn > 50000:
                match["eligible"] = False
                match["notes"].append("Facility cap (£50,000) likely insufficient for your burn rate.")
            else:
                match["recommended_amount"] = min(int(monthly_burn * 2), 50000)
                match["notes"].append(f"Quick overdraft up to £50,000. Only available if you bank with Tide.")

        if match["eligible"]:
            matched.append(match)

    # Sort: invoice finance first if good receivables, then by speed
    speed_order = {"Same day to 24 hours": 0, "24–48 hours": 1, "Same day (existing Tide customers)": 2, "3–7 working days": 3, "5–10 working days": 4}
    matched.sort(key=lambda m: speed_order.get(m["speed_of_access"], 99))

    return tool_result(
        matched_funding=matched,
        total_options=len(matched),
        risk_level=risk,
        monthly_burn_gbp=monthly_burn,
        audit=f"Matched {len(matched)} funding options for risk level {risk}. Monthly burn: £{monthly_burn:,.0f}.",
    )


PULSE_TOOLS: list[ai.AgentTool] = [
    analyse_cash_runway,
    draft_invoice_chase,
    draft_supplier_deferrals,
    match_funding_options,
]
