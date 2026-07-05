"use client";

import { useEffect } from "react";
import { AriaChat } from "@/components/aria/aria-chat";
import { resetAriaDemoSession } from "@/lib/aria-brand";

export default function AriaPage() {
  useEffect(() => {
    resetAriaDemoSession();
  }, []);

  return (
    <div className="flex h-screen flex-col bg-[#050506]">
      <AriaChat key="aria-intro-fresh" />
    </div>
  );
}
