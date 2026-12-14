"use client";
import { useEffect, useRef } from "react";

/**
 * Neuladen oder Schließen nur mit Rückfrage des Browsers, solange etwas verloren ginge
 * (Dateien, die der Browser nicht ablegen konnte; Pressen oder WAV-Export läuft). PR 9, AM-11f.
 * Die Bedingung wird erst beim Verlassen ausgewertet.
 */
export function useLeaveGuard(active: () => boolean) {
  const ref = useRef(active);
  useEffect(() => { ref.current = active; });
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => {
      if (!ref.current()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, []);
}
