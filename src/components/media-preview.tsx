"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Camera, CameraOff, Monitor, ScanLine, SwitchCamera, Upload } from "lucide-react";
import { downscale } from "@/lib/client";
import { Button, cn } from "@/components/ui";

export function MediaPreview({ onFrame, frame, screen = false, dark = false, label = "Camera preview" }: {
  onFrame: (data: string, source: "camera" | "screen" | "upload") => void;
  frame?: string | null;
  screen?: boolean;
  dark?: boolean;
  label?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const current = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [mode, setMode] = useState<"camera" | "screen" | null>(null);
  const [rear, setRear] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const stop = () => {
    generation.current++;
    current.current?.getTracks().forEach((track) => track.stop());
    current.current = null;
    if (video.current) video.current.srcObject = null;
    setMode(null);
    setBusy(false);
  };
  useEffect(() => () => {
    generation.current++;
    current.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function start(next: "camera" | "screen", useRear = rear) {
    stop();
    const attempt = generation.current;
    setError("");
    setBusy(true);
    try {
      const stream = next === "screen"
        ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
        : await navigator.mediaDevices.getUserMedia({ video: { facingMode: useRear ? "environment" : "user" }, audio: false });
      if (generation.current !== attempt || !video.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      current.current = stream;
      video.current.srcObject = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => { if (current.current === stream) stop(); }, { once: true });
      setMode(next);
      setRear(useRear);
    } catch {
      if (generation.current === attempt) setError(next === "screen"
        ? "Screen sharing was unavailable or declined. You can upload a screenshot."
        : "Camera access was unavailable or denied. You can upload a photo.");
    } finally {
      if (generation.current === attempt) setBusy(false);
    }
  }

  function capture() {
    if (!mode || !video.current?.videoWidth) {
      setError("Wait for the preview, then capture a frame.");
      return;
    }
    const element = video.current;
    const ratio = Math.min(1, 900 / Math.max(element.videoWidth, element.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(element.videoWidth * ratio);
    canvas.height = Math.round(element.videoHeight * ratio);
    canvas.getContext("2d")?.drawImage(element, 0, 0, canvas.width, canvas.height);
    onFrame(canvas.toDataURL("image/jpeg", 0.82), mode);
    setError("");
  }

  async function upload(file: File) {
    if (!file.type.startsWith("image/") || file.size > 16_000_000) {
      setError("Choose a photo or screenshot under 16 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    try { onFrame(await downscale(url, 900, 0.82), "upload"); setError(""); }
    catch { setError("This image could not be opened."); }
    finally { URL.revokeObjectURL(url); }
  }

  return (
    <div>
      <div className={cn("relative flex aspect-video items-center justify-center overflow-hidden rounded-lg", dark ? "bg-black/40" : "border border-line bg-paper-2")}>
        <video ref={video} autoPlay playsInline muted aria-label={label} className={cn("absolute inset-0 size-full object-contain", !mode && "invisible", mode === "camera" && !rear && "-scale-x-100")} />
        {!mode && (frame ? <Image src={frame} alt="Selected product frame" fill unoptimized className="object-contain" /> : <span className={cn("flex items-center gap-2 text-sm", dark ? "text-white/60" : "text-muted")}><CameraOff size={17} /> {label} is off</span>)}
        {mode && <span className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-xs text-white">{mode === "screen" ? "Screen share" : rear ? "Rear camera" : "Founder camera"}</span>}
      </div>
      <div className={cn("mt-2 flex flex-wrap gap-2", dark && "meeting-controls")}>
        <Button size="sm" disabled={busy} onClick={() => mode === "camera" ? stop() : void start("camera")}><Camera size={14} /> {mode === "camera" ? "Stop camera" : "Camera"}</Button>
        {mode === "camera" && <Button size="sm" onClick={() => void start("camera", !rear)}><SwitchCamera size={14} /> Switch camera</Button>}
        {screen && <Button size="sm" disabled={busy} onClick={() => mode === "screen" ? stop() : void start("screen")}><Monitor size={14} /> {mode === "screen" ? "Stop sharing" : "Share screen"}</Button>}
        {mode && <Button size="sm" onClick={capture}><ScanLine size={14} /> Capture frame</Button>}
        <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-current/20 px-2 text-xs focus-within:ring-2"><Upload size={14} /> Upload image<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ""; }} /></label>
      </div>
      {error && <p role="status" className={cn("mt-2 text-xs", dark ? "text-amber-200" : "text-bad")}>{error}</p>}
    </div>
  );
}
