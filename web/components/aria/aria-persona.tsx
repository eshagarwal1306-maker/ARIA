"use client";

/** Obsidian AI persona — full graphical agent, not a nav logo */

export function AriaPersona({ size = "lg" }: { size?: "md" | "lg" | "xl" }) {
  const dim =
    size === "xl" ? "w-56 h-56 sm:w-72 sm:h-72" :
    size === "lg" ? "w-44 h-44 sm:w-56 sm:h-56" :
    "w-32 h-32";

  return (
    <div className={`relative ${dim} mx-auto`} aria-hidden>
      {/* Outer orbit */}
      <div className="absolute inset-0 rounded-full border border-violet-500/20 aria-persona-orbit" />
      <div className="absolute inset-[8%] rounded-full border border-sky-500/15 aria-persona-orbit-reverse" />

      {/* Glow core */}
      <div className="absolute inset-[18%] rounded-full bg-gradient-to-br from-violet-600/30 via-indigo-950 to-black shadow-[0_0_60px_rgba(99,102,241,0.45)] ring-1 ring-violet-400/30" />

      {/* Obsidian face plate */}
      <div className="absolute inset-[22%] rounded-[28%] bg-gradient-to-b from-zinc-800 via-zinc-950 to-black ring-1 ring-white/10 overflow-hidden">
        <div className="absolute inset-x-[15%] top-[22%] h-[12%] rounded-full bg-gradient-to-r from-violet-400 via-sky-300 to-violet-400 opacity-90 shadow-[0_0_20px_rgba(167,139,250,0.8)] aria-persona-eye" />
        <div className="absolute inset-x-[15%] top-[22%] h-[12%] rounded-full bg-white/20 blur-md" />
        {/* Cheek lines */}
        <div className="absolute left-[12%] top-[48%] h-px w-[20%] bg-violet-500/30 rotate-12" />
        <div className="absolute right-[12%] top-[48%] h-px w-[20%] bg-violet-500/30 -rotate-12" />
        {/* Core gem */}
        <div className="absolute left-1/2 top-[58%] -translate-x-1/2 size-3 rounded-full bg-violet-400 shadow-[0_0_16px_#a78bfa]" />
      </div>

      {/* Floating particles */}
      {[0, 1, 2, 3].map(i => (
        <span
          key={i}
          className="absolute size-1 rounded-full bg-violet-400/80 aria-persona-particle"
          style={{
            left: `${20 + i * 18}%`,
            top: `${10 + (i % 2) * 70}%`,
            animationDelay: `${i * 0.4}s`,
          }}
        />
      ))}

      <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap">
        <span className="text-[10px] font-bold uppercase tracking-[0.35em] text-violet-400/90">
          ARIA
        </span>
      </div>
    </div>
  );
}
