"use client";

import Link from "next/link";
import { useSim } from "@/lib/store";

export function ContinueLink({ className }: { className?: string }) {
  const { ready, sim } = useSim();
  if (!ready || !sim) return null;
  return <Link href="/sim" className={className}>Continue {sim.config.business.name} →</Link>;
}
