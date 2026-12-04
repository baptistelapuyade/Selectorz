"use client";
import { useEffect, useState } from "react";
import { firstName, type Photo } from "@/lib/chains";
import { bandLuminance, dotFieldLuminance, halfInk, NAME_BAND, TITLE_BAND, type HalfInk } from "@/lib/cover-ink";
import { photoUrl } from "@/lib/profile";
import { assetPalette, UNISON_STAMP, type SelPerson } from "@/lib/selection";

// Platte mit Hülle wie eine Split-EP (Boards DeskChainComplete3, ChainComplete3): links und rechts die Profilfotos
// als Punktraster in der Personenfarbe auf Schwarz, Namen oben, Titel unten. Label der Platte in beiden Farben.
// Gleiche Akzentfarbe: White label mit Stempel.
export function Record({ id, title, people, tracks, className = "" }: { id: string; title: string; people: (SelPerson & { photo?: Photo })[]; tracks: number; className?: string }) {
  const col = assetPalette(people);
  const a = people.find((p) => p.role === "A");
  const b = people.find((p) => p.role === "B");
  const pair = `${firstName(a?.name ?? "")} × ${firstName(b?.name ?? "")}`;
  const ground = col.white ? "#F4F4F1" : "#0B0B0C";
  const fg = col.white ? "#111111" : "#F2F2F0";
  const inkA = useHalfInk(a, col.white ? "#111111" : col.A, ground, "left");
  const inkB = useHalfInk(b, col.white ? "#111111" : col.B, ground, "right");
  return (
    <div data-selection={id} className={`relative aspect-square ${col.white ? "unison-thud" : ""} ${className}`} aria-label={`${title}, a selection by ${pair}`} role="img">
      {/* Platte: gleitet beim Abschluss heraus */}
      <div className="done-disc absolute left-[4%] top-[6%] aspect-square w-[92%] rounded-full shadow-[0_30px_60px_rgba(0,0,0,0.5),inset_0_0_0_1px_#2a2a2e]"
        style={{ background: "repeating-radial-gradient(circle at center, #161618 0px, #161618 2px, #0F0F11 3px, #0F0F11 5px)" }}>
        <div className="absolute inset-[33%] flex flex-col items-center justify-center gap-[3px] overflow-hidden rounded-full text-center text-night-bg md:gap-1.5"
          style={{ background: col.white ? "#F4F4F1" : `linear-gradient(90deg, ${col.A} 50%, ${col.B} 50%)` }}>
          {col.white ? <span className="font-mono text-[6px] tracking-[0.12em] md:text-[7px]">WHITE LABEL</span>
            : <span className="hidden font-mono text-[7px] tracking-[0.12em] md:block">SELECTORZ · {tracks} TRACKS</span>}
          <span className="line-clamp-2 px-[12%] pb-[0.12em] text-[13px] font-extrabold leading-[0.9] tracking-[-0.03em] md:text-[20px] md:tracking-[-0.04em]">{title}</span>
          <span aria-hidden className="h-[5px] w-[5px] rounded-full bg-night-bg md:h-[9px] md:w-[9px]" />
          <span className="font-mono text-[6px] tracking-[0.12em] md:text-[7px]">{pair.toUpperCase()}</span>
          {col.white && <span className="mt-0.5 -rotate-6 border border-ink px-1 font-mono text-[6px] tracking-[0.1em] md:text-[7px]">{UNISON_STAMP}</span>}
        </div>
      </div>
      {/* Hülle: zwei Fotos nebeneinander */}
      <figure className="done-sleeve absolute inset-0 m-0 overflow-hidden rounded-[3px] shadow-[0_30px_60px_rgba(0,0,0,0.45)] md:shadow-[0_40px_80px_rgba(0,0,0,0.5)]" style={{ background: ground, color: fg }}>
        <Half p={a} color={col.white ? "#111111" : col.A} ground={ground} side="left" />
        <Half p={b} color={col.white ? "#111111" : col.B} ground={ground} side="right" />
        <span aria-hidden className="absolute inset-y-0 left-[calc(50%-1px)] w-[2px]" style={{ background: ground }} />
        {/* Schatten unten: bis gemessen ist, oder als Absicherung je Hälfte bei Mittelgrau */}
        {!inkA || !inkB ? (
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-[38%]" style={{ background: `linear-gradient(180deg, ${ground}00 0%, ${ground}EB 62%)` }} />
        ) : (
          <>
            {inkA.titleShade && <Shade side="left" ink={inkA.title} />}
            {inkB.titleShade && <Shade side="right" ink={inkB.title} />}
          </>
        )}
        <span className="absolute left-3 top-3 max-w-[calc(50%-18px)] truncate font-mono text-[10px] font-semibold tracking-[0.1em] md:left-[18px] md:top-4 md:max-w-[calc(50%-24px)] md:text-[11px]" style={ink(inkA?.name ?? fg)} data-testid="cover-name-a">{(a?.name ?? "").toUpperCase()}</span>
        <span className="absolute right-3 top-3 max-w-[calc(50%-18px)] truncate text-right font-mono text-[10px] font-semibold tracking-[0.1em] md:right-[18px] md:top-4 md:max-w-[calc(50%-24px)] md:text-[11px]" style={ink(inkB?.name ?? fg)} data-testid="cover-name-b">{(b?.name ?? "").toUpperCase()}</span>
        {col.white && (
          <>
            <span aria-hidden className="unison-ink absolute right-[4%] top-[20%] h-[14%] w-[42%] rounded-[40%]" />
            <span className="unison-stamp absolute right-[5%] top-[22%] -rotate-[8deg] border-[3px] border-ink bg-[#F4F4F1] px-[0.55em] py-[0.2em] font-mono text-[18px] font-semibold tracking-[0.16em] text-ink shadow-[0_0_0_4px_#F4F4F1] md:text-[26px]" data-testid="cover-stamp">{UNISON_STAMP}</span>
          </>
        )}
        {/* Titel zweimal, je Hälfte zugeschnitten: ein langer Titel wechselt an der Naht die Farbe */}
        {(["left", "right"] as const).map((side) => (
          <span key={side} aria-hidden={side === "right"} className="absolute bottom-3 left-3 right-3 line-clamp-3 pb-[0.14em] text-[44px] font-extrabold leading-[0.84] tracking-[-0.06em] [overflow-wrap:anywhere] md:bottom-[14px] md:left-[18px] md:right-[18px] md:text-[68px]"
            style={{ ...ink((side === "left" ? inkA?.title : inkB?.title) ?? fg), clipPath: side === "left" ? "inset(-40px 50% -40px -40px)" : "inset(-40px -40px -40px 50%)" }} data-testid={`cover-title-${side}`}>{title}</span>
        ))}
      </figure>
    </div>
  );
}

// Schrift mit weichem Schein in der Gegenfarbe, damit sie auch über Punkten steht
const ink = (c: string) => ({ color: c, textShadow: c === "#111111" ? "0 0 18px rgba(255,255,255,0.6), 0 0 2px rgba(255,255,255,0.5)" : "0 0 18px rgba(0,0,0,0.65), 0 0 2px rgba(0,0,0,0.5)" });

function Shade({ side, ink: c }: { side: "left" | "right"; ink: string }) {
  const g = c === "#111111" ? "244,244,241" : "11,11,12";
  return <span aria-hidden className={`absolute bottom-0 h-[38%] w-1/2 ${side === "left" ? "left-0" : "left-1/2"}`} style={{ background: `linear-gradient(180deg, rgba(${g},0) 0%, rgba(${g},0.85) 62%)` }} />;
}

const srcOf = (p?: SelPerson & { photo?: Photo }) => {
  const ph = p?.photo ?? null;
  return ph ? { src: photoUrl(ph.path, ph.style === "dots" ? "night" : ph.look, ph.style ?? undefined), mode: ph.style === "bw" ? ("image" as const) : ("mask" as const) } : null;
};

/** Misst einmal, wie hell die Hälfte unter Namen und Titel ist (Board CoverTextB2). */
function useHalfInk(p: (SelPerson & { photo?: Photo }) | undefined, color: string, ground: string, side: "left" | "right"): HalfInk | null {
  const s = srcOf(p);
  const src = s?.src ?? null, mode = s?.mode ?? null;
  const [res, setRes] = useState<{ key: string; ink: HalfInk | null } | null>(null);
  const key = `${src}|${mode}|${color}|${ground}`;
  useEffect(() => {
    if (!src || !mode) { const l = dotFieldLuminance(color, ground); queueMicrotask(() => setRes({ key, ink: halfInk(l, l) })); return; }
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!live) return;
      try {
        // wie object-fit: cover mit der Position der Hälfte, Hälfte ist doppelt so hoch wie breit
        const W = 40, H = 80, sc = Math.max(W / img.width, H / img.height), dw = img.width * sc, dh = img.height * sc;
        const fx = side === "left" ? 0.62 : 0.45, ox = (W - dw) * fx, oy = (H - dh) * 0.4;
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const x = c.getContext("2d", { willReadFrequently: true })!;
        x.drawImage(img, ox, oy, dw, dh);
        const d = x.getImageData(0, 0, W, H).data;
        setRes({ key, ink: halfInk(bandLuminance(d, W, H, NAME_BAND, mode, color, ground), bandLuminance(d, W, H, TITLE_BAND, mode, color, ground)) });
      } catch { setRes({ key, ink: null }); }
    };
    img.onerror = () => { if (live) setRes({ key, ink: null }); };
    img.src = src;
    return () => { live = false; };
  }, [key, src, mode, color, ground, side]);
  return res?.key === key ? res.ink : null;
}

// Eine Hälfte: Punktraster (Maske) in der Personenfarbe, Schwarz-Weiß-Foto oder ohne Foto ein Punktfeld
function Half({ p, color, ground, side }: { p?: SelPerson & { photo?: Photo }; color: string; ground: string; side: "left" | "right" }) {
  const ph = p?.photo ?? null;
  const pos = side === "left" ? "left-0" : "left-1/2";
  const src = ph ? photoUrl(ph.path, ph.style === "dots" ? "night" : ph.look, ph.style ?? undefined) : null;
  if (src && ph?.style === "bw")
    // eslint-disable-next-line @next/next/no-img-element -- fertiges Schwarz-Weiß-Bild aus dem Speicher
    return <img src={src} alt="" className={`absolute top-0 h-full w-1/2 object-cover ${pos}`} style={{ objectPosition: side === "left" ? "62% 40%" : "45% 40%" }} />;
  if (src)
    return (
      <span aria-hidden className={`absolute top-0 h-full w-1/2 ${pos}`}
        style={{ background: color, WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskSize: "cover", maskSize: "cover", WebkitMaskPosition: side === "left" ? "62% 40%" : "45% 40%", maskPosition: side === "left" ? "62% 40%" : "45% 40%" }} />
    );
  return (
    <span aria-hidden className={`absolute top-0 h-full w-1/2 ${pos}`}
      style={{ backgroundColor: ground, backgroundImage: `radial-gradient(${color} 26%, transparent 30%)`, backgroundSize: "11px 11px", opacity: 0.85 }} />
  );
}
