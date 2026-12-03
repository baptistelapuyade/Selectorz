"use client";
import { useState } from "react";

/** „Fix the tempo“: genaues BPM aus der DJ-Software eintragen, wenn die Beats auseinanderlaufen. */
export function TempoFix({ bpm, title, onSet, onCancel, framed = false }: { bpm: number; title: string; onSet: (v: number) => void; onCancel: () => void; framed?: boolean }) {
  const [v, setV] = useState(bpm.toFixed(2));
  const n = Number(v.replace(",", "."));
  const ok = n >= 60 && n <= 200;
  return (
    <form className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[6px] bg-bg ${framed ? "border-[1.5px] border-ink px-4 py-3.5" : "px-3.5 py-3"}`} onSubmit={(ev) => { ev.preventDefault(); if (ok) onSet(n); }} data-testid="tempo-fix">
      <label className="flex items-center gap-2.5 text-[15px] font-semibold">
        Tempo of {title}
        <input inputMode="decimal" value={v} onChange={(ev) => setV(ev.target.value)} aria-label="BPM" className="h-11 w-[104px] rounded-full border-[1.5px] border-ink bg-surface px-4 text-[17px] font-extrabold tabular-nums" />
        <span className="font-mono text-[10px] tracking-[0.08em]">BPM</span>
      </label>
      <button type="submit" disabled={!ok} className="h-11 rounded-full border-2 border-ink bg-ink px-[18px] text-[14px] font-semibold text-bg disabled:opacity-50">Set tempo</button>
      <button type="button" onClick={onCancel} className="h-11 px-2 text-[14px] font-semibold underline underline-offset-[3px]">Cancel</button>
      <span className="flex-[1_1_100%] text-[13px] leading-[1.4] text-ink-3">Beats drifting apart? Type the exact BPM from your DJ software. The first beat stays where it is.</span>
    </form>
  );
}
