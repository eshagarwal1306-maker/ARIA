# Aria — Financial Intelligence Platform
### Xero Encode Hackathon · Bounty 03: Cash Flow Accelerator
**Built by:** Eshita Agarwal · **Date:** July 2026

---

## TL;DR

Aria is a forensic AI CFO for small businesses on Xero. It runs a zero-LLM-token 4-step scan against live Xero data, surfaces every pound of unclaimed entitlements and matched grants, and gives the business owner a clear action plan — broken down into "money you can claim right now" vs "money you can apply for." It also lets an AI agent literally open a grant application form and fill it out using your Xero data, with a live browser you can watch and verify before submitting.

---

## What Exists Right Now (Fully Built)

### Backend — Python / FastAPI (`app/`)

| File | What it does |
|---|---|
| `app/main.py` | FastAPI app, mounts all routers, health check |
| `app/xero_client.py` | Xero OAuth2 client using `xero-python` v14; per-session token storage |
| `app/config.py` | Env var loading, Anthropic/Xero credential wiring |
| `app/session.py` + `session_context.py` | File-based session store; per-connection-ID state |
| `app/db.py` | Neon/Postgres stub (currently file-based fallback) |

**Aria core (`app/aria/`)**

| File | What it does |
|---|---|
| `agent.py` | Aria system prompt + tool registry; combines all sub-tools |
| `orchestrator.py` | Token-free 4-step scan pipeline: calls each tool function directly (0 LLM tokens), returns SSE events with per-step progress |
| `scan_cache.py` | Local JSON cache of full scan snapshots; invalidates after 30 min |
| `grants_tool.py` | 15+ grants across UK, EU, Global pools; eligibility matching against Xero profile (revenue, org type, country, employees) |
| `application_tool.py` | `draft_grant_application` — reads scan cache, pre-fills every application section from Xero data, generates eligibility evidence, checklist, confidence score |
| `write_tools.py` | `add_invoice_chase_note` (writes back to Xero invoice history), `draft_statutory_demand_letter` (legally formatted demand letter) |

**Stella core (`app/stella/`)**

| File | What it does |
|---|---|
| `tools.py` | `build_financial_profile` (reads P&L, invoices, assets, payroll), `run_entitlement_scan` (matches against entitlements KB), `analyse_cash_runway` (bank position, AR schedule, bills, runway days) |
| `agent.py` | Stella system prompt (money recovery specialist) |
| `entitlements.json` | Knowledge base: 7 entitlements — Late Payment Interest, SSBR 2026, Employment Allowance, VAT Flat Rate check, Overpaid PAYE recovery, Business Rates Appeal, Capital Allowances |

**Other modules**

| File | What it does |
|---|---|
| `app/pulse/` | Standalone cash flow analysis agent (now merged into Aria scan) |
| `app/agent/` | Original Voca Xero query agent (legacy, still mounted) |
| `app/voice_agent.py` + `voice_sessions.py` | ElevenLabs phone agent integration |
| `app/routes/aria_scan.py` | `/api/aria/scan` (SSE pipeline), `/api/aria/grant-draft` (draft endpoint) |
| `app/routes/aria.py` | `/api/aria/chat` (streaming LLM chat with tools) |
| `app/routes/xero_auth.py` | OAuth connect/callback/status |

---

### Frontend — Next.js 15 / React / Tailwind (`web/`)

**Pages**

| Route | What it is |
|---|---|
| `/aria` | Main Aria dashboard (primary product) |
| `/stella` | Legacy Stella chat UI |
| `/pulse` | Legacy Pulse chat UI |
| `/` | Root landing / redirect |

**Aria components (`web/components/aria/`)**

| Component | What it does |
|---|---|
| `aria-chat.tsx` | Main dashboard: scan orchestration, BigReveal animation, tabbed layout (Overview / Grants / Entitlements / Cash), all card rendering, chat sidebar |
| `grant-journey-panel.tsx` | Full-screen grant application tracker: Eligibility / How to apply / AI draft tabs, progress tracker (Not started → Submitted → Decision), editable pre-filled sections with copy buttons |
| `ai-apply-panel.tsx` | "Apply with AI" modal: confirms intent, calls Firecrawl `/interact`, embeds live browser iframe so user watches AI fill the form |
| `claim-how-to.tsx` | "How to Claim" modal: plain-English step-by-step guide per entitlement category, no chat message sent, copy-per-step, direct GOV.UK links |
| `money-pie-chart.tsx` | Recharts pie chart of money breakdown |
| `money-bar-chart.tsx` | Recharts bar chart of cash position |
| `charts.tsx` | Combined charts strip (pie + bar side by side) |

**API routes (`web/app/api/`)**

| Route | What it does |
|---|---|
| `aria/scan` | Proxies SSE stream from Python backend |
| `aria/chat` | Proxies streaming LLM chat |
| `aria/grant-draft` | Calls `draft_grant_application` tool directly (no LLM) |
| `aria/ai-apply` | Starts Firecrawl scrape + interact session; returns `scrapeId` + `liveViewUrl` |
| `xero/connect` + `xero/status` | OAuth connect flow and connection check |

---

### UI/UX Features Built

- **BigReveal animation** — full-screen dramatic reveal after scan, two counters counting up simultaneously: "Yours to claim" (green, entitlements) and "Available to apply for" (purple, grants). Separate. Clear.
- **ScanOverlay** — 4-step progress screen while scanning (Reading Xero → HMRC scan → Grant search → Cash analysis), with progress bar, 0-token badge
- **Split summary banner** — two large cards on the dashboard: claim total vs apply total, plus an amber AR chase row
- **Tabbed dashboard** — Overview / Grants / Entitlements / Cash Defence tabs with counts
- **Card sizing** — `rounded-2xl`, bigger amounts (`text-3xl font-extrabold` in category colour), readable `text-sm` descriptions
- **How to Claim modal** — step-by-step visual guide, opens on button click, never sends a chat message
- **Apply with AI modal** — Firecrawl browser embed, confirmation flow, eligibility proof, live iframe, review-before-submit guardrail
- **Grant Journey Panel** — nearly full-screen, 3 tabs (Eligibility / How to Apply / AI Draft), progress tracker, copy buttons, "Let Aria write this" per missing section
- **Chat sidebar** — narrow right panel, quick action chips, stop button, Aria persona

---

## Architecture Overview

```
Browser (Next.js)
  │
  ├─ /api/aria/scan ──SSE──► Python orchestrator
  │                              ├─ build_financial_profile  (Xero API, 0 tokens)
  │                              ├─ run_entitlement_scan     (rules engine, 0 tokens)
  │                              ├─ search_grants_and_funding (matcher, 0 tokens)
  │                              └─ analyse_cash_runway      (Xero API, 0 tokens)
  │
  ├─ /api/aria/chat ──stream──► Claude claude-sonnet-4-6 + tools
  │                              └─ Xero write tools (invoice notes, letters)
  │
  ├─ /api/aria/grant-draft ──► application_tool.py (reads scan_cache)
  │
  └─ /api/aria/ai-apply ──────► Firecrawl /v2/scrape + /v2/interact
                                  └─ Returns liveViewUrl (embedded iframe)
```

**Key architectural decisions:**
- The scan pipeline uses **0 LLM tokens** — each tool function is called directly in Python. LLM only runs when user asks a follow-up in chat.
- Scan results are **cached locally** (`data/scan_cache/`) so re-opening the dashboard is instant.
- Xero data flows in one direction during scan (read-only); write actions (`add_invoice_chase_note`) only execute when the LLM is explicitly asked.
- Grant matching is **purely rule-based** — revenue, org type, country, employee count — no hallucinated eligibility.

---

## Tech Stack

| Layer | Tech |
|---|---|
| Backend | Python 3.12, FastAPI, uvicorn, xero-python v14 |
| AI | Anthropic Claude claude-sonnet-4-6 via Vercel AI SDK (`ai` npm package) |
| Frontend | Next.js 15, React, Tailwind CSS, Recharts |
| Browser automation | Firecrawl `/v2/interact` (AI Apply feature) |
| Voice | ElevenLabs phone agent + Twilio webhooks |
| Auth | Xero OAuth2 Custom Connection |
| Storage | Local JSON files (sessions, scan cache, entitlements KB) |

---

## Environment Variables Required

```bash
# Core
XERO_CLIENT_ID=
XERO_CLIENT_SECRET=
XERO_REDIRECT_URI=http://localhost:8000/auth/xero/callback
ANTHROPIC_API_KEY=

# Frontend (web/.env.local)
NEXT_PUBLIC_API_URL=http://localhost:8000

# AI Apply (optional — enables the Apply with AI button)
FIRECRAWL_API_KEY=fc-...

# Voice (optional)
ELEVENLABS_API_KEY=
ELEVENLABS_AGENT_ID=
```

---

## How to Run

```bash
# Backend
cd XeroEncodeHack
python -m venv .venv312 && source .venv312/bin/activate
pip install -r requirements.txt
.venv312/bin/uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd web
npm install
npm run dev   # runs on localhost:3000
```

Then open `http://localhost:3000/aria`, click "Connect Xero", authorise with demo company, and Aria auto-scans.

---

## Gaps & Known Issues

### Data Gaps
- **Payroll data** — Xero payroll scope (`payroll.employees.read`) returns 403 on the demo company. Employment Allowance check falls back to org type heuristic. Fix: add `payroll.employees.read` scope to the Xero app configuration.
- **Supplier audit** — `AccountingApi.get_invoices()` with `from_date` param throws in xero-python v14. Supplier overcharge detection is currently skipped. Fix: switch to `get_invoices(statuses=["AUTHORISED"], page=1)` pagination approach.
- **Capital Allowances** — AIA qualifying spend detection works but `likely_qualifies_for_aia` is hardcoded `false` for assets without a recognised type string from Xero. Fix: map Xero asset type codes to AIA-eligible categories.
- **Rateable value** — Business Rates Appeal requires rateable value from the Valuation Office Agency — not in Xero. Currently surfaced as informational only.

### Feature Gaps
- **Firecrawl AI Apply — real form filling** — the `/ai-apply` route starts a Firecrawl interact session but the prompt-based form filling depends on Firecrawl's AI accuracy on GOV.UK forms. Real-world reliability varies by portal. The iframe live view works correctly.
- **Grant journey persistence** — application status (Not started / In progress / Submitted) is stored in `localStorage` only. Closing the browser loses it. Fix: persist to backend session store.
- **Email / document export** — demand letters and grant draft sections are editable in the UI but there's no "send via email" or "export to PDF" button. Fix: add `jsPDF` export and a `/api/aria/send-email` route via Resend/Sendgrid.
- **Supplier overcharge detection** — blocked by the Xero API bug above. When fixed, this should compare recurring bill amounts over time and flag anomalies.
- **Multi-company** — Xero supports multiple tenants per OAuth token but the app assumes one active tenant. Fix: add tenant selector in the connect flow.
- **Real-time grant updates** — the grant knowledge base (`grants_tool.py`) is hardcoded. It should pull from a live data source (Firecrawl agent scraping GOV.UK, Innovate UK, etc.) on a cron schedule.
- **ElevenLabs voice** — wired but not demoed in the Aria UI. The phone agent (`/voice/*`) routes exist but the Aria dashboard has no voice trigger button.
- **Business Rates Appeal entitlement** — added to `entitlements.json` but the eligibility logic in `tools.py` is a stub (returns eligible=true without real rateable value check).

### UX Gaps
- **Mobile layout** — the chat sidebar is hidden on mobile (`hidden sm:flex`). The dashboard tabs work on mobile but the two-column banner can be tight on very small screens.
- **Empty state after scan** — if all entitlements return £0 (e.g. a very new company), the dashboard shows nothing useful. Should show "here's what Aria looked for and why you don't qualify yet."
- **Grant journey on mobile** — the panel is full-height on mobile which is fine, but the tab labels truncate. Needs responsive tab labels.
- **Chart tooltips** — Recharts tooltips clip at the right edge of the panel on narrow viewports.

### Security / Production Gaps
- Sessions and scan cache are stored as local JSON files — fine for a hackathon, not for production. Fix: migrate to Postgres (Neon is already wired in `db.py`).
- No rate limiting on the scan endpoint — a user could spam scans. Fix: add a 30-second cooldown enforced server-side.
- The Firecrawl AI Apply iframe embeds a third-party live view URL — CSP headers need to whitelist Firecrawl's domain.

---

## Future Scope (Priority Order)

### P0 — Would win the hackathon
1. **Live grant database via Firecrawl agent** — cron job runs `firecrawl.agent(prompt="Find all UK SMB grants open for applications in July 2026")` and writes to a `grants_live.json`. Aria's scan then matches against live data, not a hardcoded list.
2. **Real Firecrawl form completion** — test AI Apply on 3 real GOV.UK grant portals (Innovate UK, Growth Hub, Business Finance Guide) and fine-tune the prompt for each. Show confidence score of what was filled vs what needs manual input.
3. **Export demand letters as PDF + send** — statutory demand letters generated by `draft_statutory_demand_letter` should be one-click exportable as a properly formatted PDF with the company letterhead.

### P1 — Strong product features
4. **Xero write-back for grant tracking** — use `create_account`, `create_tracking_category` to tag grant applications as a tracking category in Xero so the business can see grant income when it arrives.
5. **Accountant-mode summary report** — one-click PDF of everything Aria found, formatted for sharing with an accountant. "Here is what Aria found for your year-end review."
6. **Push notifications** — if a new grant opens that matches the company's profile, push a browser notification or email.
7. **Multi-tenant / team** — support Xero Practice Manager so accountants can run Aria across multiple client companies from one login.

### P2 — Platform plays
8. **Sector-specific entitlement modules** — hospitality (food waste grants), tech (Innovate UK KTP), manufacturing (Made Smarter). Pluggable modules loaded based on `tracking_categories` in Xero.
9. **Automated recurring scan** — schedule Aria to scan every Monday and email a "£X new money found this week" summary.
10. **Integration with Companies House** — pull SIC code, incorporation date, director count to improve grant eligibility matching without asking the user.
11. **HMRC API integration** — with user permission, pull VAT returns and PAYE submissions directly from HMRC to validate flat rate savings and overpayment calculations precisely.

---

## Files Reference Map

```
XeroEncodeHack/
├── app/
│   ├── aria/
│   │   ├── agent.py              ← Aria LLM agent + tool registry
│   │   ├── orchestrator.py       ← Zero-token 4-step scan pipeline (SSE)
│   │   ├── scan_cache.py         ← Local JSON snapshot cache
│   │   ├── grants_tool.py        ← Grant matching engine (15+ grants)
│   │   ├── application_tool.py   ← Grant draft pre-filler
│   │   └── write_tools.py        ← Xero write actions (chase notes, letters)
│   ├── stella/
│   │   ├── tools.py              ← Financial profile + entitlement scan + cash
│   │   ├── agent.py              ← Stella system prompt
│   │   └── entitlements.json     ← Entitlements knowledge base (7 items)
│   ├── pulse/                    ← Cash flow agent (merged into Aria)
│   ├── routes/
│   │   ├── aria_scan.py          ← /api/aria/scan (SSE) + /grant-draft
│   │   ├── aria.py               ← /api/aria/chat (streaming)
│   │   └── xero_auth.py          ← OAuth flow
│   ├── xero_client.py            ← Xero SDK wrapper
│   └── main.py                   ← FastAPI app
├── web/
│   ├── app/
│   │   ├── aria/page.tsx         ← /aria route
│   │   └── api/aria/
│   │       ├── scan/             ← SSE proxy
│   │       ├── chat/             ← LLM proxy
│   │       ├── grant-draft/      ← Draft endpoint
│   │       └── ai-apply/         ← Firecrawl AI Apply
│   └── components/aria/
│       ├── aria-chat.tsx         ← Main dashboard component (1200+ lines)
│       ├── grant-journey-panel.tsx ← Grant application tracker
│       ├── ai-apply-panel.tsx    ← Firecrawl live browser modal
│       ├── claim-how-to.tsx      ← Step-by-step claim guide modal
│       ├── money-pie-chart.tsx   ← Recharts pie
│       └── money-bar-chart.tsx   ← Recharts bar
├── .env.example                  ← All required env vars documented
├── requirements.txt              ← Python deps
└── ARIA_PROJECT_BRIEF.md         ← This file
```

---

*Last updated: July 4, 2026*
