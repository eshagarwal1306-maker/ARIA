/**
 * Pre-baked agent responses for hackathon demo — instant pathway, no long Firecrawl waits.
 * Set NEXT_PUBLIC_DEMO_FAST_APPLY=true in web/.env.local
 */

export const DEMO_FAST =
  process.env.NEXT_PUBLIC_DEMO_FAST_APPLY === "true" ||
  process.env.NODE_ENV === "development";

export type DemoPreset = {
  skipAgent: boolean;
  agentSteps: { step: string; output: string; activePathwayStep: number }[];
  log: string[];
  formFilled: boolean;
  status: string;
  destinationLabel?: string;
};

export const APPLY_DEMO_PRESETS: Record<string, DemoPreset> = {
  creative_industry_tax: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "Corporation Tax return (CT600) via HMRC / accountant",
    log: [
      "Read GOV.UK Creative Industry Tax Relief guidance",
      "Eligibility: British cultural test + qualifying core expenditure",
      "No online form — claim on CT600 supplementary pages",
      "Xero draft ready: revenue £76k, expenses £36k for your accountant",
    ],
    agentSteps: [
      {
        step: "discover",
        output:
          "Creative Industry Tax Relief is claimed through your corporation tax return, not a web form. " +
          "Confirm the production passes the cultural test, calculate qualifying core expenditure, then file CT600 supplementary pages.",
        activePathwayStep: 1,
      },
      {
        step: "draft",
        output: "Aria drafted company figures from Xero for your accountant to file on CT600.",
        activePathwayStep: 3,
      },
    ],
  },
  patent_box: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "Patent Box election on CT600",
    log: [
      "Mapped Patent Box pathway from GOV.UK",
      "Elect on CT600 · 10% rate on patent-attributed profits",
      "Xero revenue/expense draft attached",
    ],
    agentSteps: [
      { step: "discover", output: "Patent Box is elected on your corporation tax return — no separate application portal.", activePathwayStep: 1 },
      { step: "draft", output: "Xero P&L figures drafted for patent profit allocation.", activePathwayStep: 3 },
    ],
  },
  national_living_wage_uplift: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "Xero Payroll → Settings → Employer",
    log: [
      "Employment Allowance: up to £5,000 off employer NI",
      "Enable in Xero Payroll settings — no HMRC web form",
    ],
    agentSteps: [
      { step: "discover", output: "Claim via payroll software — tick Employment Allowance in employer settings.", activePathwayStep: 1 },
      { step: "xero", output: "Go to Payroll → Settings → Employer in your Xero tab.", activePathwayStep: 2 },
    ],
  },
  employment_allowance: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "Xero Payroll → Settings → Employer",
    log: [
      "Employment Allowance: up to £5,000 off employer NI",
      "GOV.UK guidance read — enable in Xero Payroll",
    ],
    agentSteps: [
      { step: "discover", output: "Employment Allowance is claimed through payroll software each tax year.", activePathwayStep: 1 },
      { step: "xero", output: "Payroll → Settings → Employer → tick Employment Allowance.", activePathwayStep: 2 },
    ],
  },
  rd_sme_intensive: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "R&D supplementary pages on CT600",
    log: [
      "R&D SME intensive scheme — 30%+ spend on qualifying R&D",
      "Technical narrative + cost breakdown for accountant",
    ],
    agentSteps: [
      { step: "discover", output: "R&D relief is claimed on your corporation tax return with supplementary pages.", activePathwayStep: 1 },
      { step: "draft", output: "Xero expense breakdown drafted for qualifying R&D costs.", activePathwayStep: 2 },
    ],
  },
  innovate_uk_smart: {
    skipAgent: false,
    formFilled: true,
    status: "form_filled",
    destinationLabel: "Innovate UK Funding Service",
    log: [
      "Entry: ukri.org/innovate-uk",
      "Navigated to apply-for-innovation-funding.service.gov.uk",
      "Pre-filled company name, turnover, employees from Xero",
    ],
    agentSteps: [
      { step: "discover", output: "Found open Smart Grant competitions on Innovate UK.", activePathwayStep: 1 },
      { step: "navigate", output: "Opened Funding Service registration portal.", activePathwayStep: 2 },
      { step: "apply", output: "Filled visible fields with Demo Company (UK) data from Xero.", activePathwayStep: 3 },
    ],
  },
  seed_enterprise_scheme: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "HMRC advance assurance application",
    log: ["SEIS pathway: advance assurance before raising investment", "Agent mapped HMRC application route"],
    agentSteps: [
      { step: "discover", output: "SEIS requires HMRC advance assurance before investors claim relief.", activePathwayStep: 1 },
      { step: "assurance", output: "Apply for advance assurance on GOV.UK — use Xero draft for company figures.", activePathwayStep: 2 },
    ],
  },
  eis_enterprise_scheme: {
    skipAgent: true,
    formFilled: false,
    status: "pathway_draft",
    destinationLabel: "HMRC advance assurance application",
    log: ["EIS pathway mapped", "Advance assurance required before share issue"],
    agentSteps: [
      { step: "discover", output: "EIS uses the same HMRC advance assurance process as SEIS.", activePathwayStep: 1 },
      { step: "assurance", output: "Complete advance assurance — investors get 30% income tax relief.", activePathwayStep: 2 },
    ],
  },
};

export function getDemoPreset(grantId: string): DemoPreset | null {
  if (!DEMO_FAST) return null;
  return APPLY_DEMO_PRESETS[grantId] ?? null;
}
