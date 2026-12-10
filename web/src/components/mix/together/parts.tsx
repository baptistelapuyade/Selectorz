"use client";
// Gemeinsame Teile der Together-Screens (Boards Together B v3): Personen-Pills, Abschnittskopf, Karten.
import type { ReactNode } from "react";
import { inkOn } from "@/lib/color";

export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden className="cta-arrow"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
);
export const Check = ({ s = 12 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M5 12l5 5 9-10" /></svg>
);
export const LockIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

export type Presence = "online" | "away" | "offline";
export type PillPerson = { name: string; color: string; me: boolean; presence: Presence };

/** „Luma Reyes · you ● ONLINE“ × „Kofi Mensah NOT HERE YET“ */
export function Pills({ people }: { people: PillPerson[] }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2" data-testid="together-pills">
      {people.map((p, k) => (
        <span key={p.name + k} className="contents">
          {k === 1 && <span aria-hidden className="font-mono text-[13px] text-ink-3">×</span>}
          {p.presence === "away" ? (
            <span className="flex h-9 items-center gap-2 rounded-full pl-2 pr-3.5 text-[14px] font-semibold text-[#3A3A3D]" style={{ boxShadow: `inset 0 0 0 1.5px ${p.color}` }} data-presence="away">
              <span aria-hidden className="flex h-[22px] w-[22px] items-center justify-center rounded-full font-mono text-[9px] font-semibold" style={{ boxShadow: `inset 0 0 0 1.5px ${p.color}` }}>{initials(p.name)}</span>
              {p.name}{p.me ? " · you" : ""}
              <span className="ping font-mono text-[9px] tracking-[0.1em] text-ink-3">NOT HERE YET</span>
            </span>
          ) : (
            <span className={`flex h-9 items-center gap-2 rounded-full pl-2 pr-3.5 text-[14px] font-semibold ${p.presence === "offline" ? "opacity-55" : ""}`} style={{ background: p.color, color: inkOn(p.color) }} data-presence={p.presence}>
              <span aria-hidden className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-ink font-mono text-[9px] font-semibold" style={{ color: p.color }}>{initials(p.name)}</span>
              {p.name}{p.me ? " · you" : ""}
              <span aria-hidden className={`box-border h-[7px] w-[7px] rounded-full ${p.presence === "offline" ? "border-[1.5px] border-dashed border-ink" : "bg-ink"}`} />
              <span className="font-mono text-[9px] tracking-[0.1em] text-ink">{p.presence === "offline" ? "OFFLINE" : "ONLINE"}</span>
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[11px] tracking-[0.1em] text-ink-3">{children}</p>;
}

export function H1({ children, size = 88 }: { children: ReactNode; size?: 88 | 96 }) {
  return <h1 className={`mt-3.5 font-extrabold tracking-[-0.055em] ${size === 96 ? "text-[96px] leading-[0.86]" : "text-[88px] leading-[0.9]"}`}>{children}</h1>;
}

/** Abschnittskopf: Linie, Nummer, Titel, rechts eine Mono-Zeile */
export function SectionHead({ n, title, right }: { n: string; title: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t-2 border-ink pt-3">
      <h2 className="flex items-center gap-2.5">
        <span className="flex h-[22px] items-center rounded-full bg-ink px-2 font-mono text-[10px] font-medium text-bg">{n}</span>
        <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">{title}</span>
      </h2>
      {right !== undefined && <span className="ml-auto font-mono text-[10px] font-medium tracking-[0.1em] text-ink-3">{right}</span>}
    </div>
  );
}

/** Dunkle Karte „LAPTOP TO LAPTOP“ */
export function LaptopCard({ head, body }: { head: string; body: string }) {
  return (
    <div className="rounded-[14px] border border-line bg-surface p-1.5">
      <div className="flex flex-col gap-2.5 rounded-[9px] bg-ink p-5 text-bg">
        <span className="flex justify-between font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC]"><span>LAPTOP TO LAPTOP</span><LockIcon /></span>
        <span className="text-[30px] font-extrabold leading-[0.95] tracking-[-0.04em]">{head}</span>
        <span className="text-[14px] leading-[1.45] text-[#C4C4C8]">{body}</span>
      </div>
    </div>
  );
}

export function Cta({ children, onClick, disabled, busy, testid }: { children: ReactNode; onClick: () => void; disabled?: boolean; busy?: boolean; testid?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-busy={busy || undefined} data-testid={testid} className="cta flex h-[58px] items-center justify-between gap-3.5 rounded-full bg-ink px-6 text-[17px] font-semibold text-bg shadow-cta disabled:opacity-60">
      <span className="flex items-center gap-3">{children}</span><Arrow />
    </button>
  );
}

export function Ghost({ children, onClick, disabled, testid }: { children: ReactNode; onClick: () => void; disabled?: boolean; testid?: string }) {
  return <button type="button" onClick={onClick} disabled={disabled} data-testid={testid} className="flex h-[52px] items-center justify-center rounded-full px-[22px] text-[16px] font-semibold shadow-[inset_0_0_0_1.5px_var(--color-ink)] disabled:opacity-50">{children}</button>;
}

/** Grauer, gesperrter Knopf mit Mono-Hinweis rechts („Build the mix · WAITING FOR KOFI“) */
export function Waiting({ children, tag, testid }: { children: ReactNode; tag: string; testid?: string }) {
  return (
    <span aria-disabled="true" data-testid={testid} className="flex h-[52px] items-center justify-between rounded-full px-[22px] text-[16px] font-semibold text-ink-4 shadow-[inset_0_0_0_1.5px_var(--color-chip-border)]">
      {children}<span className="font-mono text-[10px] tracking-[0.1em]">{tag}</span>
    </span>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <span className="text-center text-[13px] leading-[1.45] text-ink-3">{children}</span>;
}

/** Layout aller Together-Screens: links Inhalt, rechts Spalte (max. 440 px) */
export function Layout({ left, right, testid, extra }: { left: ReactNode; right: ReactNode; testid: string; extra?: Record<string, string> }) {
  return (
    <main className="mx-auto hidden w-full max-w-[1440px] flex-wrap items-start gap-12 px-12 pb-[72px] pt-6 md:flex" data-testid={testid} {...extra}>
      <div className="flex min-w-0 flex-[999_1_620px] flex-col">{left}</div>
      <aside className="flex max-w-[440px] flex-[1_1_340px] flex-col gap-4">{right}</aside>
    </main>
  );
}
