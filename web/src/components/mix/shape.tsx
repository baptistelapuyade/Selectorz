"use client";
// 03 Shape (Board MixEditor): ein Blend im Detail. Out/In verschieben, Länge, Stil, Raster, Hören in Schleife.
import { useEffect, useMemo, useRef, useState } from "react";
import { gridOk } from "@/lib/mix/session";
import type { Studio, StudioState } from "@/lib/mix/studio";
import { usePosition } from "@/lib/mix/studio";
import { barAmps, blendCards, clock, dim, editorWindow, GAIN_MAX, GAIN_MIN, gainLabel, NUDGE_MAX_MS, NUDGE_STEP_MS, nudgeLabel, nudgeMs, PHASE_AMBIGUITY_MAX, tempoSuggestion, type PassTrack } from "@/lib/mix/firstpass";
import { DotGrid } from "./dot-grid";
import { TempoFix } from "./tempo-fix";

const GHOST = "#3A3A42";
const OFF = "#1E1E22";
const COLS = 192;
const HINTS = {
  blend: "Both tracks ride together, bass lines swap halfway.",
  quick: "Eight bars, in and out. Good for tracks that change fast.",
  cut: "A clean switch on the downbeat. No overlap.",
} as const;

export function Shape({ studio, s, tracks, index, onAll, names, change }: {
  studio: Studio;
  s: StudioState;
  tracks: PassTrack[];
  /** Kofis Änderungswunsch für diesen Blend (Board MixStates5 Nr. 08) */
  change?: React.ReactNode;
  index: number;
  onAll: () => void;
  /** Vorname je Rolle */
  names: Record<"A" | "B", string>;
}) {
  const tl = s.timeline!;
  const recipe = s.recipe!;
  const x = tl.transitions[index];
  const rt = recipe.transitions[index];
  const pos = usePosition(studio);
  const [target, setTarget] = useState<"out" | "in">("out");
  const [msg, setMsg] = useState("");
  const [tempoOf, setTempoOf] = useState<number | null>(null);
  const [lvOpen, setLvOpen] = useState(false);
  const [trying, setTrying] = useState(false);
  const levelsRef = useRef<HTMLElement>(null);
  const A = tracks[x.from];
  const B = tracks[x.to];
  const amps = useMemo(() => s.analyses.map((a) => barAmps(a.bars)), [s.analyses]);
  const card = blendCards(recipe, tl, tracks.map((t) => t.title))[index];
  const suggestion = tempoSuggestion(recipe.tracks.map((t) => t.bpm), recipe.masterBpm);
  const looping = s.loop === index && s.playing;
  // Läuft der ganze Mix (vom First pass mitgebracht), zeigt der Knopf Pause statt „Listen“ (PO 7.12.)
  const mixPlaying = s.playing && !looping;
  const len = x.style === "cut" ? 0 : x.style === "quick" ? 8 : x.bars;

  // Fenster um den Blend (Mix-Zeit)
  const bar = tl.barSeconds;
  const win = editorWindow(x.bars);
  const ws = x.start - win.before * bar;
  const we = ws + win.total * bar;
  const tAt = (c: number) => ws + ((c + 0.5) / COLS) * (we - ws);
  const pct = (t: number) => `${((t - ws) / (we - ws)) * 100}%`;

  const laneColor = (i: number, out: boolean) => (r: number, c: number) => {
    const t = tAt(c);
    const tr = tl.tracks[i];
    const a = s.analyses[i];
    const src = tr.sourceStart + (t - tr.mixStart) / tr.stretch;
    if (src < 0 || src >= a.duration) return null;
    const t0 = a.grid.t0 + recipe.tracks[i].gridShiftBeats * a.grid.period;
    const b = Math.floor((src - t0) / (4 * a.grid.period));
    const amp = amps[i][Math.max(0, Math.min(amps[i].length - 1, b))] ?? 0.5;
    if (Math.abs(r - 5) > amp * 5.3 + 0.2) return null;
    const color = tracks[i].color;
    const swapOn = x.style !== "cut" && x.bassSwapOn;
    if (out) {
      if (t >= tr.mixEnd || t < tr.mixStart) return GHOST;
      return swapOn && t >= x.bassSwap && t < x.end ? dim(color) : color;
    }
    if (t < tr.mixStart || t >= tr.mixEnd) return GHOST;
    return swapOn && t < x.bassSwap && t >= x.start ? dim(color) : color;
  };
  const sig = `${JSON.stringify(rt)}:${recipe.masterBpm}:${recipe.tracks.map((t) => t.gridShiftBeats).join(",")}`;

  const run = async (p: Promise<string | null>) => { const e = await p; setMsg(e ?? ""); };
  const move = (d: number) => run(studio.edit(index, target === "out" ? { outBarDelta: d } : { inBarDelta: d }));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const d = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 8 : 1);
      void studio.edit(index, target === "out" ? { outBarDelta: d } : { inBarDelta: d }).then((er) => setMsg(er ?? ""));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studio, index, target]);

  // Klick in eine Spur spielt ab dort (wichtig, um eine Stelle immer wieder zu hören)
  const pick = (f: number) => { if (s.phase === "ready") void studio.playFrom(ws + f * (we - ws)); };
  const ruler = Array.from({ length: 12 }, (_, i) => clock(ws + (i * (we - ws)) / 12, false));
  // Raster unsicher: Tempo wackelt oder zwei fast gleich starke Kick-Lagen (gebrochener Beat, Bass zwischen den Kicks)
  const unsure = [x.from, x.to].filter((i) => !gridOk(s.analyses[i]) || (s.analyses[i].grid.phaseAmbiguity ?? 0) > PHASE_AMBIGUITY_MAX);
  const nudge = (i: number) => nudgeMs(recipe.tracks[i].gridShiftBeats, s.analyses[i].grid.period);
  const showNudge = () => { setLvOpen(true); requestAnimationFrame(() => levelsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const lpStart = Math.max(ws, x.start - 8 * bar);
  const lpEnd = Math.min(we, x.end + 8 * bar);
  const toggle = (on: boolean) => (on ? "bg-ink text-bg" : "bg-transparent text-ink");
  const outBar = rt.outBar + 1;
  const inBar = rt.inBar + 1;
  const jump = card.jump;

  return (
    <main className="mx-auto hidden w-full max-w-[1440px] flex-col gap-6 px-12 pb-6 pt-4 md:flex" data-testid="shape" data-blend={index + 1}>
      <button type="button" onClick={onAll} className="self-start text-[14px] font-semibold">← All blends</button>
      {change}

      <div className="flex flex-wrap items-end gap-x-10 gap-y-5">
        <div className="flex flex-[999_1_480px] flex-col gap-3">
          <p className="flex items-center gap-2.5 font-mono text-[11px] tracking-[0.1em] text-ink-3">STEP 03 · SHAPE THE BLEND
            <span className={`flex h-5 items-center rounded-full px-2 text-[9px] font-semibold ${rt.edited ? "bg-ink text-bg" : "bg-[#E2E2DE] text-ink"}`} data-testid="shape-chip">{rt.edited ? "EDITED BY YOU" : "AUTO"}</span>
          </p>
          <h1 className="flex items-center gap-[18px] text-[96px] font-extrabold leading-[0.86] tracking-[-0.055em]">
            <span className="h-7 w-7 flex-none rounded-full" style={{ background: A.color }} aria-hidden />Blend {x.from + 1} → {x.to + 1}<span className="h-7 w-7 flex-none rounded-full" style={{ background: B.color }} aria-hidden />
          </h1>
          <p className="text-[18px] font-semibold">{A.title} <span className="font-normal text-ink-3">({names[A.role]})</span> into {B.title} <span className="font-normal text-ink-3">({names[B.role]})</span></p>
        </div>
        {jump && (
          <div className="flex max-w-[520px] flex-[1_1_380px] items-start gap-3 rounded-[6px] border-[1.5px] border-ink bg-surface px-4 py-3.5" data-testid="tempo-hint">
            <span className="mt-[5px] h-2.5 w-2.5 flex-none rounded-full" style={{ background: tracks.find((t) => t.role === "B")?.color ?? "#F0532A" }} aria-hidden />
            <span className="flex flex-col gap-2">
              <span className="text-[15px] leading-[1.4]"><strong>Big tempo jump.</strong> {jump.title} plays at {Math.round(jump.bpm)} BPM. Bringing it to the mix&apos;s {Math.round(recipe.masterBpm)} is a {Math.round(Math.abs(jump.pct))} % stretch. It&apos;ll still mix, but may sound stretched.</span>
              {suggestion && (
                <button type="button" disabled={s.busy} aria-busy={trying && s.busy} onClick={() => { setTrying(true); void studio.setTempo(suggestion).finally(() => setTrying(false)); }} className="flex h-[34px] items-center gap-2 self-start rounded-full border-[1.5px] border-ink px-3.5 text-[13px] font-semibold">{trying ? `Moving the mix to ${suggestion} BPM…` : `Try ${suggestion} BPM for the whole mix`}{trying && <span aria-hidden className="busy-dot" />}</button>
              )}
            </span>
          </div>
        )}
      </div>

      <div className="rounded-[14px] border border-line bg-surface p-1.5">
        <div className="flex flex-col gap-2.5 rounded-[9px] bg-ink px-[22px] pb-6 pt-5 text-bg">
          <div className="flex flex-wrap justify-between gap-2 font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC]">
            <span>{win.total} BARS AROUND THE BLEND · {Math.round(recipe.masterBpm)} BPM</span>
            <span>{looping ? "LOOPING 8 BARS BEFORE → 8 BARS AFTER" : `BLEND LENGTH ${Math.round(len * bar)} S`}</span>
          </div>

          <div className="relative flex flex-col gap-2 pb-[26px] pt-[22px]">
            <div className="grid grid-cols-12 font-mono text-[9px] tracking-[0.06em] text-[#77777D]" aria-hidden>
              {ruler.map((t, i) => <span key={i} className="border-l border-[#3A3A42] pl-1">{t}</span>)}
            </div>
            <span className="font-mono text-[10px] tracking-[0.08em]" style={{ color: A.color }}>OUT · {String(x.from + 1).padStart(2, "0")} {A.title.toUpperCase()} · {names[A.role].toUpperCase()}</span>
            <div className="relative">
              <DotGrid cols={COLS} rows={11} pitch={6} dot={4} off={OFF} colorAt={laneColor(x.from, true)} sig={sig + "o"} onPick={pick} />
              <div className="h-2.5" />
              <DotGrid cols={COLS} rows={11} pitch={6} dot={4} off={OFF} colorAt={laneColor(x.to, false)} sig={sig + "i"} onPick={pick} />
              <div className="pointer-events-none absolute inset-y-0 box-border border-l-2 border-bg bg-bg/[0.08]" style={{ left: pct(x.start), width: len ? `calc(${pct(x.end)} - ${pct(x.start)})` : "2px", borderRight: len ? "2px dashed #EDEDEA" : 0 }} aria-hidden>
                <span className="absolute -left-0.5 -top-5 flex h-[18px] items-center whitespace-nowrap rounded-full px-2 font-mono text-[9px] font-semibold tracking-[0.08em] text-ink" style={{ background: A.color }}>OUT</span>
                <span className="absolute -bottom-[22px] -left-0.5 flex h-[18px] items-center whitespace-nowrap rounded-full px-2 font-mono text-[9px] font-semibold tracking-[0.08em] text-ink" style={{ background: B.color }}>IN · BAR {inBar}</span>
              </div>
              {len > 0 && x.bassSwapOn && (
                <div className="pointer-events-none absolute inset-y-0 w-0 border-l-2 border-dashed border-bg" style={{ left: pct(x.bassSwap) }} aria-hidden>
                  <span className="absolute left-1.5 top-1/2 flex h-5 -translate-y-1/2 items-center whitespace-nowrap rounded-full bg-bg px-2 font-mono text-[9px] font-semibold tracking-[0.08em] text-ink">BASS SWAP</span>
                </div>
              )}
              {pos > 0 && pos >= ws && pos <= we && (
                <div className="pointer-events-none absolute inset-y-0 w-px bg-bg/70" style={{ left: pct(pos) }} aria-hidden />
              )}
            </div>
            <span className="font-mono text-[10px] tracking-[0.08em]" style={{ color: B.color }}>IN · {String(x.to + 1).padStart(2, "0")} {B.title.toUpperCase()} · {names[B.role].toUpperCase()}</span>
            {looping && <div className="absolute top-0 h-1 rounded-full bg-bg" style={{ left: pct(lpStart), width: `calc(${pct(lpEnd)} - ${pct(lpStart)})` }} aria-hidden />}
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 font-mono text-[9px] tracking-[0.08em] text-[#A6A6AC]" aria-hidden>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: A.color }} /><span className="h-2 w-2 rounded-full" style={{ background: B.color }} />PLAYING</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: dim(A.color) }} /><span className="h-2 w-2 rounded-full" style={{ background: dim(B.color) }} />BASS OUT</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#3A3A42]" />IN THE FILE, NOT IN THE MIX</span>
            <span className="ml-auto">CLICK A LANE TO PLAY FROM THERE</span>
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-4 gap-4">
        {[
          [`OUT · ${A.title.toUpperCase()}`, `Bar ${outBar}`],
          [`IN · ${B.title.toUpperCase()}`, `Bar ${inBar}`],
          ["LENGTH", len ? `${len} bars` : "Cut"],
          ["BASS SWAP", len && x.bassSwapOn ? `Bar ${rt.outBar + rt.bassSwapBar + 1}` : "—"],
        ].map(([k, v], i) => (
          <div key={i} className="border-t-2 border-ink pt-2.5">
            <dt className="truncate font-mono text-[10px] tracking-[0.1em] text-ink-3">{k}</dt>
            <dd className="mt-1.5 text-[40px] font-extrabold leading-none tracking-[-0.05em]" data-testid={`shape-stat-${i}`}>{v}</dd>
          </div>
        ))}
      </dl>

      {s.busy && s.phase === "ready" && (
        <p role="status" aria-busy className="flex items-center gap-2.5 rounded-[6px] border-[1.5px] border-ink bg-surface px-4 py-3 text-[15px] font-semibold" data-testid="shape-busy">
          <span aria-hidden className="busy-dot" />Updating the blend… {s.stretched} of {s.stretchTotal} tracks ready
        </p>
      )}
      {msg && (
        <p role="status" className="flex items-center gap-2.5 rounded-[6px] border-[1.5px] border-ink bg-surface px-4 py-3 text-[15px] font-semibold" data-testid="shape-msg">
          <span aria-hidden className="h-2.5 w-2.5 flex-none rounded-full bg-ink" />{msg}
        </p>
      )}

      {unsure.length > 0 && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-[6px] border-[1.5px] border-error-border bg-surface px-4 py-3 text-[15px] font-semibold" data-testid="grid-hint">
          <span aria-hidden className="grid-alert" />
          {unsure.length === 1
            ? `${tracks[unsure[0]].title} has a broken beat, so its grid might be off. Listen: if the kicks flam, nudge it below.`
            : `${tracks[unsure[0]].title} and ${tracks[unsure[1]].title} have broken beats, so their grids might be off. Listen: if the kicks flam, nudge them below.`}
          <button type="button" onClick={showNudge} className="ml-auto text-[14px] font-semibold underline underline-offset-[3px]">Show nudge</button>
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <section className="flex flex-[1_1_300px] flex-col gap-3 rounded-[6px] border border-line bg-surface p-4">
          <h2 className="text-[16px] font-semibold">Move</h2>
          <div role="group" aria-label="Which point to move" className="flex rounded-full bg-[#E2E2DE] p-[3px]">
            {(["out", "in"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={target === k} onClick={() => setTarget(k)} className={`h-9 flex-1 rounded-full text-[14px] font-semibold ${toggle(target === k)}`}>{k === "out" ? "Out point" : "In point"}</button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {([[-8, "Back one phrase", "−8"], [-1, "Back one bar", "−1"], [1, "Forward one bar", "+1"], [8, "Forward one phrase", "+8"]] as const).map(([d, l, t]) => (
              <button key={d} type="button" aria-label={l} onClick={() => void move(d)} className="h-11 rounded-full border-[1.5px] border-ink font-mono text-[11px] font-semibold">{t}</button>
            ))}
          </div>
          <span className="font-mono text-[10px] tracking-[0.08em] text-ink-3">BARS · ← → ON YOUR KEYBOARD, SHIFT FOR A PHRASE</span>
        </section>

        <section className="flex flex-[1_1_260px] flex-col gap-3 rounded-[6px] border border-line bg-surface p-4">
          <h2 className="text-[16px] font-semibold">Length</h2>
          <div className="grid grid-cols-4 gap-1.5">
            {([8, 16, 32, 64] as const).map((n) => {
              const on = x.style === "blend" && x.bars === n;
              return <button key={n} type="button" aria-pressed={on} onClick={() => void run(studio.edit(index, { bars: n, style: "blend" }))} className={`h-11 rounded-full border-[1.5px] border-ink text-[15px] font-extrabold ${toggle(on)}`}>{n}</button>;
            })}
          </div>
          <span className="font-mono text-[10px] tracking-[0.08em] text-ink-3">BARS · LONGER FEELS SMOOTHER</span>
        </section>

        <section className="flex flex-[1_1_300px] flex-col gap-3 rounded-[6px] border border-line bg-surface p-4">
          <h2 className="text-[16px] font-semibold">Style</h2>
          <div className="grid grid-cols-3 gap-1.5">
            {([["blend", "Blend"], ["quick", "Quick"], ["cut", "Cut"]] as const).map(([k, n]) => (
              <button key={k} type="button" aria-pressed={x.style === k} onClick={() => void run(studio.edit(index, k === "quick" ? { style: k, bars: 8 } : { style: k }))} className={`h-11 rounded-full border-[1.5px] border-ink text-[15px] font-semibold ${toggle(x.style === k)}`}>{n}</button>
            ))}
          </div>
          <span className="text-[13px] leading-[1.4] text-ink-3">{HINTS[x.style]}</span>
        </section>

        <section className="flex flex-[1_1_240px] flex-col gap-3 rounded-[6px] bg-[#E2E2DE] p-4">
          <h2 className="text-[16px] font-semibold">Grid looks off?</h2>
          <span className="text-[13px] leading-[1.4] text-ink-3">If the beat lines don&apos;t sit on the kick, put the first beat where you hear it.</span>
          <button type="button" onClick={() => void run(studio.setOne(target === "out" ? x.from : x.to))} className="h-10 self-start rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold">Set the one here</button>
          <span className="font-mono text-[10px] tracking-[0.08em] text-ink-3">{unsure.length ? `CHECK THE GRID · ${unsure.map((i) => tracks[i].title.toUpperCase()).join(" · ")}` : "BOTH GRIDS LOOK SOLID"}</span>
        </section>
      </div>

      <section ref={levelsRef} className="flex scroll-mt-6 flex-col rounded-[6px] border border-line bg-surface" data-testid="levels">
        <button type="button" onClick={() => { setLvOpen(!lvOpen); setTempoOf(null); }} aria-expanded={lvOpen} className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-3 text-left">
          <span className="flex flex-[1_1_260px] flex-col gap-0.5">
            <span className="text-[16px] font-semibold">Level and tempo</span>
            <span className="text-[13px] text-ink-3">Track too quiet, too loud, or beats drifting apart?</span>
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-1.5">
            {[x.from, x.to].map((i) => (
              <span key={i} className="flex items-center gap-2 font-mono text-[10px] tracking-[0.08em] text-ink" data-testid={`level-sum-${i + 1}`}>
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: tracks[i].color }} />
                {i === x.from ? "OUT" : "IN"} · {gainLabel(recipe.tracks[i].gainDb)} · {s.analyses[i].bpm.toFixed(1)} BPM{s.detected[i] != null && " · SET BY YOU"} · GRID {nudgeLabel(nudge(i))}
              </span>
            ))}
          </span>
          <span className="flex h-10 items-center gap-2 rounded-full border-[1.5px] border-ink pl-4 pr-3.5 text-[14px] font-semibold">
            {lvOpen ? "Hide" : "Show"}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={lvOpen ? "rotate-180" : ""}><path d="M6 9l6 6 6-6" /></svg>
          </span>
        </button>
        {lvOpen && (
          <div className="flex flex-col gap-3 border-t border-line px-4 pb-4 pt-1">
            {[x.from, x.to].map((i) => {
              const tr = tracks[i];
              const db = recipe.tracks[i].gainDb;
              return (
                <div key={i} className="flex flex-col gap-2.5 pt-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: tr.color }} />
                    <span className="truncate text-[16px] font-semibold">{tr.title}</span>
                    <span className="font-mono text-[10px] tracking-[0.08em] text-ink-3">{i === x.from ? "OUT" : "IN"}</span>
                  </span>
                  <div className="flex flex-wrap gap-3">
                    <div className="flex min-h-[72px] flex-[1_1_280px] items-center gap-3 rounded-[6px] bg-bg px-4 py-3">
                      <span className="w-[52px] font-mono text-[10px] tracking-[0.08em] text-ink-3">LEVEL</span>
                      <button type="button" aria-label={`Quieter ${tr.title}`} disabled={db <= GAIN_MIN} onClick={() => void studio.setGain(i, db - 1)} className="h-10 w-10 rounded-full border-[1.5px] border-ink bg-surface text-[18px] font-semibold disabled:opacity-40">−</button>
                      <span className="w-[64px] text-center text-[17px] font-extrabold tabular-nums" data-testid={`gain-${i + 1}`}>{gainLabel(db)}</span>
                      <button type="button" aria-label={`Louder ${tr.title}`} disabled={db >= GAIN_MAX} onClick={() => void studio.setGain(i, db + 1)} className="h-10 w-10 rounded-full border-[1.5px] border-ink bg-surface text-[18px] font-semibold disabled:opacity-40">+</button>
                    </div>
                    <div className="flex min-h-[72px] flex-[1_1_280px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[6px] bg-bg px-4 py-3">
                      <span className="w-[52px] font-mono text-[10px] tracking-[0.08em] text-ink-3">TEMPO</span>
                      <span className="text-[17px] font-extrabold tabular-nums">{s.analyses[i].bpm.toFixed(1)} BPM</span>
                      {s.detected[i] != null && (
                        <span className="flex items-center gap-3">
                          <span className="flex h-[22px] items-center rounded-full border-[1.5px] border-ink px-2 font-mono text-[10px] tracking-[0.08em]" data-testid={`set-by-you-${i + 1}`}>SET BY YOU</span>
                          <button type="button" onClick={() => void studio.resetTrackBpm(i)} className="text-[13px] font-semibold underline underline-offset-[3px]" data-testid={`back-${i + 1}`}>Back to {s.detected[i]!.toFixed(1)}</button>
                        </span>
                      )}
                      <button type="button" onClick={() => setTempoOf(tempoOf === i ? null : i)} aria-expanded={tempoOf === i} className="ml-auto h-10 rounded-full border-[1.5px] border-ink bg-surface px-4 text-[14px] font-semibold">Fix tempo</button>
                    </div>
                    <div className={`flex min-h-[72px] flex-[1_1_280px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[6px] bg-bg px-4 py-3 ${unsure.includes(i) ? "shadow-[inset_0_0_0_1.5px_var(--color-error-border)]" : ""}`} data-testid={`grid-${i + 1}`}>
                      <span className="w-[52px] font-mono text-[10px] tracking-[0.08em] text-ink-3">GRID</span>
                      <button type="button" aria-label={`Nudge ${tr.title} earlier`} disabled={nudge(i) <= -NUDGE_MAX_MS} onClick={() => void run(studio.setNudge(i, nudge(i) - NUDGE_STEP_MS))} className="h-10 w-10 rounded-full border-[1.5px] border-ink bg-surface text-[14px] font-semibold disabled:opacity-40">◀</button>
                      <span className="min-w-[72px] text-center text-[17px] font-extrabold tabular-nums" data-testid={`nudge-${i + 1}`}>{nudgeLabel(nudge(i))}</span>
                      <button type="button" aria-label={`Nudge ${tr.title} later`} disabled={nudge(i) >= NUDGE_MAX_MS} onClick={() => void run(studio.setNudge(i, nudge(i) + NUDGE_STEP_MS))} className="h-10 w-10 rounded-full border-[1.5px] border-ink bg-surface text-[14px] font-semibold disabled:opacity-40">▶</button>
                      {unsure.includes(i) && (
                        <span className="flex h-[22px] items-center gap-1.5 rounded-full bg-ink px-2 font-mono text-[10px] tracking-[0.08em] text-bg" data-testid={`check-by-ear-${i + 1}`}>
                          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-error-border shadow-[0_0_6px_1px_rgba(180,50,26,0.8)]" />CHECK BY EAR
                        </span>
                      )}
                      {nudge(i) !== 0 && <button type="button" onClick={() => void run(studio.setNudge(i, 0))} className="ml-auto text-[13px] font-semibold underline underline-offset-[3px]" data-testid={`nudge-reset-${i + 1}`}>Back to auto</button>}
                    </div>
                  </div>
                  {tempoOf === i && (
                    <TempoFix framed bpm={s.analyses[i].bpm} title={tr.title} onSet={(v) => { setTempoOf(null); void studio.setTrackBpm(i, v); }} onCancel={() => setTempoOf(null)} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bleibt unten im Fenster stehen: Hören ist nach jeder Änderung einen Klick entfernt */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-3 border-t-2 border-ink bg-bg pb-5 pt-5" data-testid="shape-bar">
        <button type="button" onClick={() => void run(studio.reset(index))} className="h-11 px-1 text-[15px] font-semibold underline underline-offset-[3px]">Reset to auto</button>
        <span className="font-mono text-[10px] tracking-[0.08em] text-ink-3" data-testid="save-state">{s.save === "saving" ? "SAVING…" : s.save === "saved" ? "SAVED" : s.save === "stale" ? "CHANGED IN ANOTHER TAB · RELOAD" : s.save === "error" ? "NOT SAVED · TRY AGAIN" : ""}</span>
        <button
          type="button"
          disabled={s.phase !== "ready"}
          onClick={() => (mixPlaying ? studio.pause() : void studio.toggleLoop(index))}
          aria-pressed={looping || mixPlaying}
          data-testid="listen"
          aria-busy={s.busy || s.phase !== "ready"}
          className="ml-auto flex h-[58px] min-w-[260px] items-center gap-3 rounded-full border-2 border-ink bg-ink pl-2.5 pr-[22px] text-[16px] font-semibold text-bg disabled:opacity-60"
        >
          <span className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-bg text-ink">
            {looping || mixPlaying ? <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg> : <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>}
          </span>
          {s.phase !== "ready" ? `Stretching… ${s.stretched} of ${s.stretchTotal}` : s.busy ? "Updating…" : looping ? "Stop listening" : mixPlaying ? "Pause the mix" : "Listen to this blend"}
          {(s.busy || s.phase !== "ready") && <span aria-hidden className="busy-dot ml-auto" />}
        </button>
        <button type="button" onClick={onAll} className="flex h-[58px] items-center rounded-full border-2 border-ink px-[26px] text-[16px] font-semibold">Done</button>
      </div>
    </main>
  );
}

