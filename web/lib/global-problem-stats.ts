/** Verified problem stats — always cite source on UI */

export type ProblemStat = {
  id: string;
  prefix?: string;
  value: number;
  suffix: string;
  display: string;
  label: string;
  sublabel: string;
  source: string;
  sourceUrl: string;
  color: string;
};

export const GLOBAL_PROBLEM_STATS: ProblemStat[] = [
  {
    id: "global-writeoff",
    prefix: "$",
    value: 1000,
    suffix: "B+",
    display: "$1T+",
    label: "written off globally each year",
    sublabel: "SME bad debts & disputed invoices",
    source: "ICC / Oxera (2025)",
    sourceUrl: "https://iccwbo.org/news-publications/report/the-economic-impact-of-unresolved-low-value-commercial-disputes/",
    color: "#f87171",
  },
  {
    id: "europe-receivables",
    prefix: "€",
    value: 10.5,
    suffix: "T",
    display: "€10.5T",
    label: "outstanding in Europe",
    sublabel: "Receivables at risk of delay or default",
    source: "Intrum European Payment Report 2024",
    sourceUrl: "https://www.intrum.com/insights/publications/epr-2024/105-trillion-oustanding-receivables/",
    color: "#fb923c",
  },
  {
    id: "uk-late",
    prefix: "£",
    value: 26,
    suffix: "B",
    display: "£26B",
    label: "owed in the UK right now",
    sublabel: "Late B2B payments at any given time",
    source: "UK DBT / Small Business Commissioner (2025)",
    sourceUrl: "https://www.smallbusinesscommissioner.gov.uk/late-payments-research-2/",
    color: "#60a5fa",
  },
];

export const GLOBAL_MSME_STAT = {
  value: "400M+",
  label: "MSMEs worldwide",
  sublabel: "322M+ formal MSMEs (World Bank MSME-EI); 400–510M incl. informal (IFC)",
  source: "World Bank / IFC MSME research",
  sourceUrl: "https://www.smefinanceforum.org/sites/default/files/MSME-EI%20Report_FINAL.pdf",
};

export const LAUNCH_REGIONS = [
  { id: "uk", flag: "🇬🇧", name: "United Kingdom", lat: 51.5074, lng: -0.1278, status: "live" as const },
  { id: "eu", flag: "🇪🇺", name: "European Union", lat: 50.1109, lng: 8.6821, status: "live" as const },
  { id: "us", flag: "🇺🇸", name: "United States", lat: 40.7128, lng: -74.006, status: "live" as const },
  { id: "in", flag: "🇮🇳", name: "India", lat: 28.6139, lng: 77.209, status: "live" as const },
];

export const PROBLEM_TYPEWRITER_LINES = [
  "Every day, millions of invoices go unpaid.",
  "Billions sit locked in receivables — not in your bank account.",
  "HMRC entitlements go unclaimed. Grants go undiscovered.",
  "Cash runway shrinks while you're still owed money.",
  "Small businesses don't fail from lack of revenue.",
  "They fail from money that's already theirs — just trapped.",
];
