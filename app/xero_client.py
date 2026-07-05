from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlencode, urlparse

import httpx
from xero_python.accounting import AccountingApi
from xero_python.api_client import ApiClient
from xero_python.api_client.configuration import Configuration
from xero_python.api_client.oauth2 import OAuth2Token
try:
    from xero_python.payrolluk import PayrollUkApi
    _PAYROLL_UK_AVAILABLE = True
except ImportError:
    _PAYROLL_UK_AVAILABLE = False

try:
    from xero_python.assets import AssetApi
    _ASSETS_AVAILABLE = True
except ImportError:
    _ASSETS_AVAILABLE = False

from app.config import Settings, get_settings
from app.db import (
    db_enabled,
    load_xero_tokens as db_load_tokens,
    save_xero_tokens as db_save_tokens,
)

TOKEN_DIR = Path("data/xero")
TOKEN_DIR.mkdir(parents=True, exist_ok=True)

AUTHORIZE_URL = "https://login.xero.com/identity/connect/authorize"
TOKEN_URL = "https://identity.xero.com/connect/token"
CONNECTIONS_URL = "https://api.xero.com/connections"

# Granular scopes (required for apps created after March 2026).
# Enable the same scopes in developer.xero.com → your app → Configuration.
SCOPES = [
    "openid",
    "profile",
    "email",
    "offline_access",
    "accounting.settings",
    "accounting.contacts",
    "accounting.invoices",
    "accounting.payments",
    "accounting.banktransactions",
    "accounting.attachments",
    "accounting.reports.aged.read",
    "accounting.reports.profitandloss.read",
    # Stella: payroll for Youth Jobs Grant eligibility matching
    "payroll.employees.read",
    # Stella: fixed assets for Capital Allowances (AIA) scan
    "assets.read",
]

# Fields the xero-python OAuth2Token accepts — tenant_id is stored separately.
_SDK_TOKEN_KEYS = frozenset(
    {
        "access_token",
        "refresh_token",
        "expires_in",
        "expires_at",
        "token_type",
        "scope",
        "id_token",
    }
)


def _sdk_token(raw: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in raw.items() if k in _SDK_TOKEN_KEYS}


def _normalize_token(raw: dict[str, Any]) -> dict[str, Any]:
    token = dict(raw)
    if token.get("expires_in") and not token.get("expires_at"):
        token["expires_at"] = time.time() + float(token["expires_in"])
    return token


def _token_path(session_id: str) -> Path:
    safe = session_id.replace("/", "__").replace(":", "_")
    return TOKEN_DIR / f"{safe}.json"


def _file_load_tokens(session_id: str) -> dict[str, Any] | None:
    path = _token_path(session_id)
    if not path.exists():
        return None
    return json.loads(path.read_text())


def _file_save_tokens(session_id: str, tokens: dict[str, Any] | None) -> None:
    path = _token_path(session_id)
    if tokens is None:
        path.unlink(missing_ok=True)
        return
    path.write_text(json.dumps(tokens, indent=2))


def load_tokens(session_id: str) -> dict[str, Any] | None:
    if db_enabled():
        return db_load_tokens(session_id)
    return _file_load_tokens(session_id)


def save_tokens(session_id: str, tokens: dict[str, Any] | None) -> None:
    if db_enabled():
        db_save_tokens(session_id, tokens)
    else:
        _file_save_tokens(session_id, tokens)


def is_connected(connection_id: str) -> bool:
    stored = load_tokens(connection_id)
    return bool(stored and stored.get("access_token") and stored.get("tenant_id"))


def _migrate_scan_cache(from_id: str, to_id: str) -> None:
    """Copy scan results when reusing an existing Xero connection under a new browser id."""
    if from_id == to_id:
        return
    from app.aria.scan_cache import get_full_snapshot, save_cache

    if get_full_snapshot(to_id):
        return
    snap = get_full_snapshot(from_id)
    if not snap:
        return
    for key in ("profile", "entitlements", "grants", "cash", "grant_drafts"):
        if snap.get(key):
            save_cache(to_id, {key: snap[key]})


def migrate_tokens(from_id: str, to_id: str) -> bool:
    """Copy Xero tokens between ids (e.g. legacy chat session → stable connection id)."""
    if not from_id or not to_id or from_id == to_id:
        return is_connected(to_id)
    if is_connected(to_id):
        return True
    source = load_tokens(from_id)
    if not source:
        return False
    save_tokens(to_id, source)
    _migrate_scan_cache(from_id, to_id)
    return True


def resolve_xero_connection(connection_id: str, legacy_ids: list[str] | None = None) -> str:
    """Ensure tokens exist on connection_id, migrating from legacy ids if needed."""
    if is_connected(connection_id):
        return connection_id
    for legacy_id in legacy_ids or []:
        if migrate_tokens(legacy_id, connection_id):
            return connection_id
    if _adopt_recent_connection(connection_id):
        return connection_id
    return connection_id


def _adopt_recent_connection(target_id: str) -> bool:
    """Demo fallback: reuse the latest Xero connection (DB or local token files)."""
    if is_connected(target_id):
        return True

    if db_enabled():
        from app.db import get_conn

        with get_conn() as conn:
            rows = conn.execute(
                """
                SELECT session_id FROM voca_sessions
                WHERE xero_tokens IS NOT NULL
                  AND xero_tokens->>'access_token' IS NOT NULL
                ORDER BY updated_at DESC
                LIMIT 5
                """
            ).fetchall()
        for row in rows:
            source_id = row["session_id"]
            if source_id != target_id and migrate_tokens(source_id, target_id):
                return True

    # File fallback when DATABASE_URL is not set (local hackathon demo)
    token_files = sorted(TOKEN_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    for path in token_files:
        source_id = path.stem
        if source_id != target_id and migrate_tokens(source_id, target_id):
            return True
    return False


def authorization_url(connection_id: str, settings: Settings | None = None) -> str:
    settings = settings or get_settings()
    params = {
        "response_type": "code",
        "client_id": settings.xero_client_id,
        "redirect_uri": settings.xero_redirect_uri,
        "scope": " ".join(SCOPES),
        "state": connection_id,
    }
    return f"{AUTHORIZE_URL}?{urlencode(params)}"


def _exchange_code_for_token(code: str, settings: Settings) -> dict[str, Any]:
    response = httpx.post(
        TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": settings.xero_redirect_uri,
        },
        auth=(settings.xero_client_id, settings.xero_client_secret),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=30.0,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Xero token exchange failed: {response.text}")
    return _normalize_token(response.json())


def _refresh_access_token(token: dict[str, Any], settings: Settings) -> dict[str, Any]:
    response = httpx.post(
        TOKEN_URL,
        data={
            "grant_type": "refresh_token",
            "refresh_token": token["refresh_token"],
        },
        auth=(settings.xero_client_id, settings.xero_client_secret),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=30.0,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Xero token refresh failed: {response.text}")
    refreshed = _normalize_token(response.json())
    return {**token, **refreshed}


def _resolve_tenant_id(access_token: str) -> str:
    response = httpx.get(
        CONNECTIONS_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=30.0,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Failed to fetch Xero connections: {response.text}")
    connections = response.json()
    for connection in connections:
        if connection.get("tenantType") == "ORGANISATION":
            return connection["tenantId"]
    raise RuntimeError("No Xero organisation found after OAuth.")


def exchange_oauth_code(
    callback_url: str,
    connection_id: str,
    settings: Settings | None = None,
) -> dict[str, Any]:
    settings = settings or get_settings()
    query = parse_qs(urlparse(callback_url).query)
    code_list = query.get("code")
    if not code_list:
        raise RuntimeError("OAuth callback missing code parameter.")

    token = _exchange_code_for_token(code_list[0], settings)
    tenant_id = _resolve_tenant_id(token["access_token"])
    tokens = {**token, "tenant_id": tenant_id}
    save_tokens(connection_id, tokens)
    return tokens


def ensure_token(connection_id: str, settings: Settings | None = None) -> dict[str, Any]:
    settings = settings or get_settings()
    token = load_tokens(connection_id)
    if not token or not token.get("access_token"):
        raise RuntimeError(
            f"Xero not connected. Connect at /auth/xero?connection_id={connection_id}"
        )

    expires_at = token.get("expires_at")
    if expires_at and expires_at <= time.time() + 60:
        if not token.get("refresh_token"):
            raise RuntimeError("Xero token expired and no refresh token available.")
        token = _refresh_access_token(token, settings)
        save_tokens(connection_id, token)

    return token


def _api_client_for_session(connection_id: str, settings: Settings) -> ApiClient:
    api_client = ApiClient(
        Configuration(
            oauth2_token=OAuth2Token(
                client_id=settings.xero_client_id,
                client_secret=settings.xero_client_secret,
            ),
        ),
        pool_threads=1,
    )

    @api_client.oauth2_token_getter
    def obtain_token() -> dict[str, Any] | None:
        stored = load_tokens(connection_id)
        return _sdk_token(stored) if stored else None

    @api_client.oauth2_token_saver
    def store_token(token: dict[str, Any]) -> None:
        existing = load_tokens(connection_id) or {}
        save_tokens(connection_id, {**existing, **_sdk_token(token)})

    stored = load_tokens(connection_id)
    if stored:
        api_client.set_oauth2_token(_sdk_token(stored))

    return api_client


def get_accounting_api(
    connection_id: str,
    settings: Settings | None = None,
) -> tuple[AccountingApi, str]:
    settings = settings or get_settings()
    token = ensure_token(connection_id, settings)
    tenant_id = token.get("tenant_id")
    if not tenant_id:
        raise RuntimeError("Missing tenant_id — reconnect Xero.")

    api_client = _api_client_for_session(connection_id, settings)
    return AccountingApi(api_client), tenant_id


def get_payroll_uk_api(
    connection_id: str,
    settings: Settings | None = None,
) -> tuple[Any, str] | None:
    """Return (PayrollUkApi, tenant_id) or None if payroll is unavailable."""
    if not _PAYROLL_UK_AVAILABLE:
        return None
    settings = settings or get_settings()
    try:
        token = ensure_token(connection_id, settings)
        tenant_id = token.get("tenant_id")
        if not tenant_id:
            return None
        api_client = _api_client_for_session(connection_id, settings)
        return PayrollUkApi(api_client), tenant_id
    except Exception:
        return None


def get_asset_api(
    connection_id: str,
    settings: Settings | None = None,
) -> tuple[Any, str] | None:
    """Return (AssetApi, tenant_id) or None if assets module is unavailable."""
    if not _ASSETS_AVAILABLE:
        return None
    settings = settings or get_settings()
    try:
        token = ensure_token(connection_id, settings)
        tenant_id = token.get("tenant_id")
        if not tenant_id:
            return None
        api_client = _api_client_for_session(connection_id, settings)
        return AssetApi(api_client), tenant_id
    except Exception:
        return None
