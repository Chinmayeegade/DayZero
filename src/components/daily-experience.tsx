"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, CalendarClock, Moon, PhoneCall, PhoneOff, Sun, Volume2 } from "lucide-react";
import { dayBlocks } from "@/engine/schedule";
import { hhmm } from "@/engine/time";
import { fmt } from "@/engine/money";
import { Meeting } from "@/components/meeting";
import { speak } from "@/components/conversation";
import { MeetingForm, RescheduleForm } from "@/components/forms";
import { Button, cn, Modal } from "@/components/ui";
import { useWorld } from "@/components/workspace";

export function DailyExperience({ briefing }: { briefing: string[] }) {
  const { state, cfg, run, go } = useWorld();
  const [cursor, setCursor] = useState(0);
  const [call, setCall] = useState<string | null>(null);
  const [book, setBook] = useState<string | null>(null);
  const [move, setMove] = useState<string | null>(null);
  const blocks = dayBlocks(state).filter((block) => block.status !== "cancelled");
  const last = state.records.at(-1);
  const current = blocks[cursor - 1];
  const reflection = cursor > blocks.length;
  const minute = current?.start ?? (reflection ? Math.min(1439, state.bedtime) : state.wake);
  const nighttime = minute >= 19 * 60 || reflection;
  const incoming = state.messages.findLast((message) => message.day === state.day && !message.handled && message.actionable && message.fromId !== "system");
  const caller = state.stakeholders.find((person) => person.id === incoming?.fromId);
  const appointment = state.stakeholders.find((person) => person.id === current?.stakeholderId);
  const contact = state.stakeholders.find((person) => person.id === call);
  const delegate = state.team.find((member) => member.startDay <= state.day);
  const sceneTitle = current?.title ?? (reflection ? "What will you take into tomorrow?" : "Good morning, " + cfg.founder.name + ".");
  const sceneBody = current
    ? hhmm(current.start) + " to " + hhmm(current.end) + " · " + (appointment ? appointment.name + " · " : "") + current.status
    : reflection
      ? last ? `Yesterday you spent ${Math.round(last.bizMin / 6) / 10} hours on the business and kept ${last.commitmentsHonored} commitments. Decide what to protect before you close this day.` : "What should you protect when the business gets busier?"
      : (blocks.length ? "Up first, " + blocks[0].title + " at " + hhmm(blocks[0].start) + ". " : "") + (briefing[0] ?? "");

  async function answer() {
    if (!incoming || !caller) return;
    if (await run({ type: "reply_message", messageId: incoming.id, text: "I can talk now. What do you need from me?" }, { quiet: true })) setCall(caller.id);
  }

  return <section aria-label="Live the day" className={cn("day-experience", nighttime && "day-experience-night")}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-sm">{nighttime ? <Moon size={16} /> : <Sun size={17} />} Day {state.day} of 30 <span aria-label="Schedule clock" className="font-mono">{hhmm(minute)}</span></div>
      <Button variant="night" size="sm" onClick={() => speak([sceneTitle, sceneBody, cursor === 0 ? briefing.slice(1).join(" ") : ""].join(" "), "dayzero-narrator")}><Volume2 size={15} /> {cursor === 0 ? "Play morning briefing" : reflection ? "Play reflection" : "Read this situation"}</Button>
    </div>
    <h2 className="mt-7 max-w-2xl font-serif text-3xl leading-tight sm:text-5xl">{state.ended ? "Your month in review" : sceneTitle}</h2>
    <p className="mt-2 max-w-xl text-sm text-white/85">{sceneBody}</p>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <Button variant="night" size="sm" disabled={cursor === 0} onClick={() => setCursor(cursor - 1)} aria-label="Previous situation"><ArrowLeft size={16} /></Button>
      <Button variant="night" size="sm" disabled={reflection} onClick={() => setCursor(cursor + 1)}>Next situation <ArrowRight size={16} /></Button>
      {current?.status === "planned" && appointment && <Button variant="night" size="sm" onClick={() => setCall(appointment.id)}><PhoneCall size={15} /> Talk to {appointment.name}</Button>}
      {current?.status === "planned" && current.commitmentId && <Button variant="night" size="sm" onClick={() => setMove(current.commitmentId!)}><CalendarClock size={15} /> Move commitment</Button>}
      {current?.status === "planned" && current.kind === "meeting" && !current.commitmentId && <Button variant="night" size="sm" onClick={() => void run({ type: "skip_block", blockId: current.id })}>Decline meeting</Button>}
      {current?.status === "planned" && current.kind === "meeting" && !current.commitmentId && delegate && current.meetingPurpose !== "pitch" && <Button variant="night" size="sm" onClick={() => void run({ type: "delegate_block", blockId: current.id, toId: delegate.id })}>Delegate to {delegate.name}</Button>}
      {state.ended && <Button variant="night" size="sm" onClick={() => go("debrief")}>Read the debrief</Button>}
    </div>
    <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/25 pt-3 text-xs">
      <span>Personal {fmt(state.personal.balance)}</span><span>Business {fmt(state.business.balance)}</span>
      {last && <span>Last night · {Math.round(last.sleepMin / 6) / 10} hours sleep</span>}
    </div>
    {incoming && caller && !state.ended && <aside className="mt-4 rounded-lg border border-white/25 bg-black/30 p-3" aria-label="Incoming stakeholder call">
      <div className="flex items-center gap-2 text-sm font-medium"><PhoneCall size={17} /> {caller.name} wants to talk</div>
      <p className="mt-1 text-sm text-white/80">{incoming.subject} · {incoming.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="night" size="sm" onClick={() => speak(incoming.body, caller.id)}><Volume2 size={15} /> Hear caller</Button>
        <Button variant="night" size="sm" onClick={() => void answer()}>Answer</Button>
        <Button variant="night" size="sm" onClick={() => void run({ type: "reply_message", messageId: incoming.id, text: "I can’t take this call today. Please send the details in writing." })}><PhoneOff size={14} /> Decline</Button>
        <Button variant="night" size="sm" onClick={() => setBook(caller.id)}><CalendarClock size={14} /> Schedule a call</Button>
      </div>
    </aside>}
    <Modal title={contact ? "Call with " + contact.name : "Stakeholder call"} open={!!contact} onClose={() => setCall(null)} dark wide>
      {contact && <Meeting key={contact.id} agenda="Stakeholder call" participants={[contact]} />}
    </Modal>
    <MeetingForm open={!!book} stakeholderId={book ?? undefined} onClose={() => setBook(null)} />
    <RescheduleForm commitmentId={move} onClose={() => setMove(null)} />
  </section>;
}
