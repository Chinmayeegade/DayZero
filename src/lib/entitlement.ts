"use client";

import { useEffect, useState } from "react";

const KEY = "dayzero.install";

/** Anonymous per-browser install id used only to link a Whop purchase (via verified webhook) to this browser. */
export function installId() {
  let id = localStorage.getItem(KEY);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(KEY, id); }
  return id;
}

export interface Entitlement { configured: boolean; premium: boolean; loaded: boolean }

export function useEntitlement(): Entitlement & { refresh: () => void } {
  const [e, setE] = useState<Entitlement>({ configured: false, premium: false, loaded: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    fetch(`/api/whop/entitlement?installId=${installId()}`).then((r) => r.json()).then((j) => setE({ configured: !!j.configured, premium: !!j.premium, loaded: true }), () => setE({ configured: false, premium: false, loaded: true }));
  }, [n]);
  return { ...e, refresh: () => setN((x) => x + 1) };
}
