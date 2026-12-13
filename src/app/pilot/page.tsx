"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Field, inputCls, textareaCls } from "@/components/ui";

const emptyFeedback = { role: "", organization: "", useful: "", confusing: "", decision: "", wouldUse: "", contact: "" };

export default function PilotPage() {
  const [v, setV] = useState(emptyFeedback);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "local" | "error">("idle");
  const set = (k: keyof typeof emptyFeedback) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return;
    setState("sending");
    try {
      // Netlify Forms: the static form definition lives in public/__forms.html.
      const body = new URLSearchParams({ "form-name": "pilot-feedback", consent: "yes", ...v });
      const r = await fetch("/__forms.html", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() });
      setState(r.ok ? "sent" : "local");
    } catch { setState("local"); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...v, consent, at: new Date().toISOString() }, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "dayzero-pilot-feedback.json" }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 px-6 py-16 max-w-2xl mx-auto w-full">
      <Link href="/" className="font-serif text-2xl">DAYZERO</Link>
      <h1 className="font-serif text-5xl mt-10">Pilot feedback</h1>
      <p className="text-muted mt-3">We&apos;re testing DAYZERO with founders, students and accelerator teams. Tell us what helped and what didn&apos;t. No account needed.</p>
      {state === "sent" ? <div className="mt-10 p-6 border border-line rounded-xl bg-card">Thank you — your feedback was received.</div> : (
        <form onSubmit={submit} className="mt-10 space-y-5">
          <Field label="Which best describes you?"><select className={inputCls} value={v.role} onChange={set("role")} required><option value="">Choose…</option><option>Aspiring founder</option><option>Current founder</option><option>Student</option><option>Accelerator / educator</option><option>Other</option></select></Field>
          <Field label="Business or student organization (optional)"><input className={inputCls} value={v.organization} onChange={set("organization")} maxLength={150} /></Field>
          <Field label="What was most useful?"><textarea className={textareaCls} rows={3} value={v.useful} onChange={set("useful")} /></Field>
          <Field label="What was confusing or unrealistic?"><textarea className={textareaCls} rows={3} value={v.confusing} onChange={set("confusing")} /></Field>
          <Field label="Did it change a real decision you're considering? How?"><textarea className={textareaCls} rows={3} value={v.decision} onChange={set("decision")} /></Field>
          <Field label="Would you use it again before a big decision?"><select className={inputCls} value={v.wouldUse} onChange={set("wouldUse")}><option value="">Choose…</option><option>Yes</option><option>Maybe</option><option>No</option></select></Field>
          <Field label="Email (optional, only if you want a follow-up)"><input type="email" className={inputCls} value={v.contact} onChange={set("contact")} /></Field>
          <label className="flex gap-2 text-sm items-start"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" /> I agree that the DAYZERO team may store this response to improve the product. I won&apos;t include private financial or personal information about others.</label>
          <Button type="submit" variant="primary" disabled={!consent || state === "sending"}>Send feedback</Button>
          {state === "local" && <div className="text-sm p-4 rounded-md bg-warn-soft">This server isn&apos;t collecting responses (form collection only runs on the Netlify deployment). Nothing was sent. <button type="button" className="underline" onClick={download}>Download your response</button> to share it directly.</div>}
        </form>
      )}
    </main>
  );
}
