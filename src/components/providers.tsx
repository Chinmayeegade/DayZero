"use client";
import { SimProvider } from "@/lib/store";
export function Providers({ children }: { children: React.ReactNode }) {
  return <SimProvider>{children}</SimProvider>;
}
