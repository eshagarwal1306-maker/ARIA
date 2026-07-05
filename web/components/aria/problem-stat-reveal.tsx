"use client";

import { useEffect, useState } from "react";
import { useCountUp } from "@/lib/use-count-up";

export type RevealStat = {
  id: string;
  countTarget: number;
  format: (n: number) => string;
  label: string;
  sublabel?: string;
  source: string;
  sourceUrl: string;
  color: string;
  duration?: number;
};

function StatCounter({
  stat,
  active,
}: {
  stat: RevealStat;
  active: boolean;
}) {
  const counted = useCountUp(stat.countTarget, stat.duration ?? 2400, active);
  const done = active && counted >= stat.countTarget;

  return (
    <div className="text-center animate-fadeIn">
      <p
        className="font-black tabular-nums tracking-tight leading-none"
        style={{
          fontSize: "clamp(3.5rem, 14vw, 7.5rem)",
          color: stat.color,
          textShadow: done ? `0 0 60px ${stat.color}88, 0 0 120px ${stat.color}44` : "none",
          transition: "text-shadow 0.8s ease",
        }}
      >
        {stat.format(counted)}
      </p>
      <p
        className="mt-4 font-bold text-white leading-tight max-w-xl mx-auto"
        style={{ fontSize: "clamp(1.25rem, 4vw, 2.25rem)" }}
      >
        {stat.label}
      </p>
      {stat.sublabel && (
        <p className="mt-2 text-sm sm:text-base text-zinc-500 max-w-md mx-auto">{stat.sublabel}</p>
      )}
      <a
        href={stat.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block mt-4 text-[10px] text-zinc-600 hover:text-zinc-400 underline"
      >
        Source: {stat.source}
      </a>
    </div>
  );
}

export function ProblemStatReveal({
  eyebrow,
  stats,
  finale,
  active = true,
}: {
  eyebrow: string;
  stats: RevealStat[];
  finale?: { headline: string; body?: string; footnote?: string };
  active?: boolean;
}) {
  const [statIndex, setStatIndex] = useState(0);
  const [showFinale, setShowFinale] = useState(false);

  useEffect(() => {
    if (!active) return;
    setStatIndex(0);
    setShowFinale(false);
  }, [stats, active]);

  useEffect(() => {
    if (!active || showFinale) return;
    const hold = (stats[statIndex]?.duration ?? 2400) + 900;
    const t = setTimeout(() => {
      if (statIndex < stats.length - 1) setStatIndex(i => i + 1);
      else if (finale) setShowFinale(true);
    }, hold);
    return () => clearTimeout(t);
  }, [statIndex, showFinale, stats, finale, active]);

  const glow = showFinale ? 720 : 280 + statIndex * 80;

  return (
    <div className="relative w-full max-w-3xl mx-auto px-4 py-6 min-h-[420px] flex flex-col items-center justify-center">
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className="rounded-full blur-3xl transition-all duration-1000"
          style={{
            width: glow,
            height: glow,
            opacity: showFinale ? 0.2 : 0.14,
            background: showFinale
              ? "radial-gradient(circle, #7c3aed 0%, #ef4444 50%, transparent 70%)"
              : "radial-gradient(circle, #ef4444 0%, #7c3aed 55%, transparent 70%)",
          }}
        />
      </div>

      <p className="text-[11px] font-bold uppercase tracking-[0.35em] text-red-400/80 mb-8 z-10 text-center">
        {eyebrow}
      </p>

      {!showFinale && stats[statIndex] && (
        <div className="z-10 w-full">
          <StatCounter stat={stats[statIndex]} active />
          <div className="mt-8 flex justify-center gap-1.5">
            {stats.map((s, i) => (
              <div
                key={s.id}
                className="h-1 rounded-full transition-all duration-300"
                style={{
                  width: i === statIndex ? 24 : 6,
                  background: i <= statIndex ? stats[i].color : "rgba(255,255,255,0.12)",
                }}
              />
            ))}
          </div>
        </div>
      )}

      {showFinale && finale && (
        <div className="z-10 text-center animate-fadeIn px-2">
          <p
            className="font-black text-white leading-tight"
            style={{ fontSize: "clamp(2rem, 7vw, 4rem)" }}
          >
            {finale.headline}
          </p>
          {finale.body && (
            <p className="mt-5 text-base sm:text-lg text-zinc-400 max-w-lg mx-auto leading-relaxed">
              {finale.body}
            </p>
          )}
          {finale.footnote && (
            <p className="mt-4 text-xs text-zinc-600">{finale.footnote}</p>
          )}
        </div>
      )}
    </div>
  );
}
