"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { useState } from "react";
import { X } from "lucide-react";

interface PieEntry { name: string; value: number; fill: string }

const fmt = (n: number) => n >= 1000 ? `£${(n / 1000).toFixed(1)}k` : `£${n.toFixed(0)}`;

function PieLegend({ data }: { data: PieEntry[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {data.map((entry, i) => (
        <div key={i} className="flex items-center gap-2.5 min-w-0">
          <div className="size-2.5 rounded-full shrink-0" style={{ background: entry.fill }} />
          <div className="min-w-0">
            <p className="text-xs text-zinc-300 truncate" title={entry.name}>{entry.name}</p>
            <p className="text-[11px] font-bold" style={{ color: entry.fill }}>{fmt(entry.value)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function MoneyPieChart({ data }: { data: PieEntry[] }) {
  const [expanded, setExpanded] = useState(false);

  const chart = (height: number) => (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          cx="50%" cy="50%"
          innerRadius={height > 250 ? 90 : 52}
          outerRadius={height > 250 ? 150 : 78}
          paddingAngle={3}
          dataKey="value"
          strokeWidth={0}
          startAngle={90}
          endAngle={-270}
          label={false}
          labelLine={false}
          isAnimationActive={true}
          animationDuration={height > 250 ? 900 : 600}
          animationEasing="ease-out"
        >
          {data.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
        </Pie>
        <Tooltip
          formatter={(v, _n, props: any) => [fmt(Number(v ?? 0)), props?.payload?.name ?? ""] as [string, string]}
          contentStyle={{ background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 11 }}
          labelStyle={{ color: "#a1a1aa" }}
        />
      </PieChart>
    </ResponsiveContainer>
  );

  return (
    <>
      <button onClick={() => setExpanded(true)} className="w-full group relative cursor-pointer focus:outline-none" title="Click to expand">
        {chart(200)}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
          <div className="rounded-full bg-black/60 backdrop-blur-sm px-3 py-1.5 text-[10px] font-semibold text-white flex items-center gap-1.5">
            <svg className="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
            </svg>
            Expand chart
          </div>
        </div>
      </button>

      {expanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setExpanded(false)}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-md" />
          <div
            className="relative z-10 w-full max-w-lg mx-4 rounded-3xl border border-white/[0.09] bg-[#0f0f13] shadow-2xl overflow-hidden"
            style={{ animation: "chartExpand 0.4s cubic-bezier(0.34,1.56,0.64,1) both" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 mb-0.5">Breakdown</p>
                <p className="text-sm font-bold text-white">Money to claim &amp; apply for</p>
              </div>
              <button onClick={() => setExpanded(false)} className="rounded-xl p-2 text-zinc-500 hover:bg-white/5 hover:text-zinc-300 transition-colors">
                <X className="size-4" />
              </button>
            </div>
            <div className="px-4 pt-2">{chart(320)}</div>
            <div className="px-6 pb-6"><PieLegend data={data} /></div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes chartExpand {
          from { opacity: 0; transform: scale(0.85); }
          to   { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </>
  );
}
