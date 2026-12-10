"use client";
// Schwarzer Streifen und Kopf mit Schritt-Pills (Boards MixLoad, MixTimeline, MixEditor: gleicher Aufbau)
import Link from "next/link";

export type MixStep = 1 | 2 | 3 | 4;
const STEPS: [MixStep, string][] = [[1, "Records"], [2, "First pass"], [3, "Shape"], [4, "Press it"]];

export function MixHeader({ strip, step, reach, onStep, closeHref, ticks = true }: {
  /** Teile des schwarzen Streifens, mit → verbunden */
  strip: string[];
  step: MixStep;
  /** bis zu welchem Schritt man springen kann */
  reach: MixStep;
  onStep: (s: MixStep) => void;
  closeHref: string;
  /** Together hat keinen First pass: Nummern statt Haken (Boards Together B) */
  ticks?: boolean;
}) {
  return (
    <>
      <div className="hidden h-7 items-center gap-2.5 overflow-hidden whitespace-nowrap bg-ink px-4 font-mono text-[10px] tracking-[0.08em] text-bg md:flex">
        {strip.map((s, i) => (
          <span key={i} className="contents">{i > 0 && <span aria-hidden>→</span>}<span>{s}</span></span>
        ))}
      </div>
      <header className="mx-auto hidden w-full max-w-[1440px] flex-wrap items-center gap-x-8 gap-y-4 px-12 py-4 md:flex">
        <Link href="/home" className="text-[22px] font-extrabold tracking-[-0.03em]">Selectorz</Link>
        <nav aria-label="Mix steps" className="flex flex-[1_1_480px] justify-center">
          <ol className="flex flex-wrap gap-1.5">
            {STEPS.map(([n, t]) => {
              const num = String(n).padStart(2, "0");
              if (n === step)
                return (
                  <li key={n}><span aria-current="step" className="flex h-[34px] items-center gap-2 rounded-full bg-ink pl-1.5 pr-3.5 text-[14px] font-semibold text-bg"><span className="flex h-[22px] items-center rounded-full bg-bg px-[7px] font-mono text-[10px] text-ink">{num}</span>{t}</span></li>
                );
              const done = ticks && n < step;
              const can = n <= reach && n !== 4;
              const cls = `flex h-[34px] items-center gap-2 rounded-full border-[1.5px] pl-1.5 pr-3.5 text-[14px] font-semibold ${done ? "border-ink" : "border-field-border text-ink-3"}`;
              return (
                <li key={n}>
                  {can ? (
                    <button type="button" onClick={() => onStep(n)} className={cls}><span className="pl-1.5 font-mono text-[10px]">{done ? "✓" : num}</span>{t}</button>
                  ) : (
                    <span aria-disabled="true" className={cls}><span className="pl-1.5 font-mono text-[10px]">{done ? "✓" : num}</span>{t}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
        <Link href={closeHref} className="font-mono text-[11px] tracking-[0.1em]">CLOSE ✕</Link>
      </header>
    </>
  );
}
