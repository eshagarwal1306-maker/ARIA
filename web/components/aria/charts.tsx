"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

// recharts uses browser APIs — must not SSR
export const MoneyPieChart = dynamic(() => import("./money-pie-chart").then(m => ({ default: m.MoneyPieChart })), {
  ssr: false,
  loading: () => <div className="flex h-[200px] items-center justify-center"><Loader2 className="size-5 text-zinc-600 animate-spin" /></div>,
});

export const MoneyBarChart = dynamic(() => import("./money-bar-chart").then(m => ({ default: m.MoneyBarChart })), {
  ssr: false,
  loading: () => <div className="flex h-[200px] items-center justify-center"><Loader2 className="size-5 text-zinc-600 animate-spin" /></div>,
});
