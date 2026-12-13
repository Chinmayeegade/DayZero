"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageIcon, Loader2, Mic, MicOff, Send, Volume2, VolumeX } from "lucide-react";
import type { ConversationTurn } from "@/engine/types";
import { talkTo } from "@/lib/client";
import { useSim } from "@/lib/store";
import { Button, cn, Initials } from "@/components/ui";
import { useWorld } from "@/components/workspace";

// ── Browser speech (Web Speech API). Permissions are requested only when the mic button is pressed.
type SR = { start: () => void; stop: () => void; abort: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

export function useSpeech(onFinal: (text: string) => void, continuous = false) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SR | null>(null);
  const callback = useRef(onFinal);
  useEffect(() => { callback.current = onFinal; }, [onFinal]);
  const supported = typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  const start = useCallback(() => {
    if (rec.current) return;
    if (!supported) { setError("Voice input isn't supported in this browser. Use text, or try Chrome/Edge."); return; }
    const C = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition: new () => SR }).webkitSpeechRecognition;
    const r = new C();
    r.continuous = continuous;
    r.interimResults = true;
    r.lang = "en-US";
    r.onresult = (e) => {
      let fin = "", mid = "";
      for (let i = e.resultIndex ?? 0; i < e.results.length; i++) { const res = e.results[i]; if (res.isFinal) fin += res[0].transcript; else mid += res[0].transcript; }
      setInterim(mid);
      if (fin.trim()) { setInterim(""); callback.current(fin.trim()); }
    };
    r.onerror = (e) => { setError(e.error === "not-allowed" ? "Microphone permission was denied. You can type instead." : `Voice input stopped (${e.error}). You can type or try again.`); setListening(false); };
    r.onend = () => { if (rec.current === r) rec.current = null; setListening(false); setInterim(""); };
    rec.current = r;
    setError(null);
    setListening(true);
    try { r.start(); } catch { rec.current = null; setListening(false); setError("Microphone is unavailable. You can type instead."); }
  }, [supported, continuous]);
  const stop = useCallback(() => { rec.current?.stop(); setListening(false); }, []);
  useEffect(() => () => rec.current?.abort(), []);
  return { supported, listening, interim, error, start, stop };
}

function utterance(text: string, voiceSeed: string) {
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  let h = 0;
  for (const c of voiceSeed) h = (h * 31 + c.charCodeAt(0)) | 0;
  if (voices.length) {
    u.voice = voices[Math.abs(h) % voices.length];
  }
  u.rate = 0.96 + (Math.abs(h) % 7) * 0.015;
  u.pitch = 0.85 + (Math.abs(h) % 8) * 0.035;
  return u;
}

export function speak(text: string, voiceSeed: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance(text, voiceSeed));
}

export function queueSpeech(text: string, voiceSeed: string, onEnd: () => void) {
  if (!("speechSynthesis" in window)) { onEnd(); return () => {}; }
  const item = utterance(text, voiceSeed);
  let done = false;
  const timer = window.setTimeout(() => { window.speechSynthesis.cancel(); finish(); }, 60000);
  function finish() {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    onEnd();
  }
  item.onend = finish;
  item.onerror = finish;
  window.speechSynthesis.speak(item);
  return () => { if (!done) window.speechSynthesis.cancel(); finish(); };
}

export function latestProductImage(state: ReturnType<typeof useWorld>["state"]) {
  return [...state.product.versions].reverse().find((v) => v.profile?.imageDataUrl)?.profile?.imageDataUrl;
}

export function Conversation({ agentId, dark, compact, opener }: { agentId: string; dark?: boolean; compact?: boolean; opener?: string }) {
  const { state, cfg, toast } = useWorld();
  const { timeline, addTurns, status } = useSim();
  const turns = useMemo(() => timeline?.conversations[agentId] ?? [], [timeline, agentId]);
  const agent = state.stakeholders.find((s) => s.id === agentId);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [tts, setTts] = useState(false);
  const [attach, setAttach] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const image = latestProductImage(state);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [turns.length, busy]);

  const send = useCallback(async (msg: string) => {
    if (!msg.trim() || busy || !agent) return;
    setBusy(true);
    setText("");
    const r = await talkTo({ state, cfg, agentId, history: turns, text: msg, image: attach ? image : undefined, llm: !!status?.llm });
    addTurns(agentId, [r.founder, r.reply]);
    if (r.error) toast(r.error);
    if (tts) speak(r.reply.text, agentId);
    setBusy(false);
    setAttach(false);
  }, [busy, agent, state, cfg, agentId, turns, attach, image, status?.llm, addTurns, tts, toast]);

  const speech = useSpeech(send);
  if (!agent) return null;
  const nameOf = (t: ConversationTurn) => (t.speaker === "founder" ? cfg.founder.name || "You" : state.stakeholders.find((s) => s.id === t.speaker)?.name ?? t.speaker);

  return (
    <div className={cn("flex flex-col", compact ? "h-[420px]" : "h-[560px]")}>
      <div ref={scroller} className={cn("flex-1 overflow-auto space-y-4 pr-1", dark ? "text-white" : "")}>
        {turns.length === 0 && <div className={cn("text-sm", dark ? "text-white/50" : "text-muted")}>{opener ?? `Say hello to ${agent.name}. ${agent.title}.`}</div>}
        {turns.map((t) => (
          <div key={t.id} className={cn("flex gap-3", t.speaker === "founder" && "flex-row-reverse text-right")}>
            <Initials name={nameOf(t)} dark={dark} className="size-8 text-[11px]" />
            <div className="max-w-[80%]">
              <div className={cn("text-[11px] mb-1", dark ? "text-white/45" : "text-muted")}>{nameOf(t)} · Day {t.day}{t.imageRef ? " · showed product" : ""}{t.speaker !== "founder" && t.mode === "offline" ? " · offline agent" : ""}</div>
              <div className={cn("inline-block text-left rounded-lg px-3.5 py-2.5 text-[14.5px] leading-relaxed", t.speaker === "founder" ? (dark ? "bg-white text-ink" : "bg-ink text-paper") : dark ? "bg-white/8 border border-white/10" : "bg-paper-2")}>{t.text}</div>
            </div>
          </div>
        ))}
        {busy && <div className={cn("flex items-center gap-2 text-sm", dark ? "text-white/50" : "text-muted")}><Loader2 size={14} className="animate-spin" /> {agent.name} is thinking…</div>}
      </div>
      {speech.interim && <div className={cn("text-sm italic mt-2", dark ? "text-white/60" : "text-muted")}>“{speech.interim}”</div>}
      {speech.error && <div className="text-xs text-bad mt-2">{speech.error}</div>}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className={cn("mt-3 flex gap-2 items-center rounded-lg border p-1.5", dark ? "border-white/15 bg-white/5" : "border-line bg-card")}>
        <button type="button" onClick={speech.listening ? speech.stop : speech.start} className={cn("size-9 rounded-md grid place-items-center", speech.listening ? "bg-bad text-white" : dark ? "text-white/70 hover:bg-white/10" : "text-muted hover:bg-paper-2")} aria-label={speech.listening ? "Stop recording" : "Speak"} title={speech.supported ? "Voice input" : "Voice input not supported in this browser"}>
          {speech.listening ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
        {speech.listening && <span className="size-2 rounded-full bg-bad pulse-dot" />}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={speech.listening ? "Listening…" : `Talk to ${agent.name.split(" ")[0]}…`} className={cn("flex-1 h-9 bg-transparent outline-none text-sm px-1", dark && "text-white placeholder:text-white/35")} />
        {image && <button type="button" onClick={() => setAttach((a) => !a)} className={cn("size-9 rounded-md grid place-items-center", attach ? "bg-accent text-white" : dark ? "text-white/60 hover:bg-white/10" : "text-muted hover:bg-paper-2")} title="Show your product photo" aria-label="Attach product photo"><ImageIcon size={16} /></button>}
        <button type="button" onClick={() => { setTts((v) => !v); if (tts) window.speechSynthesis?.cancel(); }} className={cn("size-9 rounded-md grid place-items-center", dark ? "text-white/60 hover:bg-white/10" : "text-muted hover:bg-paper-2")} title="Read replies aloud" aria-label="Toggle speech output">{tts ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
        <Button type="submit" variant={dark ? "night" : "primary"} size="sm" disabled={busy || !text.trim()} aria-label="Send"><Send size={14} /></Button>
      </form>
    </div>
  );
}
