"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { bandItems, markOf, MOMENT_SHORT, sleeveOf, type PublicV10 } from "@/lib/profile-v10/crate";
import { ReportLink } from "@/components/profile/report-sheet";
import { ShareButton } from "@/components/profile/share-button";
import { DeskHead } from "./desk";
import { MobileHead } from "./mobile";
import { usePlayer } from "./use-player";

const mono: CSSProperties = { fontFamily: "var(--font-mono)" };

function useMedia(q: string, initial: boolean) {
  const [on, setOn] = useState(initial);
  useEffect(() => {
    const m = window.matchMedia(q);
    const set = () => setOn(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, [q]);
  return on;
}

// Öffentliche Seite v10, P1: Kopf mit Kiste, Band und Liste „In this crate“.
// Die übrigen Bereiche (How I play, Chains, Gigs, Liner notes …) kommen in P2 bis P4.
export function ProfileV10({ p, profileId, accountId, preview = false }: { p: PublicV10; profileId?: string; accountId?: string; preview?: boolean }) {
  const pl = usePlayer(p.crate);
  const reduce = useMedia("(prefers-reduced-motion: reduce)", false);
  const desk = useMedia("(min-width: 768px)", true);
  const motion = !reduce;
  const items = bandItems(p.genres, p.city);
  const share = preview ? null : <ShareButton name={p.display_name} color="#111111" />;

  return (
    <div className="min-h-full bg-day-ground text-ink [overflow-x:clip]" data-testid="profile-v10">
      <DeskHead p={p} pl={pl} motion={motion} share={share} embedHere={desk} />
      <MobileHead p={p} pl={pl} motion={motion} embedHere={!desk} />

      {items.length > 0 && (
        <>
          <div aria-hidden="true" className="sticky bottom-0 z-[300] hidden overflow-hidden whitespace-nowrap border-b border-night-line bg-night-bg py-3 text-night-t1 md:block" style={{ boxShadow: "0 -10px 30px rgba(17,17,17,0.18)" }}>
              <div className="marquee inline-block text-[20px] font-extrabold tracking-[-0.01em]" style={{ animationDuration: "36s" }}>
                {[0, 1].map((half) =>
                  Array.from({ length: 4 }, () => items)
                    .flat()
                    .map((it, i) => (
                      <span key={`${half}-${i}`}>
                        {it} <span style={{ color: p.accent }}>✦</span>{" "}
                      </span>
                    )),
                )}
              </div>
            </div>
          <p className="sr-only">{items.join(", ")}.</p>
        </>
      )}
      <div className="hidden md:block">
        <section className="bg-night-bg text-night-t1" style={{ padding: "40px clamp(20px, 4vw, 56px) 56px" }}>
          <div className="mx-auto max-w-[1168px]">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">In this crate</h2>
              <span className="text-[11px] tracking-[0.12em] text-night-t2" style={mono}>THE SAME RECORDS AS A LIST · SCAN, CLICK, PLAY</span>
            </div>
            <div role="list" className="grid grid-cols-2 gap-x-10">
              {p.crate.map((r, i) => {
                const c = sleeveOf(r.id);
                const isLoaded = pl.loaded?.id === r.id;
                return (
                  <div key={r.id} role="listitem" className="flex items-center gap-3.5 rounded-[6px] border-t border-night-line px-2 py-2.5" style={{ background: isLoaded ? "#1A1A1D" : "transparent" }}>
                    <span className="w-[30px] flex-none text-[11px] text-night-t2" style={mono}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[3px] text-[14px] font-extrabold tracking-[-0.04em]" style={{ background: c.bg, color: c.fg }}>{markOf(r.title)}</span>
                    <button type="button" onClick={() => pl.putOn(r)} className="min-h-11 min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left text-inherit">
                      <div className="truncate text-[16px] font-semibold">{r.title}</div>
                      <div className="truncate text-[11px] tracking-[0.06em] text-night-t2" style={mono}>
                        {[r.artist, `${MOMENT_SHORT[r.moment]} · ${r.fmt === "vinyl" ? "VINYL" : "DIGITAL"}`, r.year].filter(Boolean).join(" · ")}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => pl.putOn(r)}
                      aria-label={`Play ${r.title}`}
                      className="flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-full border-[1.5px] border-current"
                      style={{ background: isLoaded ? "#F2F2F0" : "transparent", color: isLoaded ? "#0B0B0C" : "#F2F2F0" }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Melden bleibt erreichbar (bis der Abschluss aus P2 kommt) */}
      {!preview && profileId && accountId && (
        <div className="flex justify-end bg-night-bg px-5 pb-6 pt-2 md:px-14">
          <ReportLink targetType="profile" targetId={profileId} accountId={accountId} name={p.display_name} color="#8E8E95" />
        </div>
      )}
    </div>
  );
}
