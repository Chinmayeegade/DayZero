"use client";

import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Provenance, Severity } from "@/engine/types";

export const cn = (...a: Parameters<typeof clsx>) => twMerge(clsx(...a));

type Variant = "primary" | "ghost" | "outline" | "danger" | "quiet" | "night";
export function Button({ variant = "outline", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      {...p}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap",
        size === "sm" && "h-8 px-3 text-[13px] rounded-md",
        size === "md" && "h-10 px-4 text-sm rounded-md",
        size === "lg" && "h-12 px-6 text-[15px] rounded-lg",
        variant === "primary" && "bg-ink text-paper hover:bg-ink-2",
        variant === "outline" && "border border-line bg-card hover:border-ink/40 text-ink",
        variant === "ghost" && "hover:bg-paper-2 text-ink",
        variant === "quiet" && "text-muted hover:text-ink",
        variant === "danger" && "bg-bad text-white hover:bg-bad/90",
        variant === "night" && "bg-white/10 text-white hover:bg-white/15 border border-white/10",
        className,
      )}
    />
  );
}

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cn("bg-card border border-line rounded-lg", className)}>{children}</div>;
}

export function SectionTitle({ eyebrow, title, children, className }: { eyebrow?: string; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-3 mb-5", className)}>
      <div>
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h2 className="font-serif text-[30px] leading-none">{title}</h2>
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}

const PROV: Record<Provenance, { label: string; cls: string; title: string }> = {
  sourced: { label: "Sourced", cls: "bg-good-soft text-good", title: "Retrieved from a public source (URL + timestamp)" },
  imported: { label: "Bilt", cls: "bg-[#e3e6f3] text-[#2c3a78]", title: "Imported from your authorized Bilt account" },
  user: { label: "You said", cls: "bg-paper-2 text-ink-2", title: "Provided by you" },
  assumption: { label: "Assumption", cls: "bg-warn-soft text-warn", title: "An estimate — validate in real life" },
  synthetic: { label: "Fictional", cls: "bg-accent-soft text-accent", title: "Fictional simulation data" },
};

export function ProvenanceTag({ p, className }: { p: Provenance; className?: string }) {
  const x = PROV[p];
  return <span title={x.title} className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wide", x.cls, className)}>{x.label}</span>;
}

export function Pill({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | Severity | "accent"; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium",
      tone === "neutral" && "bg-paper-2 text-ink-2",
      tone === "info" && "bg-paper-2 text-ink-2",
      tone === "good" && "bg-good-soft text-good",
      tone === "warning" && "bg-warn-soft text-warn",
      tone === "critical" && "bg-bad-soft text-bad",
      tone === "accent" && "bg-accent-soft text-accent",
      className)}>{children}</span>
  );
}

export const sevDot = (s: Severity) => cn("inline-block size-2 rounded-full shrink-0", s === "good" && "bg-good", s === "warning" && "bg-warn", s === "critical" && "bg-bad", s === "info" && "bg-muted/50");

export function Stat({ label, value, sub, tone, className }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "warn"; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="eyebrow mb-1">{label}</div>
      <div className={cn("text-[22px] leading-tight tabular font-medium truncate", tone === "good" && "text-good", tone === "bad" && "text-bad", tone === "warn" && "text-warn")}>{value}</div>
      {sub && <div className="text-xs text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-line rounded-lg px-6 py-10 text-center">
      <div className="font-serif text-xl mb-1">{title}</div>
      {children && <div className="text-sm text-muted max-w-md mx-auto">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, dark }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; dark?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 backdrop-blur-[2px] pb-16 sm:p-6 sm:pb-20" onClick={onClose} role="dialog" aria-modal="true">
      <div onClick={(e) => e.stopPropagation()} className={cn("w-full max-h-[92vh] overflow-auto rounded-t-xl sm:rounded-xl border shadow-2xl rise", wide ? "sm:max-w-3xl" : "sm:max-w-lg", dark ? "bg-night text-white border-night-line" : "bg-card border-line")}>
        <div className={cn("sticky top-0 flex items-center justify-between px-5 py-4 border-b", dark ? "bg-night border-night-line" : "bg-card border-line")}>
          <div className="font-serif text-[22px] leading-none">{title}</div>
          <button onClick={onClose} aria-label="Close" className="text-muted hover:text-current"><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="block text-[13px] font-medium mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full h-10 rounded-md border border-line bg-card px-3 text-sm outline-none focus:border-ink/50 placeholder:text-muted/70";
export const textareaCls = "w-full rounded-md border border-line bg-card px-3 py-2 text-sm outline-none focus:border-ink/50 placeholder:text-muted/70";

export function Bar({ value, max = 100, tone = "ink", className }: { value: number; max?: number; tone?: "ink" | "good" | "bad" | "warn" | "accent"; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={cn("h-1.5 rounded-full bg-paper-2 overflow-hidden", className)}>
      <div className={cn("h-full rounded-full transition-all", tone === "ink" && "bg-ink", tone === "good" && "bg-good", tone === "bad" && "bg-bad", tone === "warn" && "bg-warn", tone === "accent" && "bg-accent")} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Initials({ name, className, dark }: { name: string; className?: string; dark?: boolean }) {
  const i = name.replace(/\(.*?\)/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span className={cn("inline-flex items-center justify-center rounded-full size-9 text-[12px] font-semibold shrink-0", dark ? "bg-white/10 text-white" : "bg-paper-2 text-ink-2", className)}>{i}</span>;
}

export function Toast({ msg, tone = "info", onClose }: { msg: ReactNode; tone?: "info" | "bad" | "good"; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 5200); return () => clearTimeout(t); }, [onClose, msg]);
  return (
    <div className={cn("fixed bottom-36 sm:bottom-20 left-1/2 -translate-x-1/2 z-[60] max-w-md w-[calc(100%-2rem)] rounded-lg border px-4 py-3 text-sm shadow-xl rise", tone === "bad" ? "bg-bad-soft border-bad/30 text-bad" : tone === "good" ? "bg-good-soft border-good/30 text-good" : "bg-ink text-paper border-ink")}>
      {msg}
    </div>
  );
}
