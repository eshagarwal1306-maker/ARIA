# ✦ Aria

**Your forensic AI CFO for Xero.** Connect once — Aria reads your books, finds money you're owed or missing, and can literally apply for grants on GOV.UK while you watch.

> Built for **Xero Encode Hackathon 2026** · Cash Flow Accelerator (Bounty 03)  
> *Most UK SMBs leave £10k–£50k on the table every year. Aria finds it in under 30 seconds.*

---

## 🎯 What is Aria?

**In plain English:** Aria plugs into your Xero account, runs a full financial investigation, and tells you exactly where money is hiding — HMRC entitlements you never claimed, grants you qualify for, overdue invoice interest you're legally owed, and how many days of cash you have left. Then it goes further: **Apply with AI** opens the real GOV.UK page in a live browser, pre-fills the form from your Xero data, and hands your accountant a checklist of what only they can file.

**For engineers:** Aria is a **dual-mode financial intelligence platform** — a **zero-LLM-token scan pipeline** (pure Python + Xero API + rules engine) for instant dashboard hydration, plus an **agentic apply layer** (Firecrawl `/v2/interact` + Claude) for guided grant applications with human-in-the-loop verification.

**Not another chatbot.** The dashboard *is* the product. Chat is optional. The scan is the hook. Apply with AI is the wow.

---

## ⚡ Why it hits different

| | Traditional grant finders | Aria |
|---|---|---|
| Data source | Manual forms / stale databases | **Live Xero API** (P&L, AR, AP, assets, org profile) |
| Scan cost | N/A or expensive LLM calls | **0 LLM tokens** — direct Python tool calls |
| Eligibility | Generic advice | **Rule-matched** against revenue, org type, country, headcount |
| Application | "Here's a link, good luck" | **Agent opens GOV.UK, fills fields, you watch & approve** |
| Cash position | Separate tool | **Runway, burn rate, receivables chase** in the same scan |
| Speed | Minutes to hours | **Cached scan loads instantly**; fresh scan ~3s on Demo Company |

---

## 🧠 The 4-step scan (0 tokens)

Aria's orchestrator calls each tool **directly** — no model in the loop for the scan itself.

```
┌─────────────┐    ┌──────────────────┐    ┌─────────────┐    ┌──────────────┐
│  1. Profile │ →  │ 2. Entitlements  │ →  │  3. Grants  │ →  │  4. Cash     │
│  Xero API   │    │ Rules engine     │    │ Matcher     │    │  Xero API    │
└─────────────┘    └──────────────────┘    └─────────────┘    └──────────────┘
```

| Step | What it pulls | Source |
|------|---------------|--------|
| **Profile** | Org name, revenue, expenses, overdue invoices, fixed assets, tracking categories | Xero Accounting API |
| **Entitlements** | Late payment interest, Employment Allowance, R&D credits, capital allowances, VAT flat rate, business rates | Python rules on profile |
| **Grants** | Innovate UK, HMRC reliefs, BBB loans, SEIS/EIS, GOV.UK Find a Grant pool | Curated DB + eligibility matcher |
| **Cash** | Bank balances, payables schedule, receivables, burn rate, runway days, risk level | Xero Accounting API |

Results stream over **SSE** with per-step progress. Full snapshots cache to disk — reopening `/aria` is instant.

---

## 🤖 Apply with AI

The feature judges ask for and users remember.

1. Pick a grant or entitlement on the dashboard  
2. **Apply with AI** boots a Firecrawl browser session on the official GOV.UK page  
3. An agent navigates to *How to claim*, highlights the pathway, pre-fills draft fields from your Xero scan  
4. Staged reveal: site spotlight → finished badge → accountant checklist sidebar  
5. Close the panel — an **indigo summary card** lands on the grant with AI pre-fill, relief estimates, and next steps  

Every field traceable to Xero. Every submission still yours to approve. No black-box auto-submit.

---

## 🖥️ Dashboard

| Tab | What you see |
|-----|--------------|
| **Overview** | Big reveal counters — *money to claim* vs *money to apply for* · action queue · apply session banner |
| **Entitlements** | HMRC statutory rights matched to your books (interest on overdue invoices, NI allowance, AIA, R&D…) |
| **Grants** | UK/EU programmes grouped by quick wins vs competitive · near-miss section with blockers explained |
| **Cash Defence** | Runway days, risk level, payables/receivables charts, recommended actions |

Plus: **Grant Journey** panel · **How to Claim** step guides · **Rescan** from live Xero · **Xero live** connection badge

---

## 🏗 Architecture

```mermaid
flowchart LR
  subgraph Browser["Next.js 16 · /aria"]
    UI[Dashboard + Apply Panel]
    API[API Routes]
  end

  subgraph Backend["FastAPI · Python 3.12"]
    ORCH[Scan Orchestrator]
    TOOLS[Stella Tools + Grants Matcher]
    CACHE[(scan_cache JSON)]
    DRAFT[application_tool]
  end

  subgraph External
    XERO[(Xero API)]
    FC[Firecrawl Agent]
    CLAUDE[Claude Sonnet 4.6]
  end

  UI --> API
  API -->|SSE /api/aria/scan| ORCH
  ORCH --> TOOLS
  TOOLS --> XERO
  ORCH --> CACHE
  API -->|/api/aria/ai-apply| FC
  API -->|/api/aria/chat| CLAUDE
  DRAFT --> CACHE
```

**Design choices worth stealing:**
- **Scan = deterministic.** LLM only on follow-up chat or apply agent — predictable cost, predictable demos.
- **Single source of truth.** `scan_cache/{connection_id}.json` feeds dashboard, drafts, and Apply with AI.
- **Token adoption.** Browser `connection_id` migrates Xero tokens + cache from prior sessions — reconnect just works.
- **Write guardrails.** Xero mutations (invoice chase notes, demand letters) require explicit LLM tool approval.

---

## 🛠 Tech stack

| Layer | Technology |
|-------|------------|
| Backend | Python 3.12 · FastAPI · uvicorn · `xero-python` |
| AI (chat + apply) | Anthropic Claude Sonnet 4.6 · Vercel AI SDK (`ai` + `@ai-sdk/react`) |
| Frontend | Next.js 16 · React 19 · Tailwind CSS 4 · Recharts · Lucide |
| Browser automation | Firecrawl `/v2/scrape` + `/v2/interact` |
| Auth | Xero OAuth2 (per-connection token files) |
| Storage | Local JSON (sessions, scan cache, entitlements KB) · Postgres-ready |
| Voice (optional) | ElevenLabs + Twilio webhooks |

---

## 🚀 Quick start

### Prerequisites

- Python **3.12+**
- Node **20+**
- [Xero developer app](https://developer.xero.com/app/manage) (OAuth2, Demo Company)
- [Anthropic API key](https://console.anthropic.com) (chat / optional)
- [Firecrawl API key](https://firecrawl.dev) (Apply with AI — optional but recommended for demos)

### 1. Clone & configure

```bash
git clone https://github.com/eshagarwal1306-maker/ARIA.git
cd ARIA

python3.12 -m venv .venv312
source .venv312/bin/activate   # Windows: .venv312\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Fill in XERO_CLIENT_ID, XERO_CLIENT_SECRET, ANTHROPIC_API_KEY
```

**Xero app scopes:** `accounting.settings` · `accounting.contacts` · `accounting.transactions` · `accounting.reports.read` · `offline_access`  
*(Add `payroll.employees.read` for full Employment Allowance headcount — gracefully skipped if missing)*

**Redirect URI:** `http://localhost:8000/auth/xero/callback`

### 2. Start the backend ⚠️ required

```bash
.venv312/bin/uvicorn app.main:app --reload --port 8000
# Health: http://localhost:8000/health
# Docs:   http://localhost:8000/docs
```

### 3. Start the frontend

```bash
cd web
cp .env.local.example .env.local   # or create with BACKEND_URL=http://localhost:8000
npm install
npm run dev
# → http://localhost:3000/aria
```

### 4. Connect & scan

1. Open **http://localhost:3000/aria**
2. Click **Connect Xero** → authorize Demo Company (UK)
3. Watch the 4-step scan populate the dashboard
4. Try **Apply with AI** on Creative Industries Tax Relief or Employment Allowance

> **Both servers must run.** The frontend proxies to Python on `:8000`. If the dashboard is empty, start the backend and hard-refresh.

---

## 🔑 Environment variables

<details>
<summary><strong>Backend (<code>.env</code>)</strong></summary>

| Variable | Required | Purpose |
|----------|----------|---------|
| `XERO_CLIENT_ID` | ✅ | Xero OAuth app |
| `XERO_CLIENT_SECRET` | ✅ | Xero OAuth app |
| `XERO_REDIRECT_URI` | ✅ | `http://localhost:8000/auth/xero/callback` |
| `ANTHROPIC_API_KEY` | ✅ | Aria chat + agent reasoning |
| `FIRECRAWL_API_KEY` | Apply with AI | Live GOV.UK browser sessions |
| `DATABASE_URL` | Optional | Postgres (defaults to file storage) |
| `ELEVENLABS_*` | Optional | Phone voice agent |

</details>

<details>
<summary><strong>Frontend (<code>web/.env.local</code>)</strong></summary>

| Variable | Purpose |
|----------|---------|
| `BACKEND_URL=http://localhost:8000` | Python API proxy target |
| `FIRECRAWL_API_KEY` | Same key for `/api/aria/ai-apply` |
| `NEXT_PUBLIC_DEMO_FAST_APPLY=true` | Faster demo presets (optional) |

</details>

---

## 📁 Project structure

```
ARIA/
├── app/
│   ├── aria/           # Orchestrator, scan cache, grants matcher, application drafts
│   ├── stella/         # Financial profile + entitlements KB + rules engine
│   ├── pulse/          # Cash runway analysis (merged into Aria scan)
│   ├── routes/         # FastAPI routers (scan, chat, xero auth, voice)
│   └── xero_client.py  # OAuth, token migration, Accounting API client
├── web/
│   ├── app/aria/       # Next.js page
│   ├── app/api/        # Proxy routes (scan SSE, ai-apply, xero)
│   └── components/aria/# Dashboard, Apply panel, insights cards, charts
├── data/
│   └── scan_cache/     # Per-connection scan snapshots (gitignored tokens in data/xero/)
└── ARIA_PROJECT_BRIEF.md  # Full internal spec
```

---

## 🎬 Demo script (2 minutes)

1. **Connect Xero** → lands on `/aria` with Demo Company (UK)  
2. **Big reveal** — green entitlements total + purple grants total animate in  
3. **Entitlements tab** → Late Payment Interest with 7 overdue invoices from live Xero AR  
4. **Grants tab** → Creative Industries Tax Relief → **Apply with AI**  
5. Watch Firecrawl agent on GOV.UK → staged reveal → close → indigo summary on card  
6. **Cash tab** → CRITICAL runway · receivables finance recommendation  

---

## 🏆 Hackathon alignment

- **Bounty 03 — Cash Flow Accelerator:** runway analysis, receivables chase, statutory interest recovery, grant discovery tied to real cash impact  
- **Xero API depth:** P&L, invoices, fixed assets, bank accounts, org settings — not a mock  
- **Agentic UX:** Apply with AI is a genuine agent loop with live browser verification  
- **Production-minded:** SSE streaming, scan caching, OAuth token migration, backend-offline UX, write approval hooks  

---

## 👤 Author

**Eshita Agarwal** · Xero Encode Hackathon 2026

---

## 📄 License

Hackathon project — see repository for usage terms.

---

<p align="center">
  <strong>Connect Xero. Find the money. Apply with AI.</strong><br/>
  <sub>⭐ Star the repo if Aria saved you a grant search rabbit hole</sub>
</p>
