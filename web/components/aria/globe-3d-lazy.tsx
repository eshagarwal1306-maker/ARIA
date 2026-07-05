"use client";

import dynamic from "next/dynamic";

/** Client-only lazy loader — use this instead of next/dynamic in Server Components */
export const Globe3DLazy = dynamic(
  () => import("@/components/aria/globe-3d").then(m => ({ default: m.Globe3D })),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[280px] w-full items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
      </div>
    ),
  },
);
