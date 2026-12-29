"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import { bandItems, crateSlots, MOMENT_SHORT, nameSizeMobile, sleeveOf, type CrateRecord, type PublicV10 } from "@/lib/profile-v10/crate";
import { consentText, EmbedFrame } from "./desk";
import { DjArt } from "./sleeve";
import type { Player } from "./use-player";

// Mobiler Kopf (Board Kopf_Mobil_v2_SoundCloud): Kiste zum Wischen oder Liste, Player-Karte darunter.
const mono: CSSProperties = { fontFamily: "var(--font-mono)" };
const CTA_GLOW = "-6px 0 22px rgba(140,147,255,0.45), 6px 0 22px rgba(240,83,42,0.35)";
const W = 244;

export function MobileHead({ p, pl, motion, embedHere }: { p: PublicV10; pl: Player; motion: boolean; embedHere: boolean }) {
  const { slots, djIndex } = crateSlots(p.crate);
  const [idx, setIdx] = useState(djIndex);
  const [view, setView] = useState<"crate" | "list">("crate");
  const [bump, setBump] = useState(0);
  const touch = useRef<number | null>(null);
  const cur = slots[Math.min(idx, slots.length - 1)];
  // DJ-Hülle vorn: die Karte zeigt die nächste Platte
  const rec: CrateRecord | null = cur.dj ? ((slots[idx + 1] && !slots[idx + 1].dj ? (slots[idx + 1] as { rec: CrateRecord }).rec : null) ?? (slots[idx - 1] && !slots[idx - 1].dj ? (slots[idx - 1] as { rec: CrateRecord }).rec : null)) : cur.rec;
  const loaded = pl.loaded;
  const shown = loaded ?? rec;
  const digital = shown?.fmt === "digital";
  const spinning = pl.playing;
  const disc = digital
    ? "conic-gradient(from 20deg, #2E2E33, #45454B, #26262A, #3C3C42, #2A2A2F, #46464C, #2E2E33)"
    : "repeating-radial-gradient(circle, #111111 0 2px, #1D1D21 2px 4px)";
  const discLabel = digital ? "#0B0B0C" : shown ? sleeveOf(shown.id).bg : p.accent;
  const dur = pl.duration;
  const progress = dur ? `${Math.round((pl.t / dur) * 100)}%` : "0%";
  const isLink = !!shown && (pl.loaded?.id === shown.id ? pl.kind === "link" : shown.src === "soundcloud" || (shown.src === "bandcamp" && !shown.embed));
  const linkOut = !!loaded && pl.kind === "link";

  const go = (i: number) => {
    const n = (i + slots.length) % slots.length;
    setIdx(n);
  };
  const toggle = () => {
    if (!rec) return;
    if (loaded && loaded.id === rec.id) {
      if (pl.kind === "link") return;
      return pl.toggle();
    }
    pl.putOn(rec);
  };
  const playIcon = isLink ? "↗" : pl.playing && loaded?.id === rec?.id ? "❚❚" : "▶";
  const playAria = !rec ? "Play" : isLink ? `Listen to ${rec.title} on ${rec.src === "bandcamp" ? "Bandcamp" : "SoundCloud"}` : pl.playing && loaded?.id === rec.id ? "Pause" : `Play ${rec.title}`;
  const label = (s: CrateRecord) => `${s.artist.toUpperCase()} · ${MOMENT_SHORT[s.moment]} · ${s.fmt === "digital" ? "DIGITAL" : "VINYL"}`;
  const L = p.display_name.length;
  const djLabelSize = L <= 12 ? "18px" : "14px";
  const items = bandItems(p.genres, p.city);

  const card = (
    <>
      <div className="mx-5 mt-[18px] flex items-center gap-3 rounded-[18px] bg-surface py-2.5 pl-2.5 pr-3" style={{ boxShadow: "0 1px 2px rgba(17,17,17,0.06), 0 14px 34px rgba(17,17,17,0.08)" }}>
        <button type="button" onClick={toggle} aria-label={playAria} className="h-12 w-12 flex-none cursor-pointer rounded-full border-0 bg-ink text-[16px] text-day-ground" style={{ boxShadow: CTA_GLOW }}>
          {playIcon}
        </button>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-extrabold tracking-[-0.02em]">{rec?.title ?? p.display_name}</span>
          <span className="mt-[3px] block truncate text-[9px] tracking-[0.08em] text-ink-3" style={mono}>{rec ? label(rec) : ""}</span>
          <span className="mt-[7px] block h-[3px] overflow-hidden rounded-full bg-[#E3E0D8]">
            <span className="block h-full bg-ink" style={{ width: loaded?.id === rec?.id ? progress : "0%" }} />
          </span>
        </span>
        <span className="flex-none text-[10px] text-ink-3" style={mono}>{loaded?.id === rec?.id ? fmt(pl.t) : "0:00"}</span>
      </div>
      {pl.ask && (
        <div className="mx-5 mt-2 rounded-[16px] bg-ink px-3.5 py-3 text-night-t1">
          <span className="block text-[13px] text-night-t2" style={{ lineHeight: 1.4 }}>{consentText(loaded).replace("This loads the", "This loads the official")}</span>
          <span className="mt-2.5 flex gap-2">
            <button type="button" onClick={pl.allow} className="h-[42px] flex-1 cursor-pointer rounded-full border-0 bg-night-t1 text-[14px] font-semibold text-ink">Allow and play</button>
            <button type="button" onClick={pl.notNow} className="h-[42px] cursor-pointer rounded-full border-[1.5px] border-[#3A3A40] bg-transparent px-4 text-[14px] font-semibold text-night-t1">Not now</button>
          </span>
        </div>
      )}
      {linkOut && loaded && (
        <div className="mx-5 mt-2 flex items-center justify-between gap-3 rounded-[16px] border border-[#D4D1C8] bg-surface px-3.5 py-3">
          <span className="text-[13px] text-ink-2" style={{ lineHeight: 1.4 }}>{loaded.src === "bandcamp" ? "This one plays on Bandcamp." : "This one plays on SoundCloud for now."}</span>
          <a href={loaded.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 flex-none items-center rounded-full bg-ink px-3.5 text-[13px] font-semibold text-day-ground no-underline">Listen ↗</a>
        </div>
      )}
      {loaded && pl.allowed && embedHere && (
        <div className="mx-5 mt-2">
          <EmbedFrame pl={pl} r={loaded} className={`w-full rounded-[8px] border-0 ${pl.kind === "bandcamp" ? "h-[120px]" : "h-[200px]"}`} />
        </div>
      )}
      <div className="mx-5 mt-3.5 flex items-center justify-between">
        <span role="tablist" aria-label="View" className="flex gap-1 rounded-full p-1" style={{ background: "rgba(17,17,17,0.08)" }}>
          {(["crate", "list"] as const).map((v) => (
            <button key={v} role="tab" type="button" aria-selected={view === v} onClick={() => setView(v)} className="h-[30px] cursor-pointer rounded-full border-0 px-3.5 text-[13px] font-semibold" style={{ background: view === v ? "#111111" : "transparent", color: view === v ? "#F3F1EC" : "#111111" }}>
              {v === "crate" ? "Crate" : "List"}
            </button>
          ))}
        </span>
        <span className="text-[9px] tracking-[0.1em] text-ink-3" style={mono}>{view === "crate" ? "← SWIPE THE CRATE →" : "TAP A ROW TO PLAY"}</span>
      </div>
    </>
  );

  const discEl = (size: number, top: string) => (
    <span
      aria-hidden="true"
      className="sz-motion absolute left-1/2 z-0 rounded-full"
      style={{ width: size, height: size, marginLeft: -size / 2, background: disc, transition: "top .45s cubic-bezier(0.2,0.8,0.2,1)", top, animation: spinning && motion ? "szSpin 1.8s linear infinite" : "none" }}
    >
      <span className="absolute left-1/2 top-1/2 h-[34%] w-[34%] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: discLabel }} />
      <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-day-ground" />
    </span>
  );

  return (
    <div className="relative overflow-hidden bg-day-ground text-ink md:hidden">
      <div className="flex h-[52px] items-center justify-between px-5">
        <Link href="/" className="text-[17px] font-extrabold tracking-[-0.03em] no-underline">Selectorz</Link>
        <span className="text-[10px] tracking-[0.1em] text-ink-3" style={mono}>{[p.city.toUpperCase(), "DJ"].filter(Boolean).join(" · ")}</span>
      </div>
      <h1 className="mx-5 mt-1.5 text-center font-extrabold tracking-[-0.06em] [overflow-wrap:anywhere] [text-wrap:balance]" style={{ fontSize: nameSizeMobile(p.display_name), lineHeight: 0.88 }}>
        {p.display_name}
      </h1>
      {items.length > 0 && (
        <p className="mt-3 text-center text-[10px] tracking-[0.1em] text-ink-3" style={mono}>{items.join(" · ")}</p>
      )}

      {view === "crate" ? (
        <>
          <div
            role="region"
            aria-label={`${p.display_name}’s crate`}
            aria-roledescription="carousel"
            className="relative mt-[92px] h-[230px]"
            onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              if (touch.current === null) return;
              const dx = e.changedTouches[0].clientX - touch.current;
              touch.current = null;
              if (Math.abs(dx) > 40) setIdx((i) => Math.max(0, Math.min(slots.length - 1, i + (dx < 0 ? 1 : -1))));
            }}
          >
            {discEl(190, loaded && pl.playing ? "-96px" : "-10px")}
            <div className="sz-track relative z-[1] flex gap-3.5 pl-20" style={{ transform: `translateX(${-idx * W}px)` }}>
              {slots.map((s, i) => {
                const c = s.dj ? { bg: p.accent, fg: "#111111" } : sleeveOf(s.rec.id);
                const on = i === idx;
                return (
                  <button
                    key={s.dj ? "dj" : s.rec.id}
                    type="button"
                    onClick={() => {
                      if (on && !s.dj) toggleRec(s.rec);
                      else setIdx(i);
                    }}
                    aria-label={s.dj ? `${p.display_name}, the DJ sleeve` : `${s.rec.title} by ${s.rec.artist}`}
                    aria-current={on}
                    className="relative h-[230px] w-[230px] flex-none cursor-pointer overflow-hidden rounded-[3px] border-0 p-0 text-left"
                    style={{
                      background: c.bg,
                      color: c.fg,
                      transform: `scale(${on ? 1 : 0.86})`,
                      opacity: Math.abs(i - idx) > 1 ? 0.4 : 1,
                      boxShadow: on ? (s.dj ? CTA_GLOW : "0 20px 40px rgba(17,17,17,0.2)") : "none",
                      transition: "transform .45s cubic-bezier(0.2,0.8,0.2,1), opacity .3s ease",
                    }}
                  >
                    {s.dj ? <DjFace p={p} size={djLabelSize} /> : <RecFace r={s.rec} fg={c.fg} />}
                  </button>
                );
              })}
            </div>
          </div>
          <div aria-hidden="true" className="mt-3.5 flex justify-center gap-1.5">
            {slots.map((s, i) => (
              <span key={s.dj ? "dj" : s.rec.id} className="h-1.5 rounded-full" style={{ width: i === idx ? 18 : 6, background: i === idx ? "#111111" : "#C9C6BE", transition: "width .3s ease" }} />
            ))}
          </div>
          {card}
        </>
      ) : (
        <>
          <div className="relative mx-auto mt-24 h-[250px] w-[250px]">
            {discEl(210, loaded && pl.playing ? "-96px" : "-70px")}
            {[1, 2, 3]
              .map((k) => slots[(idx + k) % slots.length])
              .reverse()
              .map((s, k) => (
                <span
                  key={k}
                  aria-hidden="true"
                  className="absolute inset-0 z-[1] rounded-[3px]"
                  style={{ background: s.dj ? p.accent : sleeveOf(s.rec.id).bg, transform: `translate(${18 - k * 6}px, ${-18 + k * 6}px) rotate(${6 - k * 2}deg)`, boxShadow: "0 6px 16px rgba(17,17,17,0.12)" }}
                />
              ))}
            <button
              key={bump}
              type="button"
              onClick={() => {
                go(idx + 1);
                setBump(bump + 1);
              }}
              aria-label={`Next record (now: ${cur.dj ? p.display_name : cur.rec.title})`}
              className="absolute inset-0 z-[2] cursor-pointer overflow-hidden rounded-[3px] border-0 p-0 text-left"
              style={{ background: cur.dj ? p.accent : sleeveOf(cur.rec.id).bg, color: cur.dj ? "#111111" : sleeveOf(cur.rec.id).fg, boxShadow: CTA_GLOW, animation: motion && bump ? "kUp .35s cubic-bezier(0.2,0.8,0.2,1)" : "none" }}
            >
              {cur.dj ? <DjFace p={p} size={djLabelSize} /> : <RecFace r={cur.rec} fg={sleeveOf(cur.rec.id).fg} />}
            </button>
          </div>
          <p className="mt-3.5 text-center text-[9px] tracking-[0.1em] text-ink-3" style={mono}>TAP THE SLEEVE FOR THE NEXT RECORD</p>
          {card}
          <ul aria-label={`${p.display_name}’s crate`} className="mx-5 mt-4 list-none border-t-[1.5px] border-ink p-0">
            {p.crate.map((r) => {
              const i = slots.findIndex((s) => !s.dj && s.rec.id === r.id);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setIdx(i);
                      pl.putOn(r);
                    }}
                    aria-current={i === idx}
                    className="grid w-full cursor-pointer grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 border-0 border-b border-[#D4D1C8] px-1 py-[9px] text-left text-ink"
                    style={{ background: i === idx ? "#FFFFFF" : "transparent", transition: "background .2s ease" }}
                  >
                    <span aria-hidden="true" className="h-[34px] w-[34px] rounded-[2px]" style={{ background: sleeveOf(r.id).bg, boxShadow: "inset 0 0 0 1px rgba(17,17,17,0.08)" }} />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold">{r.title}</span>
                      <span className="block text-[12px] text-ink-3">{r.artist}</span>
                    </span>
                    <span className="text-[9px] tracking-[0.08em] text-ink-3" style={mono}>{MOMENT_SHORT[r.moment]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {items.length > 0 && (
        <div aria-hidden="true" className="mt-7 flex h-[46px] items-center overflow-hidden whitespace-nowrap bg-night-bg text-night-t1">
          <span className="marquee inline-block text-[17px] font-extrabold tracking-[-0.01em]" style={{ animationDuration: "26s" }}>
            {[0, 1].map((half) =>
              items.concat(items).map((it, i) => (
                <span key={`${half}-${i}`}>
                  {it} <span style={{ color: p.accent }}>✦</span>{" "}
                </span>
              )),
            )}
          </span>
        </div>
      )}
    </div>
  );

  function toggleRec(r: CrateRecord) {
    if (loaded && loaded.id === r.id) {
      if (pl.kind !== "link") pl.toggle();
      return;
    }
    pl.putOn(r);
  }
}

function fmt(s: number) {
  const x = Math.max(0, Math.floor(s));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
}

function DjFace({ p, size }: { p: PublicV10; size: string }) {
  return (
    <>
      <DjArt accent={p.accent} photo={p.photo_path} style={p.photo_style} />
      <span className="absolute bottom-2.5 left-2.5 box-border bg-ink px-[9px] py-1 font-extrabold tracking-[-0.03em] text-night-t1" style={{ maxWidth: "calc(100% - 20px)", fontSize: size, lineHeight: 1.1 }}>
        {p.display_name}
      </span>
    </>
  );
}

function RecFace({ r, fg }: { r: CrateRecord; fg: string }) {
  return (
    <span className="absolute inset-0 box-border flex flex-col justify-between p-3.5" style={{ color: fg }}>
      <span className="flex justify-between text-[10px] tracking-[0.08em]" style={mono}>
        <span>{r.cat}</span>
        <span>{r.year}</span>
      </span>
      <span>
        <span className="mb-1.5 block text-[9px] tracking-[0.1em]" style={mono}>{MOMENT_SHORT[r.moment]}</span>
        <span className="block text-[26px] font-extrabold tracking-[-0.04em]" style={{ lineHeight: 0.95 }}>{r.title}</span>
        <span className="mt-1.5 block text-[13px]">{r.artist}</span>
      </span>
    </span>
  );
}
