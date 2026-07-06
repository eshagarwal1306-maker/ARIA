# ARIA — Final handoff & replication guide
### Xero Encode Hackathon 2026 · Cash Flow Accelerator (Bounty 03)
**Author:** Eshita Agarwal · **Last updated:** July 2026

Everything you need to replicate the intro deck, run the demo, submit to Encode, and record the pitch — in one place.

---

## What ARIA is (one paragraph)

**ARIA** (Autonomous Recovery & Intelligence Agent) is a forensic AI CFO layer on Xero. It runs a **zero-LLM-token** 4-step scan (Profile → Entitlements → Grants → Cash) against live books, surfaces money to **claim today** vs money to **apply for**, ranks **urgent actions**, and can **Apply with AI** on real GOV.UK pages with fields traced to Xero. For most SMBs, the accountant **is** the CFO — ARIA gives them one dashboard to recover trapped cash, not just file numbers.

---

## Why it’s revolutionary

| Today | ARIA |
|-------|------|
| Bookkeeping = record & reconcile | **Recovery** from live Xero |
| Grant finders = static DB + manual forms | **Rule-matched** grants + **GOV.UK Apply Agent** |
| “AI CFO” = expensive LLM guessing | **0 tokens on scan** — Python + Xero API |
| AR / tax / grants / cash = separate tools | **One dashboard** — claim · apply · cashflow |
| Reports without action | **Urgent queue** — chase, claim, apply, mark done |

Accountants at **Encode** reviewed it — positive feedback: doesn’t replace them; gives actionable recovery insights.

---

## Full user flow (production)

```
/aria load → resetAriaDemoSession() → intro (7 slides)
  → Enter ARIA → Xero auth gate (cosmetic)
  → Demo connect flow (Demo Company UK)
  → Full scan (SSE) → Big Reveal
  → Dashboard (Overview / Grants / Entitlements / Cash)
  → Apply with AI (optional)
```

**Servers required:** Backend `:8000` (FastAPI) + Frontend `:3000` (Next.js).

---

## Intro slide deck — replicate this exactly

**Component:** `web/components/aria/aria-intro.tsx`  
**Stats config:** `web/lib/problem-reveal-stats.ts`, `web/lib/global-problem-stats.ts`, `web/lib/uk-demo-stats.ts`  
**Count-up UI:** `web/components/aria/problem-stat-reveal.tsx` (BigReveal-style, one stat at a time)  
**Typewriter:** `web/components/aria/typewriter-sequence.tsx`  
**Branding:** `web/lib/aria-brand.ts`

### Visual system

- Background: `#050506` + `aria-intro-bg` CSS glow class
- Typography: `clamp()` for responsive giant headlines — `font-black`, tight tracking
- Colours: red (problem), emerald (money yours), violet (ARIA), blue (UK)
- Navigation: swipe left/right (50px threshold), dot pager, Back / Next, Skip intro header link
- Slide 1 blocks Next until typewriter completes (`typewriterDone`)

### The 7 slides (copy + behaviour)

| # | ID | Label | What shows | Advance rule |
|---|-----|-------|------------|--------------|
| 0 | `hook` | The problem | **“Money that's already yours is trapped.”** Sub: invoices unpaid, entitlements unclaimed, grants undiscovered. Cash never arrived. | Swipe / Next |
| 1 | `story` | Story | Typewriter lines from `PROBLEM_TYPEWRITER_LINES` (see below). Ends: “Next: the verified numbers — counting up from zero.” | **Wait for typewriter** |
| 2 | `global` | Global | `ProblemStatReveal` — global count-ups one at a time, then finale | Let animations finish (~15s) or Next |
| 3 | `uk` | UK | Same component, UK stats + UK finale | Let animations finish or Next |
| 4 | `agents` | ARIA | AriaPersona + “Meet ARIA” + 5 agent cards from `ARIA_AGENTS` | Next |
| 5 | `how` | How | 4 steps: Connect → Scan → Reveal → Apply. “0 LLM tokens on scan” | Next |
| 6 | `launch` | Start | “Let's find what you're owed.” **Enter ARIA** button | `markAriaIntroComplete()` → `onComplete()` |

### Slide 1 — typewriter lines (exact copy)

```
Every day, millions of invoices go unpaid.
Billions sit locked in receivables — not in your bank account.
HMRC entitlements go unclaimed. Grants go undiscovered.
Cash runway shrinks while you're still owed money.
Small businesses don't fail from lack of revenue.
They fail from money that's already theirs — just trapped.
```

### Slide 2 — global stats (count-up order)

| Display | Label | Source | Colour | Duration |
|---------|-------|--------|--------|----------|
| **$1T+** | written off globally. Every year. | ICC / Oxera (2025) | `#f87171` | 2600ms |
| **€10.5T** | sitting in European receivables. | Intrum EPR 2024 | `#fb923c` | 2600ms |
| **£26B** | owed in the UK. Right now. | UK DBT / SBC (2025) | `#60a5fa` | 2200ms |
| **400M+** | MSMEs worldwide. | World Bank / IFC | `#ffffff` | 2400ms |

**Finale headline:** “Trillions locked up. Hundreds of millions of businesses affected.”  
**Finale body:** “ARIA exists to recover what's already yours — starting on Xero.”

### Slide 3 — UK stats (count-up order)

| Display | Label | Source | Colour |
|---------|-------|--------|--------|
| **£26B** | owed in late B2B payments (UK, right now) | UK DBT / SBC (2025) | `#60a5fa` |
| **49%** | of UK SME invoices paid late (last 12 months) | FreeAgent (2024) | `#fbbf24` |
| **38/day** | UK businesses close from late payment | UK DBT / SBC (2025) | `#f87171` |
| **82%** | of failures involve cash flow (not revenue) | UK SME research | `#a78bfa` |

**UK finale headline:** “Demo Company (UK) is sitting in this exact crisis.”  
**UK finale body:** “ARIA connects to Xero, scans live books, and surfaces every pound you're owed and every grant you can apply for — in seconds.”

### Slide 4 — agents (from `ARIA_AGENTS`)

| Agent | Role | What it does |
|-------|------|-------------|
| **ARIA** | Orchestrator | Zero-token scan pipeline, routes specialists |
| **Profile Agent** | Xero Reader | P&L, invoices, assets, org profile |
| **Entitlements Agent** | HMRC Specialist | Late payment interest, NI allowance, R&D, AIA |
| **Grants Agent** | Funding Scout | 10+ UK/EU programmes vs revenue/headcount |
| **Cash Agent** | Runway Analyst | Burn, runway days, chase priorities |
| **Apply Agent** | GOV.UK Navigator | Opens official pages, pre-fills from Xero |

### Slide 5 — four steps

1. **Connect Xero** — Read-only OAuth — live books in seconds  
2. **Orchestrated scan** — Profile → Entitlements → Grants → Cash  
3. **Big reveal dashboard** — Same count-up drama as intro  
4. **Apply with AI** — Agent on GOV.UK — watch, approve, submit  

### Replaying intro every visit

`web/app/aria/page.tsx` calls `resetAriaDemoSession()` on mount, which clears `aria_intro_v2` and `aria_demo_flow_v1` from sessionStorage. `AriaChat` renders intro **before** any loading gate.

### Rebuild intro in Canva / slides

Use slides 0–6 copy above. For slides 2–3: one giant number per slide build, 2.5s hold each, cite source in footer. Match colours from table. End slide 6 with “Enter ARIA” CTA.

---

## Multi-agent architecture

```
ARIA Orchestrator (orchestrator.py)
├── Profile Agent      → build_financial_profile()     [Xero API]
├── Entitlements Agent → run_entitlement_scan()        [Python rules]
├── Grants Agent       → search_grants_and_funding()   [Python matcher]
└── Cash Agent         → analyse_cash_runway()         [Xero API]

Apply Agent (on demand) → Firecrawl + Claude on GOV.UK
Chat Agent (optional)   → Claude + cached profile context
```

**Scan = 0 LLM tokens.** AI only for chat and Apply with AI.

---

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Recharts |
| Backend | Python 3.12, FastAPI, uvicorn, `xero-python` |
| AI | Anthropic Claude Sonnet 4.6, Vercel AI SDK |
| Browser automation | Firecrawl `/v2/interact` (Apply with AI) |
| Auth | Xero OAuth 2.0, per-connection token files |
| Cache | `data/scan_cache/{connection_id}.json` |

---

## Xero OAuth scopes

```
openid, profile, email, offline_access
accounting.settings, accounting.contacts, accounting.invoices
accounting.payments, accounting.banktransactions, accounting.attachments
accounting.reports.aged.read, accounting.reports.profitandloss.read
payroll.employees.read, assets.read
```

## Primary Xero API usage

- `GET /Organisations` — country, name, org type  
- `GET /Reports/ProfitAndLoss` — revenue, expenses  
- `GET /Invoices` — overdue AR, payables  
- `GET /Accounts` — bank balances  
- `GET /TrackingCategories`, `GET /Assets`, `GET /Employees` (Payroll UK)  
- `POST /Invoices/{id}/History` — chase notes (user-approved writes)  

---

## Dashboard features (post-intro)

- **Big Reveal** — animated £ counters on first scan complete  
- **Three banner cards** — Yours to claim · Cashflow · Available to apply for  
- **Urgent actions panel** (`urgent-actions-panel.tsx`) — red queue, mark done, auto-clear on Apply  
- **Tabs** — Overview, Grants, Entitlements, Cash defence  
- **Apply with AI** — live GOV.UK browser, pre-fill, insight card on close  

---

## 3-minute demo recording script

Record in order at `http://localhost:3000/aria` (incognito, both servers running).

| Time | Screen | Say |
|------|--------|-----|
| 0:00 | Slide 0 hook | Money already yours is trapped — invoices, entitlements, grants. |
| 0:15 | Slide 1 typewriter | Books look fine. Bank account doesn't. |
| 0:22 | Slide 2 global stats | $1T+ writeoffs. €10.5T receivables. £26B UK late pay. 400M+ MSMEs. |
| 0:38 | Slide 3 UK stats | 49% invoices late. 38 closures/day. 82% failures = cashflow. Demo Company UK. |
| 0:48 | Slide 4 agents | ARIA + 5 specialists. Zero-token scan. |
| 0:58 | Enter ARIA → connect | Connect Demo Company UK. |
| 1:10 | Scan + reveal | UK rules engine. Claim vs apply £ from live Xero. |
| 1:34 | Urgent panel | Ranked actions — chase, claim, apply. |
| 1:42 | Entitlements tab | Rule-matched to books. |
| 1:50 | Grants tab | Scored on live profile. |
| 1:56 | Apply with AI | Real GOV.UK. Pre-fill from Xero. Watch and approve. |
| 2:14 | Close | Accountant is the CFO. Encode accountants loved it. |
| 2:38 | End | ARIA. Xero Encode 2026. |

**ScreenStudio tips:** zoom on count-ups and £ reveal; speed up OAuth wait 1.5×; chapter markers per act.

---

## Hackathon submission (copy-paste)

### Submission details

ARIA is a forensic AI CFO on Xero. UK SMBs leave £10k–£50k on the table yearly in unclaimed entitlements, unmatched grants, and unchased receivables. ARIA connects once, runs a 4-step zero-token scan, and shows claim vs apply vs cashflow on one dashboard. Apply with AI opens GOV.UK, navigates how-to-claim, and pre-fills from Xero with human approval. Built for Cash Flow Accelerator — runway, overdue AR, and statutory interest are core to every scan.

### How Xero API is used

Single source of truth: org profile, P&L, invoices, bank, assets, payroll → rules engine for HMRC entitlements and grant eligibility → cash runway analysis → optional invoice history writes and Apply drafts mapped to Xero field paths.

### Development platform

Web app: Next.js 16 frontend, FastAPI Python 3.12 backend, `xero-python` SDK, Claude + Firecrawl for apply layer. Developed on macOS with Xero Demo Company (UK).

### Presentation / demo video

Add your links when ready:
- Deck: `[YOUR SLIDES URL]`
- Video: `[YOUR LOOM/YOUTUBE URL]`

---

## Key files map

| File | Purpose |
|------|---------|
| `web/components/aria/aria-intro.tsx` | 7-slide intro |
| `web/components/aria/problem-stat-reveal.tsx` | Count-up stat component |
| `web/lib/problem-reveal-stats.ts` | Global + UK stat configs |
| `web/lib/aria-brand.ts` | Name, agents, reset session |
| `web/app/aria/page.tsx` | Intro replay on load |
| `web/components/aria/aria-chat.tsx` | Shell: intro → auth → dashboard |
| `web/components/aria/demo-connect-flow.tsx` | UK connect + scan overlay |
| `web/components/aria/urgent-actions-panel.tsx` | Urgent queue UI |
| `app/aria/orchestrator.py` | Zero-token scan pipeline |
| `README.md` | Dev setup |

---

## Quick start (reminder)

```bash
# Terminal 1
.venv312/bin/uvicorn app.main:app --reload --port 8000

# Terminal 2
cd web && npm run dev
# → http://localhost:3000/aria
```

---

## Git commits (this project)

- `05b62f5` — Problem-first intro + Demo Company UK flow  
- `eb6cda1` — Xero auth gate after intro  
- `9b1bb50` — Urgent actions + intro replay  
- Latest — Demo region pause fix + this `ARIA_FINAL.md` handoff  

---

*Money that's already yours is trapped. ARIA finds it.*
