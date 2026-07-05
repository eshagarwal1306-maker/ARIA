"use client";

/** Animated globe — global SMB reach visual for intro / landing */
export function GlobeVisual({ size = 220, className = "" }: { size?: number; className?: string }) {
  const dots = [
    { x: 38, y: 42, label: "UK", delay: "0s" },
    { x: 28, y: 55, label: "EU", delay: "0.4s" },
    { x: 52, y: 48, label: "US", delay: "0.8s" },
    { x: 62, y: 62, label: "AU", delay: "1.2s" },
    { x: 45, y: 68, label: "APAC", delay: "1.6s" },
  ];

  return (
    <div
      className={`relative flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {/* Glow */}
      <div
        className="absolute inset-0 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(99,102,241,0.5) 0%, transparent 70%)" }}
      />

      {/* Rotating wireframe */}
      <div className="globe-rotate absolute inset-[8%]">
        <svg viewBox="0 0 100 100" className="size-full">
          <defs>
            <radialGradient id="globeFill" cx="35%" cy="30%">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.9" />
              <stop offset="45%" stopColor="#0ea5e9" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#0a0a0c" stopOpacity="0.2" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="46" fill="url(#globeFill)" stroke="rgba(129,140,248,0.35)" strokeWidth="0.6" />
          {[0, 30, 60, 90, 120, 150].map(deg => (
            <ellipse
              key={`meridian-${deg}`}
              cx="50"
              cy="50"
              rx={18 + (deg % 60 === 0 ? 8 : 14)}
              ry="46"
              fill="none"
              stroke="rgba(129,140,248,0.2)"
              strokeWidth="0.4"
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          {[20, 35, 50, 65, 80].map(lat => (
            <ellipse
              key={`lat-${lat}`}
              cx="50"
              cy="50"
              rx="46"
              ry={Math.sin((lat / 100) * Math.PI) * 46}
              fill="none"
              stroke="rgba(56,189,248,0.15)"
              strokeWidth="0.35"
            />
          ))}
        </svg>
      </div>

      {/* Pulsing market dots */}
      {dots.map(d => (
        <span
          key={d.label}
          className="globe-dot absolute size-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]"
          style={{
            left: `${d.x}%`,
            top: `${d.y}%`,
            animationDelay: d.delay,
          }}
        />
      ))}

      {/* Orbit ring */}
      <div className="globe-orbit absolute inset-0 rounded-full border border-violet-500/20" />
    </div>
  );
}
