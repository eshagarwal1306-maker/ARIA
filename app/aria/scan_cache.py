"""Scan cache — persists full Xero + analysis snapshots to disk.

Key insight: Xero data doesn't change second-to-second. Caching the full
financial profile for 24h means:
- Subsequent scans in the same day are instant (no API calls)
- Token usage drops ~80% (no re-reading Xero on follow-up questions)
- Consistency: all agents see the same snapshot in one session

Cache structure (per connection_id):
  data/scan_cache/{connection_id}.json
  {
    "connection_id": "...",
    "cached_at": "2026-07-04T18:00:00",
    "profile": { ... },          ← build_financial_profile output
    "entitlements": { ... },     ← run_entitlement_scan output
    "grants": { ... },           ← search_grants_and_funding output
    "cash": { ... },             ← analyse_cash_runway output
    "version": 1
  }
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

_CACHE_DIR = Path("data/scan_cache")
_CACHE_DIR.mkdir(parents=True, exist_ok=True)
_CACHE_TTL_HOURS = 24


def _path(connection_id: str) -> Path:
    safe = connection_id.replace("/", "_").replace(":", "_")
    return _CACHE_DIR / f"{safe}.json"


def load_cache(connection_id: str) -> dict[str, Any] | None:
    """Return the cached scan if it exists and is less than 24h old."""
    p = _path(connection_id)
    if not p.exists():
        return None
    try:
        data = json.loads(p.read_text())
        cached_at = datetime.fromisoformat(data.get("cached_at", "2000-01-01"))
        if datetime.now() - cached_at > timedelta(hours=_CACHE_TTL_HOURS):
            return None  # stale
        return data
    except Exception:
        return None


def save_cache(connection_id: str, update: dict[str, Any]) -> dict[str, Any]:
    """Merge update fields into the cache and write to disk."""
    p = _path(connection_id)
    existing: dict[str, Any] = {}
    if p.exists():
        try:
            existing = json.loads(p.read_text())
        except Exception:
            pass
    existing.update(update)
    existing["connection_id"] = connection_id
    existing["cached_at"] = datetime.now().isoformat()
    existing["version"] = existing.get("version", 1)
    p.write_text(json.dumps(existing, indent=2, default=str))
    return existing


def invalidate_cache(connection_id: str) -> None:
    """Force a fresh scan next time."""
    p = _path(connection_id)
    if p.exists():
        p.unlink()


def cache_age_minutes(connection_id: str) -> int | None:
    """Returns how many minutes old the cache is, or None if no cache."""
    p = _path(connection_id)
    if not p.exists():
        return None
    try:
        data = json.loads(p.read_text())
        cached_at = datetime.fromisoformat(data.get("cached_at", "2000-01-01"))
        delta = datetime.now() - cached_at
        return int(delta.total_seconds() / 60)
    except Exception:
        return None


def get_cached_profile(connection_id: str) -> dict[str, Any] | None:
    cache = load_cache(connection_id)
    return cache.get("profile") if cache else None


def get_full_snapshot(connection_id: str) -> dict[str, Any] | None:
    """Return the complete cached scan result if available."""
    cache = load_cache(connection_id)
    if not cache:
        return None
    if not cache.get("profile"):
        return None
    return cache
