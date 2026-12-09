"use client";
// Mix auf der Selection-Seite (Boards DeskSelectionMix_V2Punkte, SelectionMix3, PO 08.12.):
// „All six, as one mix.“ mit Punkte-Raster. Play lädt erst dann den Player der Plattform, ein Klick auf einen
// Track springt an seine Stelle im Mix.
import { useMemo } from "react";
import { useEmbed } from "@/components/mix/embed";
import { firstName, type Role } from "@/lib/chains";
import { clockLong } from "@/lib/mix/press";
import { blendMarks, mixRaster, mixSpans, type MixSpan } from "@/lib/mix/raster";
import { PROVIDER_LABEL, providerOf } from "@/lib/profile";
import type { SelEntry, SelMix, SelPerson } from "@/lib/selection";

const Play = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>;

function Raster({ spans, len, cols, rows, size, gap, col, onJump }: { spans: MixSpan[]; len: number; cols: number; rows: number; size: number; gap: number; col: Record<Role, string>; onJump: (s: MixSpan) => void }) {
  const cells = useMemo(() => mixRaster(spans, len, cols, rows), [spans, len, cols, rows]);
  return (
    <div className="relative">
      <div aria-hidden className="grid justify-between" style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, rowGap: gap }}>
        {cells.map((c, i) => <span key={i} className="rounded-full" style={{ width: size, height: size, background: c.on ? col[c.role] : "var(--color-night-line)" }} />)}
      </div>
      <div className="absolute inset-0 flex">
        {spans.map((s) => (
          <button key={s.position} type="button" onClick={() => onJump(s)} aria-label={`Jump to ${s.title}, ${clockLong(s.start)}`} data-testid={`mix-jump-${s.position}`}
            className="h-full cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-t1" style={{ flex: `${Math.max(1, s.end - s.start)} 1 0` }} />
        ))}
      </div>
    </div>
  );
}

export function MixBlock({ mix, entries, people, col }: { mix: SelMix; entries: SelEntry[]; people: SelPerson[]; col: Record<Role, string> }) {
  const len = mix.length_s ?? 0;
  const spans = useMemo(() => mixSpans(entries, mix.cues, len), [entries, mix.cues, len]);
  const marks = useMemo(() => blendMarks(spans, mix.blends, len), [spans, mix.blends, len]);
  const p = useEmbed(mix.link);
  const service = PROVIDER_LABEL[providerOf(mix.link)] ?? "SoundCloud";
  const mixer = people.find((x) => x.role === mix.mixer_role) ?? null;
  const other = people.find((x) => x.role !== mix.mixer_role) ?? null;
  const by = mixer && other ? `MIXED BY ${firstName(mixer.name).toUpperCase()} · APPROVED BY ${firstName(other.name).toUpperCase()}` : "MIXED AND APPROVED BY BOTH";
  const head = (big: boolean) => (
    <button type="button" onClick={() => p.seek(0)} aria-label={`Load the ${service} player and play the mix`} data-testid="mix-play"
      className="flex flex-none items-center justify-center rounded-full bg-night-t1 text-ink"
      style={{ width: big ? 64 : 52, height: big ? 64 : 52, boxShadow: `-8px 0 24px ${col.A}73, 8px 0 24px ${col.B}66` }}>
      <Play size={big ? 22 : 18} />
    </button>
  );
  const consent = `PLAY LOADS THE ${service.toUpperCase()} PLAYER · DATA GOES TO ${service.toUpperCase()}`;

  return (
    <section aria-labelledby="mix-h" data-testid="selection-mix" className="mt-8 rounded-[18px] bg-night-bg px-4 pb-2 pt-[18px] text-night-t1 md:mt-[72px] md:rounded-[20px] md:px-8 md:pb-[30px] md:pt-7">
      {/* Kopf */}
      <div className="flex items-center gap-3.5 md:gap-5">
        <span className="md:hidden">{head(false)}</span>
        <span className="hidden md:block">{head(true)}</span>
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[10px] tracking-[0.12em] text-night-t2 md:text-[11px]"><span className="md:hidden">THE MIX · {clockLong(len)}</span><span className="hidden md:inline">THE MIX · {by}</span></div>
          <h2 id="mix-h" className="mt-1 text-[26px] font-extrabold leading-[0.95] tracking-[-0.045em] md:mt-1.5 md:text-[40px] md:tracking-[-0.05em]">All {spans.length === 6 ? "six" : spans.length}, as one mix.</h2>
        </div>
        <div className="hidden text-right md:block">
          <div className="text-[40px] font-extrabold leading-[0.95] tracking-[-0.05em]">{clockLong(len)}</div>
          <div className="mt-1.5 font-mono text-[11px] tracking-[0.12em] text-night-t2">{spans.length} TRACKS · {marks.length} BLENDS</div>
        </div>
      </div>
      <div className="mt-1.5 font-mono text-[10px] tracking-[0.1em] text-night-t2 md:hidden">{by}</div>

      {p.iframe && <div className="mt-4 md:mt-5">{p.iframe}</div>}

      {/* Raster mit Blend-Marken */}
      <div className="relative mt-1 pt-[18px] md:mt-[26px]">
        {marks.map((b) => (
          <span key={b.n} className="absolute top-0 -translate-x-1/2 font-mono text-[9px] tracking-[0.1em] text-night-t2" style={{ left: `${b.pct}%` }}>B{b.n}</span>
        ))}
        <div className="md:hidden"><Raster spans={spans} len={len} cols={38} rows={6} size={6} gap={2} col={col} onJump={(s) => p.seek(s.start)} /></div>
        <div className="hidden md:block"><Raster spans={spans} len={len} cols={124} rows={9} size={6} gap={3} col={col} onJump={(s) => p.seek(s.start)} /></div>
        {/* Desktop: Tracks unter dem Raster in ihrer Länge */}
        <div className="mt-3 hidden gap-[3px] md:flex">
          {spans.map((s) => (
            <button key={s.position} type="button" onClick={() => p.seek(s.start)} className="flex min-w-0 flex-col gap-[3px] text-left" style={{ flex: `${Math.max(1, s.end - s.start)} 1 0` }}>
              <span className="font-mono text-[10px] tracking-[0.08em] text-night-t2">{clockLong(s.start)}</span>
              <span className="truncate text-[14px] font-semibold"><span className="mr-1.5 inline-block h-[7px] w-[7px] rounded-full" style={{ background: col[s.role] }} />{s.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Handy: Liste zum Springen */}
      <div className="mt-3.5 font-mono text-[10px] tracking-[0.12em] text-night-t2 md:hidden">JUMP TO A TRACK</div>
      <ol className="m-0 mt-1.5 list-none p-0 md:hidden">
        {spans.map((s) => (
          <li key={s.position}>
            <button type="button" onClick={() => p.seek(s.start)} className="flex h-11 w-full items-center gap-2.5 border-t border-night-line text-left">
              <span className="w-10 font-mono text-[10px] text-night-t2">{clockLong(s.start)}</span>
              <span className="h-2 w-2 flex-none rounded-full" style={{ background: col[s.role] }} />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{s.title} <span className="font-normal text-night-t2">· {s.artist}</span></span>
            </button>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-1 border-t border-night-line pb-2.5 pt-3 font-mono text-[10px] leading-[1.5] tracking-[0.06em] text-night-t2 md:mt-5 md:flex-row md:justify-between md:gap-5 md:pb-0 md:pt-3.5 md:text-[11px] md:tracking-[0.08em]">
        <span className="hidden md:inline">CLICK A TRACK TO JUMP THERE IN THE MIX</span>
        <span>{consent}</span>
      </div>
    </section>
  );
}
