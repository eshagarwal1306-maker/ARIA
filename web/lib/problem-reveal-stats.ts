import type { RevealStat } from "@/components/aria/problem-stat-reveal";
import { GLOBAL_MSME_STAT } from "@/lib/global-problem-stats";
import { UK_DEMO_STATS } from "@/lib/uk-demo-stats";
import { ARIA_NAME } from "@/lib/aria-brand";

export const GLOBAL_REVEAL_STATS: RevealStat[] = [
  {
    id: "global-writeoff",
    countTarget: 1000,
    format: n => (n >= 1000 ? "$1T+" : `$${n}B`),
    label: "written off globally. Every year.",
    sublabel: "SME bad debts & disputed invoices — money gone before you could fight for it.",
    source: "ICC / Oxera (2025)",
    sourceUrl: "https://iccwbo.org/news-publications/report/the-economic-impact-of-unresolved-low-value-commercial-disputes/",
    color: "#f87171",
    duration: 2600,
  },
  {
    id: "europe-receivables",
    countTarget: 105,
    format: n => `€${(n / 10).toFixed(1)}T`,
    label: "sitting in European receivables.",
    sublabel: "Outstanding invoices at risk of delay or default — not in anyone's bank account.",
    source: "Intrum European Payment Report 2024",
    sourceUrl: "https://www.intrum.com/insights/publications/epr-2024/105-trillion-oustanding-receivables/",
    color: "#fb923c",
    duration: 2600,
  },
  {
    id: "uk-late",
    countTarget: 26,
    format: n => `£${n}B`,
    label: "owed in the UK. Right now.",
    sublabel: "Late B2B payments — cash that's already earned, still trapped.",
    source: "UK DBT / Small Business Commissioner (2025)",
    sourceUrl: "https://www.smallbusinesscommissioner.gov.uk/late-payments-research-2/",
    color: "#60a5fa",
    duration: 2200,
  },
  {
    id: "msme",
    countTarget: 400,
    format: n => `${n}M+`,
    label: "MSMEs worldwide.",
    sublabel: GLOBAL_MSME_STAT.sublabel,
    source: GLOBAL_MSME_STAT.source,
    sourceUrl: GLOBAL_MSME_STAT.sourceUrl,
    color: "#ffffff",
    duration: 2400,
  },
];

export const UK_REVEAL_STATS: RevealStat[] = UK_DEMO_STATS.map(s => ({
  id: s.id,
  countTarget: s.countTarget,
  format: n => (s.prefix ? `${s.prefix}${n}${s.suffix}` : `${n}${s.suffix}`),
  label: s.label,
  source: s.source,
  sourceUrl: s.sourceUrl,
  color: s.color,
  duration: 2200,
}));

export const UK_REVEAL_FINALE = {
  headline: "Demo Company (UK) is sitting in this exact crisis.",
  body: `${ARIA_NAME} connects to Xero, scans live books, and surfaces every pound you're owed and every grant you can apply for — in seconds.`,
  footnote: "This is the problem we're built to solve.",
};
