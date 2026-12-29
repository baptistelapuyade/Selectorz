"use client";

import Link from "next/link";
import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import {
  crateSlots,
  filterCount,
  filterCrate,
  usedFilters,
  formatTime,
  markOf,
  MOMENT_SHORT,
  nameSizeDesk,
  sleeveOf,
  waveOf,
  type CrateRecord,
  type Filter,
  type PublicV10,
} from "@/lib/profile-v10/crate";
import { DjArt, Wave } from "./sleeve";
import { embedUrl as embedSrc, type Player } from "./use-player";

// Desktop-Kopf mit 3D-Kiste (Board Kopf_v5e8_LookingFor). Werte aus dem Quelltext des Boards.
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const GLOW_FRONT = "-18px 0 46px rgba(140,147,255,0.6), 18px 0 46px rgba(240,83,42,0.5), 0 34px 70px rgba(17,17,17,0.3)";
const GLOW_SIDE = "-8px 0 24px rgba(140,147,255,0.45), 8px 0 24px rgba(240,83,42,0.35), 0 12px 30px rgba(17,17,17,0.2)";
const CTA_GLOW = "-6px 0 22px rgba(140,147,255,0.45), 6px 0 22px rgba(240,83,42,0.35)";
const mono: CSSProperties = { fontFamily: "var(--font-mono)" };

type Back = { kicker: string; title: string; size: string; bg: string; fg: string; rows: { k: string; v: string }[] };

function djBack(p: PublicV10): Back {
  const len = p.display_name.length;
  const rows = [
    { k: "SOUND", v: p.genres.join(", ") },
    { k: "BASED", v: p.city },
  ].filter((r) => r.v);
  return { kicker: "SIDE B · ABOUT", title: p.display_name, size: `${Math.max(26, Math.min(56, Math.floor(250 / (Math.min(len, 14) * 0.66))))}px`, bg: p.accent, fg: "#111111", rows };
}

function recBack(r: CrateRecord): Back {
  const c = sleeveOf(r.id);
  const rows = [
    { k: "ARTIST", v: r.artist },
    { k: "LABEL", v: [r.label, r.cat].filter(Boolean).join(" · ") },
    { k: "YEAR", v: r.year },
  ].filter((x) => x.v);
  return { kicker: `${MOMENT_SHORT[r.moment]} · ${r.fmt === "vinyl" ? "VINYL" : "DIGITAL"} · LINER NOTES`, title: r.note || r.title, size: "28px", bg: c.bg, fg: c.fg, rows };
}

export function DeskHead({ p, pl, motion, share, embedHere }: { p: PublicV10; pl: Player; motion: boolean; share: ReactNode; embedHere: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selState, setSel] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [kbd, setKbd] = useState(false);
  const list = filterCrate(p.crate, filter);
  const { slots, djIndex } = crateSlots(list);
  const sel = selState === null ? djIndex : Math.min(selState, slots.length - 1);
  const front = slots[sel];
  const loaded = pl.loaded;
  const discOutFront = !!loaded && !front.dj && front.rec.id === loaded.id;

  const select = (i: number) => {
    const s = slots[i];
    if (pl.playing && s && !s.dj) putOn(s.rec, i);
    else {
      setSel(i);
      setFlipped(false);
    }
  };
  const putOn = (r: CrateRecord, at?: number) => {
    const li = at ?? slots.findIndex((x) => !x.dj && x.rec.id === r.id);
    setSel(li >= 0 ? li : sel);
    setFlipped(false);
    pl.putOn(r);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!kbd) setKbd(true);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      select(Math.min(slots.length - 1, sel + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      select(Math.max(0, sel - 1));
    } else if (e.key === "Enter" || e.key === "f") {
      e.preventDefault();
      setFlipped(!flipped);
    } else if (e.key === " ") {
      e.preventDefault();
      if (!front.dj) putOn(front.rec, sel);
    }
  };
  const togglePlay = () => {
    if (front.dj) {
      if (pl.playing) return pl.pause();
      const nb = slots[sel + 1] && !slots[sel + 1].dj ? slots[sel + 1] : slots[sel - 1];
      if (nb && !nb.dj) putOn(nb.rec, sel + 1 < slots.length && !slots[sel + 1].dj ? sel + 1 : sel - 1);
      return;
    }
    if (!loaded || (front.rec.id !== loaded.id && !pl.playing)) return putOn(front.rec, sel);
    pl.toggle();
  };

  const trans = motion ? `transform 0.6s ${EASE}, left 0.6s ${EASE}, opacity 0.4s ease` : "none";
  const discTrans = !motion ? "none" : flipped ? "left 0.3s ease-in, opacity 0.15s linear 0.22s" : `opacity 0.01s linear 0.6s, left 0.5s ${EASE} 0.62s`;
  const innerTrans = !motion ? "none" : flipped ? `transform 0.6s ${EASE} 0.3s` : `transform 0.6s ${EASE}`;
  const digital = !!loaded && loaded.fmt === "digital";
  const dur = pl.duration;
  const t = pl.t;
  const ringOffset = dur ? Math.round(1232 * (1 - Math.min(1, t / dur))) : 1232;
  const sc = pl.kind === "link";
  const bc = pl.kind === "bandcamp";
  const frontBack = front.dj ? djBack(p) : recBack(front.rec);

  return (
    <div className="hidden md:block">
      <header className="border-b border-line">
        <div className="mx-auto flex h-[88px] max-w-[1440px] items-center justify-between" style={{ padding: "0 clamp(20px, 4vw, 56px)" }}>
        <Link href="/" className="text-[34px] font-extrabold tracking-[-0.06em] no-underline">Selectorz</Link>
        <div className="flex items-center gap-3.5">
          <span className="text-[12px] tracking-[0.1em] text-ink-3" style={mono}>@{p.handle}</span>
          {share}
        </div>
        </div>
      </header>

      <section className="text-center" style={{ padding: "48px clamp(20px, 4vw, 56px) 0" }}>
        <h1 className="mx-auto max-w-[1100px] font-extrabold tracking-[-0.06em] [overflow-wrap:anywhere]" style={{ fontSize: nameSizeDesk(p.display_name), lineHeight: 0.95, paddingBottom: "0.06em" }}>
          {p.display_name}
        </h1>
        <div role="group" aria-label="Filter the crate" className="mt-7 flex flex-wrap justify-center gap-2">
          {usedFilters(p.crate).map((f) => {
            const on = f.id === filter;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setFilter(f.id);
                  setSel(null);
                  setFlipped(false);
                }}
                className="min-h-10 cursor-pointer rounded-full px-4 text-[12px] uppercase tracking-[0.08em]"
                style={{ ...mono, background: on ? "#111111" : "transparent", color: on ? "#F3F1EC" : "#111111", border: `1.5px solid ${on ? "#111111" : "var(--color-field-border)"}` }}
              >
                {f.label}
                <sup className="ml-[3px] text-[9px]">{filterCount(p.crate, f.id)}</sup>
              </button>
            );
          })}
        </div>
      </section>

      {motion ? (
        <div className="relative mx-auto max-w-[1440px]">
          <div role="group" tabIndex={0} aria-label="Crate. Arrow keys to dig, Enter to flip, Space to play." onKeyDown={onKey} className="relative h-[470px]" style={{ perspective: 1800, outlineOffset: -6 }}>
            {slots.map((s, i) => {
              const d = i - sel;
              const ad = Math.abs(d);
              let x = 0;
              let tf = s.dj ? "translateZ(90px) scale(1.1) rotateY(0deg)" : "translateZ(60px) rotateY(0deg)";
              if (d !== 0) {
                const sg = d > 0 ? 1 : -1;
                x = 225 + (ad - 1) * 96;
                if (d > 0 && discOutFront) x += 130;
                x = sg * x;
                tf = `translate3d(0px, 0px, ${-ad * 40}px) rotateY(${-sg * 32}deg)`;
              }
              const op = ad > 3 ? 0 : 1;
              const isFront = d === 0;
              const isLoaded = !s.dj && !!loaded && s.rec.id === loaded.id;
              const c = s.dj ? { bg: p.accent, fg: "#111111" } : sleeveOf(s.rec.id);
              const back = s.dj ? djBack(p) : recBack(s.rec);
              const key = s.dj ? "dj" : s.rec.id;
              return (
                <div
                  key={key}
                  className="absolute top-[60px] h-[290px] w-[290px]"
                  style={{ left: `calc(50% - 145px + ${x}px)`, transformStyle: "preserve-3d", transform: tf, opacity: op, zIndex: 100 - ad, pointerEvents: op === 0 ? "none" : "auto", transition: trans }}
                >
                  {isLoaded && (
                    <div
                      aria-hidden="true"
                      className="absolute top-[10px] h-[270px] w-[270px] rounded-full"
                      style={{
                        left: isFront && !flipped ? 150 : 10,
                        opacity: isFront && flipped ? 0 : 1,
                        transform: "translateZ(-2px)",
                        transition: discTrans,
                        boxShadow: `-24px 0 60px rgba(140,147,255,${pl.playing ? "0.55" : "0.35"}), 24px 0 60px rgba(240,83,42,${pl.playing ? "0.45" : "0.28"})`,
                      }}
                    >
                      <div
                        className="absolute inset-0 rounded-full"
                        style={{
                          background: digital
                            ? "radial-gradient(circle, #1A1A1D 0 40%, transparent 40%), conic-gradient(from 20deg, #2E2E33, #45454B, #26262A, #3C3C42, #2A2A2F, #46464C, #2E2E33)"
                            : "repeating-radial-gradient(circle, #111111 0 2px, #1D1D21 2px 4px)",
                          animation: pl.playing && motion ? "szSpin 1.8s linear infinite" : "none",
                        }}
                      >
                        <div className="absolute inset-0 rounded-full" style={{ background: "linear-gradient(135deg, rgba(255,255,255,0.10) 0%, transparent 30%, transparent 70%, rgba(255,255,255,0.06) 100%)" }} />
                        {!digital && (
                          <div className="absolute left-1/2 top-1/2 -ml-12 -mt-12 flex h-24 w-24 items-end justify-center rounded-full pb-3.5 text-center text-[8px] tracking-[0.08em]" style={{ ...mono, background: c.bg, color: c.fg }}>
                            {s.dj ? "" : markOf(s.rec.title)}
                          </div>
                        )}
                        {digital && (
                          <>
                            <div className="absolute inset-0 rounded-full" style={{ background: "repeating-conic-gradient(from 0deg, rgba(242,242,240,0.38) 0deg 1.2deg, transparent 1.2deg 6deg)", WebkitMaskImage: "radial-gradient(circle, transparent 0 80%, #000 80.5% 90%, transparent 90.5%)", maskImage: "radial-gradient(circle, transparent 0 80%, #000 80.5% 90%, transparent 90.5%)" }} />
                            <div className="absolute left-1/2 top-[10px] -ml-[5px] h-[10px] w-[10px] rounded-full" style={{ background: p.accent }} />
                          </>
                        )}
                      </div>
                      {digital && (
                        <div className="absolute left-1/2 top-1/2 h-[38%] w-[38%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#0B0B0C]" style={{ boxShadow: "inset 0 0 0 2px #34343A, 0 0 0 5px #1A1A1D" }}>
                          <div className="absolute inset-[6px] rounded-full" style={{ background: `conic-gradient(from ${Math.round((t * 24) % 360)}deg, ${p.accent} 0deg 22deg, transparent 22deg 360deg), repeating-conic-gradient(#3A3A40 0deg 6deg, transparent 6deg 10deg)`, WebkitMaskImage: "radial-gradient(circle, transparent 0 74%, #000 75%)", maskImage: "radial-gradient(circle, transparent 0 74%, #000 75%)" }} />
                          <div className="absolute inset-[24%] flex flex-col items-center justify-center gap-px rounded-full bg-[#141417]" style={mono}>
                            <span className="text-[7px] tracking-[0.12em] text-night-t3">{pl.playing ? "PLAY" : "CUE"}</span>
                            <span className="text-[13px] font-semibold text-night-t1">{formatTime(t)}</span>
                            {dur > 0 && <span className="text-[7px]" style={{ color: p.accent }}>-{formatTime(dur - t)}</span>}
                          </div>
                        </div>
                      )}
                      {!digital && <div className="absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full bg-day-ground" />}
                      <svg width="270" height="270" viewBox="0 0 400 400" className="absolute -inset-2" style={{ width: "calc(100% + 16px)", height: "calc(100% + 16px)", transform: "rotate(-90deg)" }}>
                        <circle cx="200" cy="200" r="196" fill="none" stroke="#D2D2CE" strokeWidth="3" />
                        <circle cx="200" cy="200" r="196" fill="none" stroke={p.accent} strokeWidth="5" strokeLinecap="round" strokeDasharray="1232" strokeDashoffset={ringOffset} />
                      </svg>
                    </div>
                  )}
                  <div className="absolute inset-0" style={{ transformStyle: "preserve-3d", transform: isFront && flipped ? "rotateY(180deg)" : "rotateY(0deg)", transition: innerTrans }}>
                    <button
                      type="button"
                      onClick={() => (isFront ? setFlipped(!flipped) : select(i))}
                      aria-label={s.dj ? `${p.display_name}, profile sleeve. Click to flip.` : `${s.rec.title} by ${s.rec.artist}${isFront ? ". Click to flip." : ". Click to pull it out."}`}
                      className={`absolute inset-0 cursor-pointer overflow-hidden rounded-[3px] border-0 p-0 text-left [backface-visibility:hidden] ${isFront ? "" : "sz-pick"}`}
                      style={{ background: c.bg, color: c.fg, boxShadow: s.dj ? (isFront ? GLOW_FRONT : GLOW_SIDE) : isFront ? "0 34px 70px rgba(17,17,17,0.3)" : "0 12px 30px rgba(17,17,17,0.2)" }}
                    >
                      {s.dj ? (
                        <>
                          <DjArt accent={p.accent} photo={p.photo_path} style={p.photo_style} />
                          <div className="absolute left-3.5 right-3.5 top-3 flex justify-between text-[10px] tracking-[0.1em] text-ink" style={mono}>
                            <span>SELECTORZ</span>
                            <span>SIDE A</span>
                          </div>
                          <div className="absolute bottom-3 left-3.5 max-w-[250px] bg-ink px-2.5 py-1.5 text-[18px] font-extrabold tracking-[-0.03em] text-night-t1">{p.display_name}</div>
                        </>
                      ) : (
                        <div className="flex h-full flex-col justify-between p-4">
                          <div className="flex justify-between text-[10px] uppercase tracking-[0.08em]" style={mono}>
                            <span>{s.rec.label}</span>
                            <span>{s.rec.cat}</span>
                          </div>
                          {s.rec.fmt === "vinyl" ? (
                            <div className="text-[64px] font-extrabold tracking-[-0.06em]" style={{ lineHeight: 0.85 }}>{markOf(s.rec.title)}</div>
                          ) : (
                            <Wave heights={waveOf(s.rec.id)} height={70} />
                          )}
                          <div>
                            <div className="mb-1.5 text-[10px] tracking-[0.1em]" style={mono}>
                              {[MOMENT_SHORT[s.rec.moment], s.rec.year, s.rec.fmt === "vinyl" ? "VINYL" : "DIGITAL"].filter(Boolean).join(" · ")}
                            </div>
                            <div className="text-[24px] font-extrabold tracking-[-0.035em]" style={{ lineHeight: 1 }}>{s.rec.title}</div>
                          </div>
                        </div>
                      )}
                    </button>
                    <div className="absolute inset-0 rounded-[3px] [backface-visibility:hidden]" style={{ transform: "rotateY(180deg)", background: back.bg, color: back.fg, boxShadow: "0 34px 70px rgba(0,0,0,0.35)" }}>
                      <div className="relative flex h-full flex-col justify-end gap-2.5 p-4">
                        {!s.dj && s.rec.fmt === "digital" && (
                          <div className="absolute left-4 right-4 top-4">
                            <Wave heights={waveOf(s.rec.id)} height={56} opacity={0.85} />
                          </div>
                        )}
                        <div className="text-[10px] tracking-[0.1em]" style={mono}>{back.kicker}</div>
                        <div className="font-extrabold uppercase tracking-[-0.05em] [overflow-wrap:anywhere]" style={{ fontSize: back.size, lineHeight: 0.9 }}>{back.title}</div>
                        <div className="flex flex-col">
                          {back.rows.map((r) => (
                            <div key={r.k} className="flex justify-between gap-2.5 py-[5px] text-[13px]" style={{ borderTop: "1.5px solid currentColor" }}>
                              <span className="text-[10px] tracking-[0.1em]" style={mono}>{r.k}</span>
                              <span className="text-right font-extrabold">{r.v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      {!s.dj && s.rec.fmt === "vinyl" && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute left-[50px] top-[-150px] h-60 w-60 rounded-full"
                          style={{
                            background: "repeating-radial-gradient(circle, rgba(255,255,255,0.22) 0 1px, rgba(17,17,17,0.035) 1px 3px), linear-gradient(135deg, rgba(255,255,255,0.55) 0%, rgba(235,238,236,0.30) 40%, rgba(255,255,255,0.15) 65%, rgba(220,226,223,0.38) 100%)",
                            border: "1px solid rgba(17,17,17,0.14)",
                            boxShadow: "0 8px 24px rgba(17,17,17,0.12), inset 0 0 0 10px rgba(255,255,255,0.14)",
                          }}
                        >
                          <div className="absolute left-1/2 top-1/2 -ml-10 -mt-10 flex h-20 w-20 items-center justify-center rounded-full" style={{ background: p.accent, opacity: 0.9 }}>
                            <span className="h-2 w-2 rounded-full bg-ink" />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="absolute left-0 right-0 top-[410px] z-[150] flex justify-center">
              <button type="button" onClick={() => setFlipped(!flipped)} className="min-h-9 cursor-pointer rounded-full border-[1.5px] border-field-border bg-day-ground px-4 text-[10px] tracking-[0.12em] text-ink" style={mono}>
                {flipped ? "↻ FLIP BACK" : "↻ FLIP THE SLEEVE"}
              </button>
            </div>
          </div>
          <Arrow side="left" onClick={() => select(Math.max(0, sel - 1))} />
          <Arrow side="right" onClick={() => select(Math.min(slots.length - 1, sel + 1))} />
        </div>
      ) : (
        <div className="mx-auto mt-8 max-w-[760px]" style={{ padding: "0 clamp(20px, 4vw, 56px)" }}>
          <div className="flex flex-col gap-3.5 rounded-[18px] p-6 text-left" style={{ background: frontBack.bg, color: frontBack.fg }}>
            <div className="text-[11px] tracking-[0.1em]" style={mono}>{frontBack.kicker}</div>
            <div className="text-[44px] font-extrabold uppercase tracking-[-0.05em]" style={{ lineHeight: 0.92 }}>{frontBack.title}</div>
            <div className="grid grid-cols-3 gap-3">
              {frontBack.rows.map((r) => (
                <div key={r.k} className="pt-2" style={{ borderTop: "1.5px solid currentColor" }}>
                  <div className="text-[10px] tracking-[0.1em]" style={mono}>{r.k}</div>
                  <div className="mt-1 font-extrabold">{r.v}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => select(Math.max(0, sel - 1))} className="min-h-11 cursor-pointer rounded-full border-[1.5px] border-current bg-transparent px-[18px] font-semibold text-inherit">Previous</button>
              <button type="button" onClick={() => select(Math.min(slots.length - 1, sel + 1))} className="min-h-11 cursor-pointer rounded-full border-[1.5px] border-current bg-transparent px-[18px] font-semibold text-inherit">Next</button>
            </div>
          </div>
        </div>
      )}

      {/* Player unter der Kiste */}
      <div className="flex flex-col items-center gap-3 text-center" style={{ padding: "28px clamp(20px, 4vw, 56px) 56px" }}>
        <div className="flex h-[30px] max-w-[620px] items-center justify-center gap-2.5">
          {loaded && (
            <span
              role="img"
              aria-label={`${pl.playing ? "NOW PLAYING" : "PAUSED"} · ${loaded.fmt === "vinyl" ? "VINYL" : "DIGITAL"}`}
              className="h-2.5 w-2.5 flex-none rounded-full"
              style={{ background: pl.playing ? p.accent : "var(--color-field-border)", boxShadow: `0 0 0 4px ${pl.playing ? `${p.accent}40` : "transparent"}` }}
            />
          )}
          <div className="truncate whitespace-nowrap text-[26px] font-extrabold tracking-[-0.04em]" style={{ lineHeight: 1.1 }} data-testid="platter-title">
            {loaded ? `${loaded.title} · ${loaded.artist}` : front.dj ? p.display_name : `${front.rec.title} · ${front.rec.artist}`}
          </div>
        </div>
        <div className="flex h-8 flex-wrap items-center justify-center gap-3">
          <span className="text-[12px] tracking-[0.08em] text-ink-3" style={mono}>
            {loaded ? `${loaded.fmt === "vinyl" ? "VINYL · " : "DIGITAL · "}${sc ? "ON SOUNDCLOUD" : bc ? "TIME IN THE PLAYER" : `${formatTime(t)}${dur ? ` / ${formatTime(dur)}` : ""}`}` : ""}
          </span>
          {loaded && loaded.cue > 0 && (
            <button
              type="button"
              onClick={() => pl.seek(loaded.cue)}
              className="min-h-8 cursor-pointer rounded-full border-[1.5px] border-ink px-3 text-[10px] tracking-[0.1em] text-ink"
              style={{ ...mono, background: Math.floor(t) === loaded.cue ? "#E6E4DD" : "transparent" }}
            >
              ▸ CUE {formatTime(loaded.cue)}
              {loaded.cue_note ? ` · ${loaded.cue_note.toUpperCase()}` : ""}
            </button>
          )}
        </div>
        {loaded && pl.allowed && pl.kind === "youtube" && dur > 0 && (
          <label className="flex w-full max-w-[460px] items-center gap-2.5 text-[10px] tracking-[0.1em] text-ink-3" style={mono}>
            <span>0:00</span>
            <input type="range" min={0} max={Math.floor(dur)} step={1} value={Math.floor(t)} onChange={(e) => pl.seek(Number(e.target.value))} aria-label="Position in the track" className="h-7 flex-1 accent-ink" />
            <span>{formatTime(dur)}</span>
          </label>
        )}
        {pl.ask ? (
          <>
            <div className="max-w-[440px] text-[14px] text-ink-3" style={{ lineHeight: 1.4 }}>{consentText(loaded)}</div>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={pl.allow} className="min-h-12 cursor-pointer rounded-full border-0 bg-ink px-5 text-[15px] font-semibold text-day-ground" style={{ boxShadow: CTA_GLOW }}>
                Allow and load the player
              </button>
              <button type="button" onClick={pl.notNow} className="min-h-12 cursor-pointer rounded-full border-[1.5px] border-ink bg-transparent px-[18px] text-[15px] font-semibold text-ink">
                Not now
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="mt-0.5 flex items-center justify-center gap-[18px]">
              <SeekBtn label="Back 15 seconds" text="−15" off={!(pl.allowed && pl.kind === "youtube")} onClick={() => pl.seek(t - 15)} />
              <button type="button" onClick={togglePlay} aria-label={playLabel(pl, loaded)} className="flex h-[72px] w-[72px] cursor-pointer items-center justify-center rounded-full border-0 bg-ink text-day-ground" style={{ boxShadow: CTA_GLOW }}>
                {pl.playing ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" /><rect x="14" y="4" width="5" height="16" /></svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 4l13 8-13 8z" /></svg>
                )}
              </button>
              <SeekBtn label="Forward 30 seconds" text="+30" off={!(pl.allowed && pl.kind === "youtube")} onClick={() => pl.seek(t + 30)} />
            </div>
            <span className="text-[10px] uppercase tracking-[0.1em] text-ink-3" style={mono}>{playLabel(pl, loaded)}</span>
            {kbd && <div className="text-[10px] tracking-[0.1em] text-ink-3" style={mono}>← → DIG · ENTER FLIP · SPACE PLAY</div>}
          </>
        )}
        {loaded && (pl.allowed || sc) && <Deck pl={pl} r={loaded} embedHere={embedHere} />}
      </div>
    </div>
  );
}

export function consentText(r: CrateRecord | null) {
  return r?.src === "bandcamp"
    ? "This loads the Bandcamp player. Bandcamp may set cookies. Nothing loads before you allow it."
    : "This loads the YouTube player. YouTube may set cookies. Nothing loads before you allow it.";
}

function playLabel(pl: Player, loaded: CrateRecord | null) {
  if (!loaded) return "Play the crate";
  if (pl.kind === "link") return loaded.src === "bandcamp" ? "Listen on Bandcamp below" : "Listen on SoundCloud below";
  if (pl.kind === "bandcamp" && pl.allowed) return "Use the Bandcamp player below";
  return pl.playing ? "Pause" : "Play";
}

function SeekBtn({ label, text, off, onClick }: { label: string; text: string; off: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} disabled={off} className="h-12 w-12 cursor-pointer rounded-full border-[1.5px] border-ink bg-transparent text-[11px] text-ink" style={{ ...mono, opacity: off ? 0.35 : 1 }}>
      {text}
    </button>
  );
}

function Arrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous record" : "Next record"}
      className="absolute top-[185px] z-[200] flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-field-border bg-day-ground text-ink"
      style={{ [side]: "clamp(12px, 3vw, 40px)" }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={side === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
      </svg>
    </button>
  );
}

// Offizieller Player bzw. Link nach außen (Deck-Karte)
function Deck({ pl, r, embedHere }: { pl: Player; r: CrateRecord; embedHere: boolean }) {
  const link = pl.kind === "link";
  const bc = r.src === "bandcamp";
  const kicker = link ? (bc ? "ON BANDCAMP" : "ON SOUNDCLOUD") : bc ? "PLAYING VIA BANDCAMP" : "PLAYING VIA YOUTUBE";
  const text = link
    ? bc
      ? "This record plays on Bandcamp. Tap the link to listen there."
      : "This record plays on SoundCloud for now. Tap the link to listen there."
    : bc
      ? "Bandcamp can not be started or skipped from here. Use its own play button. Selectorz only shows the record."
      : "The official player stays visible. Selectorz only starts, pauses and jumps to the cue. Ads, if any, come from YouTube.";
  const linkText = bc ? "Listen and buy on Bandcamp ↗" : r.src === "soundcloud" ? "Listen on SoundCloud ↗" : "Open on YouTube ↗";
  return (
    <div className="mt-2 box-border flex w-full max-w-[640px] flex-wrap items-center gap-4 rounded-[18px] bg-surface p-3.5 text-left" style={{ boxShadow: "0 1px 2px rgba(17,17,17,0.06), 0 24px 60px rgba(17,17,17,0.1)" }}>
      {link ? (
        <div className="flex h-[120px] w-[120px] flex-none flex-col items-center justify-center gap-1.5 rounded-[8px] bg-ink p-3 text-center text-[10px] tracking-[0.1em] text-night-t2" style={mono}>
          <span className="text-night-t1">{bc ? "BANDCAMP" : "SOUNDCLOUD"}</span>
          <span>LINK ONLY</span>
        </div>
      ) : (
        embedHere && <EmbedFrame pl={pl} r={r} className={bc ? "h-[120px] w-full rounded-[8px] border-0" : "h-[200px] w-[356px] flex-none rounded-[8px] border-0"} />
      )}
      <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
        <div className="text-[10px] tracking-[0.12em] text-ink-3" style={mono}>{kicker}</div>
        <div className="text-[15px] text-ink-2" style={{ lineHeight: 1.4 }}>{text}</div>
        <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-[14px] font-semibold text-ink">{linkText}</a>
      </div>
    </div>
  );
}

export function EmbedFrame({ pl, r, className }: { pl: Player; r: CrateRecord; className: string }) {
  const src = pl.allowed ? embedSrc(r) : null;
  if (!src) return null;
  return (
    <iframe
      key={r.id}
      ref={pl.kind === "youtube" ? pl.frame : undefined}
      onLoad={pl.kind === "youtube" ? pl.onFrameLoad : undefined}
      src={src}
      title={`Official ${r.src === "bandcamp" ? "Bandcamp" : "YouTube"} player for ${r.title}`}
      allow="autoplay; encrypted-media; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
      className={className}
      data-testid="official-player"
    />
  );
}
