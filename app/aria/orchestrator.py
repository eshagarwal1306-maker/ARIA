"""Multi-agent orchestrator — ZERO LLM TOKENS for the scan pipeline.

Each "agent" is just a direct async Python call to the tool function.
No AI SDK, no model inference, no prompt tokens.

Token usage:
  - Full scan (cold):    0 tokens  (pure Xero API + Python logic)
  - Full scan (cached):  0 tokens  (reads disk, returns JSON)
  - Follow-up question:  ~500-1000 tokens  (Aria chat with cached profile as context)

Architecture:
  run_full_scan()
    ├── step "profile"      → build_financial_profile.fn()      ← pure Xero API
    ├── step "entitlements" → run_entitlement_scan.fn(profile)  ← pure Python rules
    ├── step "grants"       → search_grants_and_funding.fn(profile) ← pure Python filter
    └── step "cash"         → analyse_cash_runway.fn()          ← pure Xero API
"""

from __future__ import annotations

import json
from collections.abc import AsyncGenerator
from typing import Any

from app.aria.scan_cache import (
    cache_age_minutes, get_full_snapshot, invalidate_cache, save_cache,
)
from app.aria.grants_tool import search_grants_and_funding
from app.pulse.tools import analyse_cash_runway
from app.stella.tools import build_financial_profile, run_entitlement_scan


def _call(tool) -> Any:
    """Return the raw async function from an AgentTool wrapper."""
    return tool.fn


async def run_full_scan(
    connection_id: str,
    force_refresh: bool = False,
) -> AsyncGenerator[dict[str, Any]]:
    """
    Runs the full 4-step scan with ZERO LLM token usage.
    Yields SSE-style progress events:
      {"step": str, "status": "running"|"done"|"error", "cached": bool,
       "cache_age_minutes": int|None, "data": dict|None}

    Full cache hit: yields one "cache_hit" event and returns.
    Partial cache: only runs missing steps.
    """
    if force_refresh:
        invalidate_cache(connection_id)

    snapshot = get_full_snapshot(connection_id)
    age = cache_age_minutes(connection_id)

    # ── Full cache hit — instant, 0 tokens, 0 API calls ──────────────────────
    is_complete = (
        snapshot
        and snapshot.get("profile")
        and snapshot.get("entitlements")
        and snapshot.get("grants")
        and snapshot.get("cash")
    )
    if is_complete and not force_refresh:
        yield {
            "step": "cache_hit", "status": "done",
            "cached": True, "cache_age_minutes": age,
            "data": {
                "profile":      snapshot["profile"],
                "entitlements": snapshot["entitlements"],
                "grants":       snapshot["grants"],
                "cash":         snapshot["cash"],
            },
        }
        return

    # ── Step 1: Financial Profile ─────────────────────────────────────────────
    profile_data = snapshot.get("profile") if snapshot else None
    if profile_data and not force_refresh:
        yield {"step": "profile", "status": "done", "cached": True, "cache_age_minutes": age, "data": profile_data}
    else:
        yield {"step": "profile", "status": "running", "cached": False, "cache_age_minutes": None, "data": None}
        try:
            raw: str = await _call(build_financial_profile)()
            profile_data = json.loads(raw)
            save_cache(connection_id, {"profile": profile_data})
            yield {"step": "profile", "status": "done", "cached": False, "cache_age_minutes": 0, "data": profile_data}
        except Exception as e:
            yield {"step": "profile", "status": "error", "cached": False,
                   "cache_age_minutes": None, "data": None, "error": str(e)}
            return

    if not profile_data:
        yield {"step": "profile", "status": "error", "cached": False,
               "cache_age_minutes": None, "data": None, "error": "Empty profile"}
        return

    profile_json = json.dumps(profile_data)

    # ── Step 2: Entitlement Scan ──────────────────────────────────────────────
    entitlement_data = snapshot.get("entitlements") if snapshot else None
    if entitlement_data and not force_refresh:
        yield {"step": "entitlements", "status": "done", "cached": True, "cache_age_minutes": age, "data": entitlement_data}
    else:
        yield {"step": "entitlements", "status": "running", "cached": False, "cache_age_minutes": None, "data": None}
        try:
            raw = await _call(run_entitlement_scan)(financial_profile_json=profile_json)
            entitlement_data = json.loads(raw)
            save_cache(connection_id, {"entitlements": entitlement_data})
            yield {"step": "entitlements", "status": "done", "cached": False, "cache_age_minutes": 0, "data": entitlement_data}
        except Exception as e:
            yield {"step": "entitlements", "status": "error", "cached": False,
                   "cache_age_minutes": None, "data": None, "error": str(e)}

    # ── Step 3: Grant Search ──────────────────────────────────────────────────
    grants_data = snapshot.get("grants") if snapshot else None
    if grants_data and not force_refresh:
        yield {"step": "grants", "status": "done", "cached": True, "cache_age_minutes": age, "data": grants_data}
    else:
        yield {"step": "grants", "status": "running", "cached": False, "cache_age_minutes": None, "data": None}
        try:
            raw = await _call(search_grants_and_funding)(financial_profile_json=profile_json)
            grants_data = json.loads(raw)
            save_cache(connection_id, {"grants": grants_data})
            try:
                drafts = await precompute_grant_drafts(connection_id)
                if drafts:
                    save_cache(connection_id, {"grant_drafts": drafts})
            except Exception:
                pass
            yield {"step": "grants", "status": "done", "cached": False, "cache_age_minutes": 0, "data": grants_data}
        except Exception as e:
            yield {"step": "grants", "status": "error", "cached": False,
                   "cache_age_minutes": None, "data": None, "error": str(e)}

    # ── Step 4: Cash Runway ───────────────────────────────────────────────────
    cash_data = snapshot.get("cash") if snapshot else None
    if cash_data and not force_refresh:
        yield {"step": "cash", "status": "done", "cached": True, "cache_age_minutes": age, "data": cash_data}
    else:
        yield {"step": "cash", "status": "running", "cached": False, "cache_age_minutes": None, "data": None}
        try:
            raw = await _call(analyse_cash_runway)()
            cash_raw = json.loads(raw)
            # analyse_cash_runway wraps result in {"cash_analysis": {...}}
            cash_data = cash_raw.get("cash_analysis", cash_raw)
            save_cache(connection_id, {"cash": cash_data})
            yield {"step": "cash", "status": "done", "cached": False, "cache_age_minutes": 0, "data": cash_data}
        except Exception as e:
            yield {"step": "cash", "status": "error", "cached": False,
                   "cache_age_minutes": None, "data": None, "error": str(e)}

    # ── Complete ──────────────────────────────────────────────────────────────
    yield {
        "step": "complete", "status": "done", "cached": False, "cache_age_minutes": 0,
        "data": {
            "profile":      profile_data,
            "entitlements": entitlement_data,
            "grants":       grants_data,
            "cash":         cash_data,
        },
    }
