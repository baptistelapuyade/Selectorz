"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

// Automatisch speichern im Entwurf (Kiste, Grunddaten).
// Gespeichert wird nach einer kurzen Pause, sofort beim Verlassen („Done“, „← Your page“, Preview)
// und beim Schließen der Seite. Vorher ging eine Änderung verloren, wenn man in der Pause „Done“ drückte.
export type SaveState = "saved" | "saving" | "error";

export function useAutosave<T>(value: T, save: (v: T) => Promise<boolean>, delay = 500) {
  const [state, setState] = useState<SaveState>("saved");
  const pending = useRef<{ v: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const saveRef = useRef(save);
  const first = useRef(true);
  useEffect(() => {
    saveRef.current = save;
  });

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return chain.current;
    pending.current = null;
    chain.current = chain.current.then(async () => {
      const ok = await saveRef.current(p.v);
      setState(pending.current ? "saving" : ok ? "saved" : "error");
    });
    return chain.current;
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    pending.current = { v: value };
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  }, [value, delay, flush]);

  // Seite verlassen: offene Änderung sofort schicken
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      void flush();
    };
  }, [flush]);

  return { state, flush };
}

// Link-Ersatz: erst speichern, dann weiter
export function useLeave(flush: () => Promise<void>) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    go: (href: string) => async (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      setBusy(true);
      await flush();
      router.push(href);
    },
  };
}
