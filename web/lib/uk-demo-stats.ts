/** UK demo stats — cited on intro UK-focus slide */

export type UkProblemStat = {
  id: string;
  display: string;
  countTarget: number;
  suffix: string;
  prefix?: string;
  label: string;
  source: string;
  sourceUrl: string;
  color: string;
};

export const UK_DEMO_STATS: UkProblemStat[] = [
  {
    id: "uk-owed",
    display: "£26B",
    countTarget: 26,
    suffix: "B",
    prefix: "£",
    label: "owed in late B2B payments (UK, right now)",
    source: "UK DBT / Small Business Commissioner (2025)",
    sourceUrl: "https://www.smallbusinesscommissioner.gov.uk/late-payments-research-2/",
    color: "#60a5fa",
  },
  {
    id: "uk-late-pct",
    display: "49%",
    countTarget: 49,
    suffix: "%",
    label: "of UK SME invoices paid late (last 12 months)",
    source: "FreeAgent (2024)",
    sourceUrl: "https://www.freeagent.com/us/company/press-room/late-payment-2024/",
    color: "#fbbf24",
  },
  {
    id: "uk-closures",
    display: "38/day",
    countTarget: 38,
    suffix: "/day",
    label: "UK businesses close from late payment",
    source: "UK DBT / Small Business Commissioner (2025)",
    sourceUrl: "https://www.smallbusinesscommissioner.gov.uk/late-payments-research-2/",
    color: "#f87171",
  },
  {
    id: "uk-cashflow",
    display: "82%",
    countTarget: 82,
    suffix: "%",
    label: "of failures involve cash flow (not revenue)",
    source: "Industry consensus / UK SME research",
    sourceUrl: "https://www.smallbusinesscommissioner.gov.uk/late-payments-research-2/",
    color: "#a78bfa",
  },
];
