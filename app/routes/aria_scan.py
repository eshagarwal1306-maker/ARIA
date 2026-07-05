"""Aria scan route — runs the multi-agent orchestrator with SSE progress stream."""

from __future__ import annotations
import json
from collections.abc import AsyncGenerator

from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel, Field

from app.aria.orchestrator import run_full_scan
from app.aria.scan_cache import get_full_snapshot, cache_age_minutes, invalidate_cache
from app.aria.application_tool import draft_grant_application, precompute_grant_drafts
from app.session_context import bind_request_context, reset_request_context

router = APIRouter(prefix="/api/aria", tags=["aria"])


class ScanRequest(BaseModel):
    connection_id: str
    session_id: str | None = Field(default=None)
    force_refresh: bool = Field(default=False)


class CacheStatusRequest(BaseModel):
    connection_id: str


@router.post("/scan")
async def aria_scan(request: ScanRequest) -> StreamingResponse:
    """
    Runs the full 4-agent scan pipeline and streams SSE progress events.
    Each event is: data: {json}\n\n

    Events:
      {step: "profile"|"entitlements"|"grants"|"cash", status: "running"|"done"|"error", cached: bool, data: {...}}
      {step: "complete", status: "done", data: {profile, entitlements, grants, cash}}
      {step: "cache_hit", status: "done", cached: true, data: {...}}
    """
    chat_token, xero_token = bind_request_context(
        request.session_id or request.connection_id,
        request.connection_id
    )

    async def stream() -> AsyncGenerator[str]:
        try:
            async for event in run_full_scan(request.connection_id, force_refresh=request.force_refresh):
                yield f"data: {json.dumps(event, default=str)}\n\n"
        finally:
            reset_request_context(chat_token, xero_token)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.get("/cache-status")
async def cache_status(connection_id: str):
    """Returns whether a fresh cache exists and how old it is."""
    snapshot = get_full_snapshot(connection_id)
    age = cache_age_minutes(connection_id)
    if not snapshot:
        return {"cached": False, "age_minutes": None, "steps_cached": []}

    steps = []
    for key in ["profile", "entitlements", "grants", "cash"]:
        if snapshot.get(key):
            steps.append(key)

    return {
        "cached": len(steps) > 0,
        "full_cache": len(steps) == 4,
        "age_minutes": age,
        "steps_cached": steps,
        "cached_at": snapshot.get("cached_at"),
    }


@router.delete("/cache")
async def clear_cache(connection_id: str):
    """Invalidates the scan cache for a connection, forcing fresh scan next time."""
    invalidate_cache(connection_id)
    return {"ok": True, "message": "Cache cleared — next scan will fetch fresh data from Xero."}


@router.get("/grant-draft")
async def get_grant_draft(
    grant_id: str = Query(...),
    connection_id: str = Query(...),
):
    """
    Generate a complete pre-filled grant application draft from cached Xero data.
    Zero LLM tokens — pure Python from scan cache.
    """
    bind_request_context(connection_id, connection_id)
    try:
        snapshot = get_full_snapshot(connection_id)
        if snapshot and snapshot.get("grant_drafts", {}).get(grant_id):
            return JSONResponse(snapshot["grant_drafts"][grant_id])
        result_json = await draft_grant_application.fn(
            grant_id=grant_id,
            connection_id=connection_id,
        )
    finally:
        try:
            reset_request_context()
        except Exception:
            pass

    try:
        return JSONResponse(json.loads(result_json))
    except Exception:
        return JSONResponse({"error": str(result_json)}, status_code=500)
