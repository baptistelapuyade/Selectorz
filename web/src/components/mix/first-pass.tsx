"use client";
// 02 First pass (Board MixTimeline): Kennzahlen, Player mit zwei Personen-Spuren und Mix-Spur, Blends, Tracklist.
import { useMemo, useState } from "react";
import type { Studio, StudioState } from "@/lib/mix/studio";
import { usePosition } from "@/lib/mix/studio";
import { barAmps, blendCards, clock, envAt, mixOwner, nowLine, numberWord, sourceBarAt, stretchPct, STRETCH_WARN_PCT, tracklistTimes, type PassTrack } from "@/lib/mix/firstpass";
import { DotGrid } from "./dot-grid";

const OFF = "#222226";
const GUTTER = 46; // „MIX“-Label + Abstand; alle Spuren teilen dieselbe Zeitachse

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
);
const PauseIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>;
const PlayIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>;

export function FirstPass({ studio, s, tracks, onOpen, onBack, onPress, note }: {
  studio: Studio;
  s: StudioState;
  /** in Rezept-Reihenfolge */
  tracks: PassTrack[];
  onOpen: (blend: number) => void;
  onBack: () => void;
  onPress: () => void;
  note: string;
}) {
  const tl = s.timeline!;
  const recipe = s.recipe!;
  const pos = usePosition(studio);
  const titles = tracks.map((t) => t.title);
  const ready = s.phase === "ready";
  const dur = tl.duration;
  const [hint, setHint] = useState("");

  const amps = useMemo(() => s.analyses.map((a) => barAmps(a.bars)), [s.analyses]);
  const cards = blendCards(recipe, tl, titles);
  const times = tracklistTimes(tl);
  const edited = recipe.transitions.filter((t) => t.edited).length;
  const COLS = 280;
  const tAt = (c: number) => ((c + 0.5) / COLS) * dur;
  const sig = `${s.version}:${JSON.stringify(recipe.transitions)}:${recipe.masterBpm}:${recipe.tracks.map((t) => t.gridShiftBeats).join(",")}`;

  const laneColor = (role: "A" | "B") => (r: number, c: number) => {
    const t = tAt(c);
    let color: string | null = null;
    tracks.forEach((tr, i) => {
      if (tr.role !== role) return;
      const bar = sourceBarAt(tl, recipe, s.analyses[i], i, t);
      if (bar === null) return;
      const a = (amps[i][Math.max(0, Math.min(amps[i].length - 1, bar))] ?? 0.5) * envAt(tl.tracks[i].fader, t);
      if (a > 0.02 && Math.abs(r - 4) <= a * 4.4 + 0.2) color = tr.color;
    });
    return color;
  };
  const mixColor = (r: number, c: number) => {
    const o = mixOwner(tl, tAt(c), r, c);
    return o === null ? null : tracks[o].color;
  };

  const labels = (role: "A" | "B") => tracks.map((tr, i) => ({ tr, i })).filter((x) => x.tr.role === role).map(({ tr, i }) => {
    const pct = stretchPct(recipe.tracks[i].bpm, recipe.masterBpm);
    return { left: (tl.tracks[i].mixStart / dur) * 100, text: `${String(i + 1).padStart(2, "0")} ${tr.title.toUpperCase()}`, color: tr.color, stretch: Math.abs(pct) >= STRETCH_WARN_PCT ? `${pct > 0 ? "+" : "−"}${Math.round(Math.abs(pct))} % STRETCH` : null };
  });
  const roleA = tracks.find((t) => t.role === "A")?.color ?? "#8C93FF";
  const roleB = tracks.find((t) => t.role === "B")?.color ?? "#F0532A";

  const ticks: number[] = [];
  for (let m = 0; m * 300 < dur - 60; m++) ticks.push(m * 300);
  const seek = (x: number) => void studio.playFrom(Math.max(0, Math.min(dur, x * dur)));
  const playhead = Math.max(0, Math.min(1, pos / dur));
  const rightLine = s.phase === "stretching" || s.busy ? `STRETCHING TO ${Math.round(recipe.masterBpm)} BPM · ${s.stretched} OF ${s.stretchTotal}` : nowLine(tl, pos, titles);

  return (
    <main className="mx-auto hidden w-full max-w-[1440px] flex-col gap-8 px-12 pb-16 pt-6 md:flex" data-testid="first-pass" data-phase={s.phase}>
      <div className="flex flex-wrap items-end gap-x-12 gap-y-6">
        <div className="flex flex-[999_1_520px] flex-col gap-3.5">
          <p className="label-mono text-[11px] text-ink-3">STEP 02 · BUILT FROM YOUR {numberWord(tracks.length).toUpperCase()} TRACKS</p>
          <h1 className="text-[96px] font-extrabold leading-[0.86] tracking-[-0.055em]">Here&apos;s your<br />first pass.</h1>
        </div>
        <dl className="flex flex-[1_1_460px] flex-wrap justify-end gap-y-4">
          {[
            ["LENGTH", clock(dur), ""],
            ["MASTER TEMPO", String(Math.round(recipe.masterBpm)), "BPM"],
            ["BLENDS", String(tl.transitions.length), edited ? "EDITED" : "AUTO"],
          ].map(([k, v, u], i) => (
            <div key={k} className={`flex flex-col gap-2 border-l border-field-border ${i === 2 ? "pl-8" : "px-8"}`}>
              <dt className="font-mono text-[10px] tracking-[0.1em] text-ink-3">{k}</dt>
              <dd className="text-[44px] font-extrabold leading-none tracking-[-0.045em]" data-testid={`stat-${i}`}>{v}{u && <span className="ml-1.5 font-mono text-[11px] font-medium tracking-[0.08em]">{u}</span>}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="rounded-[14px] border border-line bg-surface p-1.5">
        <div className="flex flex-col gap-3.5 rounded-[9px] bg-ink px-[22px] pb-[22px] pt-5 text-bg">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <button
              type="button"
              disabled={!ready}
              aria-busy={!ready}
              onClick={() => (s.playing ? studio.pause() : void studio.play())}
              className="flex h-12 items-center gap-3 rounded-full border-2 border-bg bg-bg pl-2 pr-[22px] text-[15px] font-semibold text-ink"
              data-testid="pass-play"
            >
              <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-ink text-bg">{s.playing ? <PauseIcon /> : <PlayIcon />}</span>
              {!ready ? `Stretching… ${s.stretched} of ${s.stretchTotal}` : s.playing ? "Pause" : "Play"}
              {!ready && <span aria-hidden className="busy-dot" />}
            </button>
            <span className="text-[28px] font-extrabold tracking-[-0.04em]">{clock(pos)} <span className="text-[#77777D]">/ {clock(dur)}</span></span>
            <span className="ml-auto font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC]" data-testid="now-line">{rightLine}</span>
          </div>

          <div className="relative flex flex-col gap-1.5 pt-1">
            {(["A", "B"] as const).map((role, k) => (
              <div key={role} className={`flex flex-col gap-1.5 ${k ? "mt-1.5" : ""}`} style={{ paddingLeft: GUTTER }}>
                {k === 1 && <DotGrid cols={COLS} rows={9} pitch={5} dot={3} off={OFF} colorAt={laneColor(role)} sig={sig + role} onPick={seek} />}
                <div className="relative h-[18px]" aria-hidden>
                  {labels(role).map((l) => (
                    <span key={l.text} className="absolute top-0.5 flex items-center gap-2 whitespace-nowrap font-mono text-[10px] tracking-[0.06em]" style={{ left: `${l.left}%`, color: l.color }}>
                      {l.text}
                      {l.stretch && <span className="flex h-[18px] items-center rounded-full border-[1.5px] px-2 text-[9px] tracking-[0.08em]" style={{ borderColor: roleB, color: roleB }}>{l.stretch}</span>}
                    </span>
                  ))}
                </div>
                {k === 0 && <DotGrid cols={COLS} rows={9} pitch={5} dot={3} off={OFF} colorAt={laneColor(role)} sig={sig + role} onPick={seek} />}
              </div>
            ))}
            <div className="mt-1.5 flex items-center gap-2.5">
              <span className="w-9 flex-none font-mono text-[9px] tracking-[0.1em] text-[#A6A6AC]">MIX</span>
              <div className="flex-1"><DotGrid cols={COLS} rows={5} pitch={5} dot={3} off={OFF} colorAt={mixColor} sig={sig + "mix"} onPick={seek} /></div>
            </div>
            <div className="relative h-3 font-mono text-[9px] tracking-[0.08em] text-[#77777D]" style={{ marginLeft: GUTTER }} aria-hidden>
              {ticks.map((t) => <span key={t} className="absolute" style={{ left: `${(t / dur) * 100}%` }}>{clock(t)}</span>)}
              <span className="absolute right-0">{clock(dur)}</span>
            </div>
            <div className="pointer-events-none absolute bottom-[30px] top-0" style={{ left: `calc(${GUTTER}px + (100% - ${GUTTER}px) * ${playhead})` }} aria-hidden>
              <span className="absolute inset-y-0 w-0.5 bg-bg" />
              <span className="absolute -bottom-[22px] -left-6 flex h-[18px] items-center rounded-full bg-bg px-1.5 font-mono text-[9px] font-semibold text-ink">{clock(pos)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-10">
        <section className="flex min-w-0 flex-[999_1_640px] flex-col gap-4">
          <h2 className="flex items-center gap-2.5 border-t-2 border-ink pt-3">
            <span className="flex h-[22px] items-center rounded-full bg-ink px-2 font-mono text-[10px] font-medium text-bg">{String(tl.transitions.length).padStart(2, "0")}</span>
            <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">Blends</span>
            <span className="ml-auto font-mono text-[10px] font-medium tracking-[0.1em] text-ink-3">OPEN ONE TO SHAPE IT</span>
          </h2>
          <ul className="flex flex-wrap gap-2.5">
            {cards.map((b) => {
              const from = tracks[b.from].color;
              const to = tracks[b.to].color;
              const warn = b.chip === "CHECK TEMPO";
              return (
                <li key={b.index} className="min-w-0 flex-[1_1_160px]">
                  <button
                    type="button"
                    onClick={() => onOpen(b.index)}
                    data-testid={`blend-${b.index + 1}`}
                    className={`flex h-full w-full flex-col gap-3 rounded-[6px] bg-surface p-3.5 text-left ${warn ? "border-2 border-ink" : "border border-line"}`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full" style={{ background: from }} aria-hidden />
                      <span className="text-[28px] font-extrabold leading-none tracking-[-0.04em]">{b.label}</span>
                      <span className="h-3 w-3 rounded-full" style={{ background: to }} aria-hidden />
                    </span>
                    <DotGrid cols={48} rows={4} pitch={3} dot={2} colorAt={(r, c) => ((c + 0.5) / 48 > ([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(r % 4) * 4 + (c % 4)] + 0.5) / 16 ? to : from)} sig={from + to} />
                    <span className="font-mono text-[10px] tracking-[0.08em] text-ink-3">{b.meta}</span>
                    <span className={`flex h-[22px] items-center self-start rounded-full px-2 font-mono text-[9px] font-semibold tracking-[0.08em] ${b.chip === "EDITED BY YOU" ? "bg-ink text-bg" : "text-ink"}`} style={{ background: warn ? roleB : b.chip === "AUTO" ? "#E2E2DE" : undefined }}>{b.chip}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <h2 className="flex items-center gap-2.5 border-t-2 border-ink pt-3">
            <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">Tracklist</span>
            <span className="ml-auto font-mono text-[10px] font-medium tracking-[0.1em] text-ink-3">TIMES UPDATE AS YOU SHAPE</span>
          </h2>
          <ol className="flex flex-col" data-testid="tracklist">
            {tracks.map((t, i) => (
              <li key={t.id} className="flex min-h-12 items-center gap-3.5 border-b border-line">
                <span className="w-16 flex-none text-[18px] font-extrabold tracking-[-0.03em]">{clock(times[i])}</span>
                <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: t.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{t.title}</span>
                <span className="truncate text-[13px] text-ink-3">{t.artist}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t-2 border-ink pt-5">
        <button type="button" onClick={onBack} className="text-[15px] font-semibold underline underline-offset-[3px]">Back to records</button>
        <span className="ml-auto text-[14px] text-ink-3">{note || hint || "Happy with it? You can still shape blends later."}</span>
        <button
          type="button"
          onClick={() => { setHint(""); onPress(); }}
          className="flex h-[58px] min-w-[260px] items-center justify-between rounded-full border-2 border-ink bg-ink px-[22px] text-[16px] font-semibold text-bg"
          style={{ boxShadow: `-6px 0 22px ${roleA}73, 6px 0 22px ${roleB}59` }}
        >
          Press it <Arrow />
        </button>
      </div>
    </main>
  );
}
