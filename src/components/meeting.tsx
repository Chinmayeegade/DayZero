"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Captions, Mic, MicOff, PhoneOff, Send, Volume2, VolumeX } from "lucide-react";
import type { ConversationTurn, Stakeholder } from "@/engine/types";
import { inspectProduct, talkTo } from "@/lib/client";
import { useSim } from "@/lib/store";
import { latestProductImage, queueSpeech, useSpeech } from "@/components/conversation";
import { MediaPreview } from "@/components/media-preview";
import { ParticipantPortrait } from "@/components/participant-portrait";
import { Button, cn } from "@/components/ui";
import { useWorld } from "@/components/workspace";

type Frame = { image: string; source: "camera" | "screen" | "upload" };

export function Meeting({ participants, agenda, onFinish }: {
  participants: Stakeholder[]; agenda: string; onFinish?: (turns: ConversationTurn[]) => void;
}) {
  const { state, cfg, run, toast } = useWorld();
  const { timeline, status, addTurns } = useSim();
  const [joinedAt, setJoinedAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [selected, setSelected] = useState(participants[0]?.id);
  const [speaker, setSpeaker] = useState("");
  const [pending, setPending] = useState(false);
  const [voice, setVoice] = useState(false);
  const [autoMic, setAutoMic] = useState(false);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [attachFrame, setAttachFrame] = useState(false);
  const [attachSaved, setAttachSaved] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const evidenceRequest = useRef<AbortController | null>(null);
  const voiceEnabled = useRef(false);
  const cancelAudio = useRef<(() => void) | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const latestImage = latestProductImage(state);
  const caller = participants.find((person) => person.id === selected) ?? participants[0];
  const byId = (id: string) => participants.find((person) => person.id === id)?.name ?? "Founder";
  const active = joinedAt !== null;
  const meetingIds = new Set(turns.map((turn) => turn.id));
  const past = participants.flatMap((person) => timeline?.conversations[person.id] ?? [])
    .filter((turn) => !meetingIds.has(turn.id)).sort((a, b) => a.at.localeCompare(b.at)).slice(-24);

  useEffect(() => {
    if (joinedAt === null) return;
    const interval = window.setInterval(() => setSeconds(Math.floor((Date.now() - joinedAt) / 1000)), 1000);
    return () => window.clearInterval(interval);
  }, [joinedAt]);
  useEffect(() => () => { request.current?.abort(); evidenceRequest.current?.abort(); cancelAudio.current?.(); }, []);
  useEffect(() => { transcript.current?.scrollTo(0, transcript.current.scrollHeight); }, [turns.length, pending]);

  async function send(value: string) {
    const text = value.trim().slice(0, 4000);
    if (!active || !caller || !text || request.current || speaker) return;
    const controller = new AbortController();
    request.current = controller;
    speech.stop();
    stopAudio();
    setPending(true);
    setDraft("");
    setSpeaker(caller.id);
    try {
      const publicDiscussion = turns.filter((turn) => turn.speaker !== caller.id).slice(-6)
        .map((turn) => byId(turn.speaker) + ": " + turn.text).join("\n").slice(-2500);
      const result = await talkTo({
        state, cfg, agentId: caller.id, text, publicDiscussion, history: timeline?.conversations[caller.id] ?? [],
        panel: participants.length > 1, image: attachFrame ? frame?.image : attachSaved ? latestImage : undefined,
        llm: !!status?.llm, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      addTurns(caller.id, [result.founder, result.reply]);
      setTurns((current) => [...current, result.founder, result.reply]);
      setAttachFrame(false);
      setSelected(participants[(participants.findIndex((person) => person.id === caller.id) + 1) % participants.length]?.id);
      if (result.error) toast(result.error);
      if (voiceEnabled.current) {
        cancelAudio.current = queueSpeech(result.reply.text, caller.id, () => { setSpeaker(""); cancelAudio.current = null; });
      } else setSpeaker("");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  const speech = useSpeech((text) => void send(text));
  const { start: startMic, listening, error: speechError, interim } = speech;
  useEffect(() => {
    if (!autoMic || !active || listening || pending || speaker || speechError) return;
    const timer = window.setTimeout(startMic, 320);
    return () => window.clearTimeout(timer);
  }, [autoMic, active, listening, pending, speaker, speechError, startMic]);

  function stopAudio() {
    cancelAudio.current?.();
    cancelAudio.current = null;
    setSpeaker("");
  }

  function leave() {
    request.current?.abort();
    evidenceRequest.current?.abort();
    request.current = null;
    setPending(false);
    setAutoMic(false);
    speech.stop();
    stopAudio();
    setJoinedAt(null);
    onFinish?.(turns);
  }

  async function saveFrame() {
    if (!frame || saving) return;
    setSaving(true);
    setEvidence("");
    const controller = new AbortController();
    evidenceRequest.current = controller;
    try {
      const profile = await inspectProduct({ ...frame, notes: draft, cfg, llm: !!status?.llm && participants.some((person) => person.kind === "business"), signal: controller.signal });
      if (controller.signal.aborted) return;
      if (await run({ type: "record_evidence", profile })) {
        setEvidence(profile.analyzer === "vision_model"
          ? "Saved to Product Lab. " + (profile.observed[0] ?? "No observations were returned.")
          : "Frame saved to Product Lab. Visual analysis was unavailable.");
      }
    } catch { setEvidence("This frame could not be saved. Try capturing a smaller image."); }
    finally { evidenceRequest.current = null; setSaving(false); }
  }

  if (!participants.length) return <p className="rounded-xl border border-white/15 p-6 text-sm text-white/65">This world has no participants for this meeting.</p>;
  return (
    <section aria-label={agenda} className="rounded-xl border border-white/15 bg-[#182125] p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-serif text-2xl">{agenda}</h3><p className="text-xs text-white/65">Day {state.day} · Fictional participants · {participants.every((person) => person.kind === "personal") ? "Private local dialogue" : status?.llm ? status.llmModel : "Offline agents"}</p></div>
        <span aria-label="Meeting timer" className="rounded bg-black/30 px-2.5 py-1 font-mono text-white/80">{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</span>
      </div>
      <div className="grid items-start gap-3 md:grid-cols-[1.15fr_1fr]">
        {active ? <MediaPreview dark screen frame={frame?.image} label="Founder camera" onFrame={(image, source) => { setFrame({ image, source }); setAttachFrame(false); setAttachSaved(false); setEvidence(""); }} />
          : <div className="grid aspect-video place-items-center rounded-lg border border-white/10 bg-black/25"><Button variant="night" onClick={() => { setJoinedAt(Date.now()); setSeconds(0); setTurns([]); }}>Join meeting</Button></div>}
        <div className={cn("grid gap-2", participants.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
          {participants.map((person) => (
            <button type="button" key={person.id} disabled={pending} onClick={() => setSelected(person.id)} aria-pressed={caller.id === person.id} aria-label={"Address " + person.name}
              className={cn("relative min-w-0 overflow-hidden rounded-lg border text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white", speaker === person.id ? "border-emerald-300 ring-1 ring-emerald-300" : caller.id === person.id ? "border-white/75" : "border-white/15")}>
              <ParticipantPortrait person={person} roster={state.stakeholders} className={participants.length === 1 ? "aspect-video" : "aspect-[4/3]"} />
              <div className="p-2.5"><div className="text-sm font-semibold">{person.name}</div><div className="text-xs leading-tight text-white/70">{person.title} · Simulated</div></div>
              {speaker === person.id && <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-emerald-950 px-1.5 py-1 text-xs text-emerald-100"><AudioLines aria-hidden="true" className={pending ? "" : "animate-pulse motion-reduce:animate-none"} size={14} />{pending ? "Thinking" : "Speaking"}</span>}
            </button>
          ))}
        </div>
      </div>
      {active && <div className="mt-4 space-y-3">
        <div className="rounded-lg border border-white/10 bg-black/25 p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-white/70"><Captions size={16} /> Captions and transcript</div>
          <div ref={transcript} className="max-h-48 space-y-2 overflow-y-auto text-sm" aria-live="polite">
            {turns.length === 0 && <p className="text-white/65">Open with your pitch. {caller.name} will respond first.</p>}
            {turns.map((turn) => <p key={turn.id}><strong>{byId(turn.speaker)}</strong> <span className="text-white/80">{turn.text}</span>{turn.speaker !== "founder" && turn.mode === "offline" && <small className="ml-2 text-white/60">Offline reply</small>}</p>)}
            {pending && <p className="text-white/65">{caller.name} is preparing a reply…</p>}
            {interim && <p className="text-white/65">{interim}</p>}
          </div>
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void send(draft); }}>
          <Button type="button" variant="night" disabled={pending || !!speaker && !listening} onClick={() => { if (listening) { setAutoMic(false); speech.stop(); } else speech.start(); }} aria-label={listening ? "Stop microphone" : "Start microphone"}>{listening ? <MicOff size={17} /> : <Mic size={17} />}</Button>
          <input aria-label="Meeting message" placeholder={"Speak to " + caller.name + "…"} value={draft} maxLength={4000} onChange={(e) => setDraft(e.target.value)} className="min-w-[12rem] flex-1 rounded-md border border-white/25 bg-black/30 px-3 text-sm text-white placeholder:text-white/50" />
          <Button type="submit" variant="night" disabled={!draft.trim() || pending || !!speaker} aria-label="Send meeting message"><Send size={16} /></Button>
        </form>
        {speechError && <p role="status" className="text-xs text-amber-200">{speechError}</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button size="sm" variant="night" onClick={() => { if (voice) stopAudio(); voiceEnabled.current = !voice; setVoice(!voice); }} aria-pressed={voice}>{voice ? <Volume2 size={14} /> : <VolumeX size={14} />}{voice ? "Voice on" : "Voice off"}</Button>
          <Button size="sm" variant="night" onClick={() => { if (autoMic) speech.stop(); else if (!speaker && !pending) speech.start(); setAutoMic(!autoMic); }} aria-pressed={autoMic}>Hands-free {autoMic ? "on" : "off"}</Button>
          {!!speaker && !pending && <Button size="sm" variant="night" onClick={stopAudio}>Interrupt reply</Button>}
          <Button size="sm" variant="night" disabled={saving} onClick={leave}><PhoneOff size={14} /> {onFinish ? "End and assess" : "Leave meeting"}</Button>
        </div>
        {latestImage && !frame && <label className="flex items-center gap-2 text-xs text-white/75"><input type="checkbox" checked={attachSaved} onChange={(e) => setAttachSaved(e.target.checked)} /> Show saved Product Lab image</label>}
        {frame && <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
          <label className="flex items-center gap-2"><input type="checkbox" checked={attachFrame} onChange={(e) => setAttachFrame(e.target.checked)} /> Share {frame.source === "screen" ? "screen frame" : "product frame"} on next turn</label>
          <Button size="sm" variant="night" disabled={saving || pending} onClick={() => void saveFrame()}>{saving ? "Inspecting frame…" : "Inspect and save evidence"}</Button>
          <Button size="sm" variant="night" onClick={() => { setFrame(null); setEvidence(""); }}>Remove frame</Button>
        </div>}
        {evidence && <p role="status" className="text-xs text-white/75">{evidence}</p>}
        <p className="text-xs text-white/65">Camera and screen previews stay on this device. Choose a captured frame to share it on the next turn, or inspect it to save Product Lab evidence.</p>
      </div>}
      {past.length > 0 && <details className="mt-4 border-t border-white/15 pt-3 text-sm text-white/75">
        <summary className="cursor-pointer">Previous conversation</summary>
        <ol className="mt-2 max-h-52 space-y-2 overflow-y-auto">{past.map((turn) => <li key={turn.id}><strong>{byId(turn.speaker)}</strong> · Day {turn.day} · {turn.text}</li>)}</ol>
      </details>}
    </section>
  );
}
