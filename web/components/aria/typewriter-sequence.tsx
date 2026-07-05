"use client";

import { useEffect, useState } from "react";

export function TypewriterSequence({
  lines,
  onComplete,
  className = "",
}: {
  lines: string[];
  onComplete?: () => void;
  className?: string;
}) {
  const [lineIndex, setLineIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [done, setDone] = useState(false);

  const current = lines[lineIndex] ?? "";
  const visible = current.slice(0, charIndex);

  useEffect(() => {
    if (done) return;
    if (charIndex < current.length) {
      const t = setTimeout(() => setCharIndex(c => c + 1), 28);
      return () => clearTimeout(t);
    }
    if (lineIndex < lines.length - 1) {
      const t = setTimeout(() => {
        setLineIndex(i => i + 1);
        setCharIndex(0);
      }, 900);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setDone(true);
      onComplete?.();
    }, 1200);
    return () => clearTimeout(t);
  }, [charIndex, current.length, lineIndex, lines.length, done, onComplete]);

  return (
    <div className={`space-y-4 ${className}`}>
      {lines.slice(0, lineIndex).map((line, i) => (
        <p
          key={i}
          className="text-xl sm:text-2xl md:text-3xl font-medium text-zinc-400 leading-snug animate-fadeIn"
        >
          {line}
        </p>
      ))}
      {!done && (
        <p className="text-xl sm:text-2xl md:text-3xl font-semibold leading-snug min-h-[2.5rem]">
          <span
            className={
              lineIndex >= lines.length - 2
                ? "text-red-400"
                : "text-zinc-100"
            }
          >
            {visible}
          </span>
          <span className="inline-block w-0.5 h-[1.1em] bg-violet-400 ml-0.5 animate-pulse align-middle" />
        </p>
      )}
      {done && (
        <p
          className="font-black text-red-400 animate-fadeIn leading-tight"
          style={{ fontSize: "clamp(1.75rem, 5vw, 3rem)" }}
        >
          {lines[lines.length - 1]}
        </p>
      )}
    </div>
  );
}
