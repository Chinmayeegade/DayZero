import Image from "next/image";
import type { Stakeholder } from "@/engine/types";
import { cn } from "@/components/ui";

const plates = {
  investor: ["venture", "technical", "finance"],
  judge: ["product", "finance", "technical", "venture"],
  supplier: ["supplier", "technical"],
  customer: ["customer", "product"],
  other: ["finance", "customer", "supplier", "technical"],
};

export function ParticipantPortrait({ person, roster, className }: {
  person: Stakeholder; roster: Stakeholder[]; className?: string;
}) {
  const role = person.role;
  const choices = role === "investor" || role === "judge" || role === "supplier" || role === "customer" ? plates[role] : plates.other;
  const index = roster.filter((peer) => peer.role === role).findIndex((peer) => peer.id === person.id);
  return <div aria-hidden="true" className={cn("relative overflow-hidden bg-[#243033]", className)}>
    <Image src={`/portraits/${choices[Math.max(0, index) % choices.length]}.webp`} alt="" fill unoptimized sizes="(max-width: 640px) 44vw, 260px" className="object-cover object-[center_42%]" />
  </div>;
}
