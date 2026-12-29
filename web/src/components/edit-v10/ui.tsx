"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DjArt } from "@/components/profile-v10/sleeve";
import { ProfileV10 } from "@/components/profile-v10/view";
import type { PublicV10 } from "@/lib/profile-v10/crate";
import type { V10State } from "@/lib/profile-v10/editor";

// Gemeinsame Teile der Editor-Boards M2Editor, M2Crate_v3, M2Basics_v3 (und mobil)
export const mono: CSSProperties = { fontFamily: "var(--font-mono)" };
export const FIELD = "box-border h-[42px] w-full min-w-0 rounded-[8px] border border-[#CFCBC1] bg-surface px-3 text-[15px] text-ink outline-none focus:border-ink";
export const FIELD_ERR = "!border-error-border";
export const CTA_GLOW = "-6px 0 22px rgba(140,147,255,0.45), 6px 0 22px rgba(240,83,42,0.35)";

export function Lbl({ children, className = "", style, ...rest }: { children: ReactNode; className?: string; style?: CSSProperties } & Record<`data-${string}`, string | number>) {
  return (
    <span {...rest} className={`${/text-\[\d/.test(className) ? "" : "text-[10px]"} uppercase tracking-[0.12em] ${className}`} style={{ ...mono, ...style }}>
      {children}
    </span>
  );
}

export function Msg({ children }: { children: ReactNode }) {
  return (
    <span role="alert" className="text-[12px] text-error-text" style={{ lineHeight: 1.45 }}>
      {children}
    </span>
  );
}

// Kopfzeile: Desktop 72 px, mobil 56 px
export function EditHeader({ back, backHref, right, onBack }: { back: string; backHref: string; right?: ReactNode; onBack?: (e: React.MouseEvent) => void }) {
  return (
    <header className="flex h-14 flex-none items-center gap-3 border-b border-line px-4 md:h-[72px] md:gap-6 md:px-10">
      <span className="hidden text-[26px] font-extrabold tracking-[-0.045em] md:inline">Selectorz</span>
      <Link href={backHref} onClick={onBack} className="inline-flex min-h-11 items-center text-[14px] font-semibold underline underline-offset-4">
        {back}
      </Link>
      <span className="ml-auto flex items-center gap-2.5">{right}</span>
    </header>
  );
}

export function toPublic(s: V10State): PublicV10 {
  return { v: 10, handle: s.handle, ...s.draft.basics, crate: s.draft.crate };
}

// Vorschau rechts (Desktop): die Seite im Entwurf, verkleinert auf 1280 px Breite
export function PreviewPane({ s, kicker, right }: { s: V10State; kicker: string; right: string }) {
  // Seite in 1280 px Breite, verkleinert auf die Breite der Vorschau (sonst rechts abgeschnitten, Kiste nicht mittig)
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.6625);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => el.clientWidth > 0 && setZoom(el.clientWidth / 1280);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="hidden h-[min(880px,calc(100dvh-136px))] flex-col rounded-[16px] bg-ink p-2 md:flex" style={{ boxShadow: "0 40px 90px rgba(0,0,0,0.16)" }}>
      <div className="flex h-[30px] flex-none items-center gap-2.5 px-2.5 text-[10px] tracking-[0.1em] text-night-t3" style={mono}>
        <span className="flex-1">{kicker}</span>
        <span>{right}</span>
      </div>
      <div ref={box} tabIndex={0} aria-label="Preview of your draft page" className="relative isolate z-0 flex-1 overflow-y-auto overflow-x-hidden rounded-[10px] bg-day-ground [scrollbar-gutter:stable] [scrollbar-width:thin]">
        <div className="w-[1280px]" style={{ zoom }} inert>
          <ProfileV10 p={toPublic(s)} preview />
        </div>
      </div>
    </div>
  );
}

// Kleines Foto der DJ-Hülle (Grunddaten-Karte)
export function Thumb({ s, size, need = false }: { s: V10State; size: number; need?: boolean }) {
  const b = s.draft.basics;
  return (
    <span aria-hidden="true" className={`relative block flex-none overflow-hidden rounded-[3px] ${need ? "need" : ""}`} style={{ width: size, height: size, background: b.accent }}>
      {b.photo_path ? <DjArt accent={b.accent} photo={b.photo_path} style={b.photo_style} /> : <span className="absolute inset-0 flex items-center justify-center text-[22px] font-light">+</span>}
    </span>
  );
}
