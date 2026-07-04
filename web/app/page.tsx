import Link from "next/link";
import { Activity, ArrowRight, PoundSterling, Sparkles, Zap } from "lucide-react";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0a0a0c] px-4 py-16">
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-400">
        <Zap className="size-3 text-yellow-400" />
        Built on Xero AI SDK &amp; Agent Toolkit · Encode Hackathon 2026
      </div>

      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-5xl font-bold tracking-tight text-white sm:text-6xl">
          <span className="bg-gradient-to-r from-violet-400 via-blue-400 to-emerald-400 bg-clip-text text-transparent">
            Aria
          </span>
        </h1>
        <p className="mt-3 text-lg font-medium text-zinc-300">Financial intelligence for UK small businesses</p>
        <p className="mt-3 text-base text-zinc-500 leading-relaxed max-w-lg mx-auto">
          Connect Xero. Aria instantly scans everything — every pound you&apos;re owed,
          every pound you&apos;re leaking, your exact cash runway, and the precise steps to fix all of it.
        </p>

        <Link href="/aria"
          className="mt-8 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 px-8 py-3.5 text-base font-semibold text-white hover:opacity-90 transition-opacity shadow-xl shadow-violet-500/20">
          <Sparkles className="size-5" />
          Open Aria
          <ArrowRight className="size-4" />
        </Link>

        <p className="mt-3 text-xs text-zinc-600">Connects to Xero · Read-only · Auto-scans on connect</p>
      </div>

      {/* Stats */}
      <div className="mt-12 flex flex-wrap justify-center gap-8">
        {[
          { value: "£26B", label: "unpaid UK invoices right now" },
          { value: "49%", label: "of SME invoices overdue" },
          { value: "82%", label: "of failures involve cash flow" },
          { value: "38/day", label: "UK businesses close from late payment" },
        ].map((s) => (
          <div key={s.label} className="text-center">
            <p className="text-2xl font-bold text-white">{s.value}</p>
            <p className="text-xs text-zinc-600 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* What it covers */}
      <div className="mt-12 grid grid-cols-2 sm:grid-cols-3 gap-2 max-w-xl w-full">
        {[
          { label: "R&D Tax Credits",         val: "avg £53k",        color: "text-emerald-400", border: "border-emerald-500/20", bg: "bg-emerald-500/5" },
          { label: "Late Payment Interest",   val: "legal right",     color: "text-blue-400",    border: "border-blue-500/20",    bg: "bg-blue-500/5" },
          { label: "Cash Runway",             val: "exact days",      color: "text-orange-400",  border: "border-orange-500/20",  bg: "bg-orange-500/5" },
          { label: "Supplier Overcharges",    val: "avg £2.4k/yr",    color: "text-amber-400",   border: "border-amber-500/20",   bg: "bg-amber-500/5" },
          { label: "Capital Allowances",      val: "25% of spend",    color: "text-emerald-400", border: "border-emerald-500/20", bg: "bg-emerald-500/5" },
          { label: "Emergency Funding",       val: "pre-matched",     color: "text-violet-400",  border: "border-violet-500/20",  bg: "bg-violet-500/5" },
        ].map((item) => (
          <div key={item.label} className={`flex items-center justify-between rounded-xl border ${item.border} ${item.bg} px-3 py-2.5`}>
            <span className="text-xs text-zinc-300">{item.label}</span>
            <span className={`text-xs font-semibold ${item.color} ml-2 shrink-0`}>{item.val}</span>
          </div>
        ))}
      </div>

      {/* Still have Stella/Pulse */}
      <div className="mt-8 flex items-center gap-4 text-xs text-zinc-700">
        <Link href="/stella" className="inline-flex items-center gap-1 hover:text-zinc-500 transition-colors">
          <PoundSterling className="size-3" /> Stella (grants only)
        </Link>
        <span>·</span>
        <Link href="/pulse" className="inline-flex items-center gap-1 hover:text-zinc-500 transition-colors">
          <Activity className="size-3" /> Pulse (cash only)
        </Link>
      </div>
    </main>
  );
}
