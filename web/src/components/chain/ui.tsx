"use client";

import Link from "next/link";
import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { TrackInput, WorksWith } from "@/components/build/track-input";
import { track as log } from "@/components/analytics";
import { firstName, ROLE_COLOR, urlKey as urlKeyOf, type Entry, type PageTrack, type Role } from "@/lib/chains";
import type { RoleColors } from "@/lib/selection";
import { inkOn } from "@/lib/color";
import type { DraftTrack } from "@/lib/build/draft";
import { embedSrc, providerOf, PROVIDER_LABEL } from "@/lib/profile";
import { copyText } from "@/lib/copy";

// Kopf der Kettenseiten (Boards DeskChain*3): Logo, „A × B“ mit Personenfarben, rechts der Stand
export function ChainHeader({ a, b, right, rightMobile, mobileTitle, colors = ROLE_COLOR }: { a: string; b: string | null; right: string; rightMobile?: string; mobileTitle?: string; colors?: RoleColors }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-4 px-4 md:h-[72px] md:px-10">
      {mobileTitle && (
        <Link href="/home" aria-label="Back to your rounds" className="-ml-3 flex items-center gap-1 text-[16px] font-semibold md:hidden">
          <span className="flex h-11 w-11 items-center justify-center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></svg></span>
          {mobileTitle}
        </Link>
      )}
      <Link href="/home" className={`text-[18px] font-extrabold tracking-[-0.03em] md:block md:text-[26px] md:tracking-[-0.045em] ${mobileTitle ? "hidden" : ""}`}>Selectorz</Link>
      <span className="label-mono mx-auto hidden items-center gap-2 text-ink-2 sm:flex" aria-hidden>
        <span className="h-2 w-2 rounded-full" style={{ background: colors.A }} />
        {firstName(a).toUpperCase()} × {b ? firstName(b).toUpperCase() : "?"}
        <span className="h-2 w-2 rounded-full" style={{ background: colors.B }} />
      </span>
      <span className="label-mono ml-auto text-ink-3 sm:ml-0">{rightMobile ? <><span className="sm:hidden">{rightMobile}</span><span className="hidden sm:inline">{right}</span></> : right}</span>
      </div>
    </header>
  );
}

// Untere Leiste mit Hinweis links und Hauptknopf rechts
export function Bar({ note, children, noteBelow }: { note?: React.ReactNode; children: React.ReactNode; noteBelow?: boolean }) {
  return (
    <div className="sticky bottom-0 z-10 mt-auto border-t border-line bg-bg">
      <div className={`mx-auto flex w-full max-w-[1440px] gap-3 px-4 md:flex-row md:items-center md:justify-between md:px-20 md:py-5 ${noteBelow ? "flex-col-reverse gap-2.5 pb-6 pt-[18px]" : "flex-col py-4"}`}>
        {note ? <span className={`text-[13px] leading-[1.4] text-ink-2 md:text-left md:text-[15px] ${noteBelow ? "text-center" : ""}`}>{note}</span> : <span />}
        <span className="flex flex-col gap-2 md:flex-row md:items-center">{children}</span>
      </div>
    </div>
  );
}

export function Cta({ children, onClick, disabled, busy = false, href, type = "button" }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; busy?: boolean; href?: string; type?: "button" | "submit" }) {
  const cls = "cta flex h-[58px] items-center justify-between gap-7 rounded-full bg-ink px-7 text-[16px] font-semibold text-night-t1 shadow-cta disabled:bg-field-border disabled:shadow-none";
  if (href) return <Link href={href} className={cls}>{children} <span aria-hidden className="cta-arrow">→</span></Link>;
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} aria-busy={busy} className={cls}>
      <span>{children}</span>
      <span aria-hidden className="cta-arrow">→</span>
    </button>
  );
}

export const Num = ({ n, role, open, color }: { n: number; role?: Role; open?: boolean; color?: string }) => {
  const c = role ? (color ?? ROLE_COLOR[role]) : undefined;
  return (
    <span
      className={`flex h-[26px] w-10 flex-none items-center justify-center rounded-full font-mono text-[11px] font-semibold ${open ? "border border-dashed" : role ? "text-ink" : "border border-night-line text-night-t3"}`}
      style={c ? (open ? { borderColor: c, color: c } : { background: c, color: inkOn(c) }) : undefined}
    >
      {String(n).padStart(2, "0")}
    </span>
  );
};

// Ein Player zur Zeit (MEDIA-09), geladen erst nach Tippen (MEDIA-07)
const Play = createContext<{ on: string | null; set: (id: string | null) => void }>({ on: null, set: () => {} });
export function PlayProvider({ children }: { children: React.ReactNode }) {
  const [on, set] = useState<string | null>(null);
  // Next 16 versteckt verlassene Seiten nur (Activity), statt sie abzubauen: Player beim Verstecken stoppen
  useLayoutEffect(() => () => set(null), []);
  return <Play.Provider value={{ on, set }}>{children}</Play.Provider>;
}
export function usePlay(id: string, url: string) {
  const { on, set } = useContext(Play);
  const src = embedSrc(url);
  const playing = on === id && !!src;
  return {
    src,
    playing,
    toggle: () => {
      set(playing ? null : id);
      if (!playing) log("media_opened", { provider: providerOf(url) });
    },
  };
}

export function PlayButton({ id, url, title, big, dark, fill, sm }: { id: string; url: string; title: string; big?: boolean; dark?: boolean; fill?: string; sm?: boolean }) {
  const { src, playing, toggle } = usePlay(id, url);
  const size = sm ? "h-10 w-10 md:h-14 md:w-14" : big ? "h-12 w-12 md:h-14 md:w-14" : "h-10 w-10";
  if (!src)
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title} on ${PROVIDER_LABEL[providerOf(url)]}`}
        className={`flex ${size} flex-none items-center justify-center rounded-full border-[1.5px] ${dark ? "border-night-t1" : "border-ink"}`}>
        ↗
      </a>
    );
  return (
    <button type="button" onClick={toggle} aria-label={playing ? `Stop ${title}` : `Play ${title}`}
      style={fill ? { background: fill, color: "#111" } : undefined}
      className={`pop flex ${size} flex-none items-center justify-center rounded-full ${fill ? "" : big ? "bg-orange text-ink" : `border-[1.5px] ${dark ? "border-night-t1" : "border-ink"}`}`}>
      {playing ? <span className="text-[11px] font-bold">❚❚</span> : <svg width={big ? 14 : 11} height={big ? 14 : 11} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>}
    </button>
  );
}

export function PlayFrame({ id, url, title }: { id: string; url: string; title: string }) {
  const { src, playing } = usePlay(id, url);
  if (!playing || !src) return null;
  return <iframe title={`${PROVIDER_LABEL[providerOf(url)]} player: ${title}`} src={src} allow="autoplay; encrypted-media" className="mt-3 h-[166px] w-full rounded-[10px]" />;
}

// Der zuletzt gespielte Track der anderen Person, groß und spielbar (Board „Your turn“)
export function LastPlayed({ e, who }: { e: Entry; who: string }) {
  const id = `last-e${e.position}`; // eigene ID: dieselbe Position in der Kette rechts ist ein anderer Player
  return (
    <section className="order-first mt-1 rounded-[12px] bg-night-bg px-3.5 py-3 text-night-t1 md:order-none md:mt-0 md:rounded-[18px] md:px-[60px] md:py-6" aria-label={`${who} played`}>
      <div className="relative flex items-center gap-3 md:gap-4">
        <span className="md:absolute md:-left-[46px]"><Num n={e.position} role={e.role} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px] md:gap-1">
          <span className="label-mono text-night-t2 md:text-night-t3">{who.toUpperCase()} PLAYED</span>
          <span className="text-[15px] font-semibold [overflow-wrap:anywhere] md:text-[24px] md:font-extrabold md:leading-tight md:tracking-[-0.035em]">
            {e.title}{e.artist && <span className="font-normal text-night-t2 md:font-extrabold md:text-night-t1"> · {e.artist}</span>}
          </span>
          {e.comment && <span className="text-[13px] italic text-night-t2 md:text-[15px]">“{e.comment}”</span>}
        </span>
        <PlayButton id={id} url={e.url} title={e.title} big sm dark />
      </div>
      <PlayFrame id={id} url={e.url} title={e.title} />
    </section>
  );
}

// Die Kette rechts: gespielte Tracks, der eigene offene Platz, die kommenden Plätze
export function ChainList({ title, entries, target, names, mine, pick, colors, note = "One player at a time. Players load only when you tap play." }: {
  title: string; entries: Entry[]; target: number; names: Record<Role, string>; mine: Role; pick: number | null; colors?: Record<Role, string>; note?: string;
}) {
  const roleAt = (pos: number): Role => (pos % 2 === 1 ? "A" : "B");
  return (
    <section className="flex flex-col rounded-[22px] bg-night-bg p-5 text-night-t1 md:p-7" aria-label="The chain">
      <span className="flex items-baseline justify-between pb-4">
        <span className="text-[26px] font-extrabold tracking-[-0.045em] md:text-[30px] [overflow-wrap:anywhere]">{title}</span>
        <span className="label-mono flex-none text-night-t3">{entries.length} OF {target}</span>
      </span>
      <ol className="flex flex-col">
        {Array.from({ length: target }, (_, i) => {
          const pos = i + 1;
          const e = entries.find((x) => x.position === pos);
          if (e)
            return (
              <li key={pos} className="border-t border-night-line py-3.5" data-testid={`entry-${pos}`}>
                <span className="flex items-center gap-3">
                  <Num n={pos} role={e.role} color={colors?.[e.role]} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[16px] [overflow-wrap:anywhere]"><b className="font-semibold">{e.title}</b>{e.artist && <span className="text-night-t2"> · {e.artist}</span>}</span>
                    {e.comment && <span className="text-[14px] italic text-night-t2">“{e.comment}”</span>}
                  </span>
                  <span className="label-mono hidden text-night-t3 sm:block">{names[e.role] ? firstName(names[e.role]).toUpperCase() : e.role === mine ? "YOU" : ""}</span>
                  <PlayButton id={`e${pos}`} url={e.url} title={e.title} dark />
                </span>
                <PlayFrame id={`e${pos}`} url={e.url} title={e.title} />
              </li>
            );
          const r = roleAt(pos);
          const you = pos === pick;
          return (
            <li key={pos} className="flex items-center gap-3 border-t border-night-line py-3.5">
              <Num n={pos} role={you ? r : undefined} open={you} color={(colors ?? ROLE_COLOR)[r]} />
              <span className={`flex-1 ${you ? "text-[17px] font-semibold" : "text-[15px] text-night-t3"}`} style={you ? { color: (colors ?? ROLE_COLOR)[r] } : undefined}>
                {you ? "You pick this one" : names[r] ? `${firstName(names[r])}’s pick` : r === mine ? "Your pick" : "Your guest’s pick"}
              </span>
              {you && <span aria-hidden className="ping mr-3 h-2.5 w-2.5 rounded-full" style={{ background: (colors ?? ROLE_COLOR)[r], boxShadow: `0 0 0 5px ${(colors ?? ROLE_COLOR)[r]}44` }} />}
            </li>
          );
        })}
      </ol>
      <p className="pt-3 text-[14px] leading-[1.4] text-night-t3">{note}</p>
    </section>
  );
}

// Fortschritt in sechs Balken (Board „Invite“): Personenfarben für gespielte Plätze
export function Progress({ entries, target, colors = ROLE_COLOR }: { entries: { role: Role }[]; target: number; colors?: RoleColors }) {
  return (
    <span className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${target}, minmax(0,1fr))` }} aria-hidden>
      {Array.from({ length: target }, (_, i) => (
        <span key={i} className="h-2 rounded-full" style={{ background: entries[i] ? colors[entries[i].role] : "#D6D6D1" }} />
      ))}
    </span>
  );
}

// Teilen-Knöpfe wie im Board (DeskChainStart3, NOTIFY-08): WhatsApp, Instagram, Telegram, More…
// Instagram hat keinen Web-Teilen-Link: Link wird kopiert, Hinweis zum Einfügen in eine DM.
export function ShareChips({ url, text, disabled, grid }: { url: string | null; text: string; disabled?: boolean; grid?: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  const canShare = useSyncExternalStore(noop, () => typeof navigator !== "undefined" && !!navigator.share, () => false);
  // Mobil im Raster (ChainHandoff2): zentriert, graue Fläche ohne Rand; sonst weiß mit Rand
  const chip = grid
    ? "flex h-11 items-center justify-center gap-2 rounded-full bg-surface-sunken px-4 text-[14px] font-semibold disabled:opacity-40 md:justify-start md:border md:border-line md:bg-surface md:hover:border-ink"
    : "flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px] font-semibold disabled:opacity-40 hover:border-ink";
  const dot = (c: string) => <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: c }} />;
  const msg = url ? `${text} ${url}` : "";
  const off = disabled || !url;
  return (
    <span className="flex flex-col gap-2">
      <span className={grid ? "grid grid-cols-2 gap-2 md:flex md:flex-wrap" : "flex flex-wrap gap-2"}>
        <a aria-disabled={off} href={off ? undefined : `https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"
          className={`${chip} ${off ? "pointer-events-none opacity-40" : ""}`}>{dot("#25D366")}WhatsApp</a>
        <button type="button" disabled={off} className={chip}
          onClick={async () => {
            try {
              if (!(await copyText(url!))) throw new Error("copy");
              setNote("Link copied. Paste it into an Instagram DM.");
            } catch {
              setNote("Copy the link above and paste it into an Instagram DM.");
            }
          }}>{dot("#D6249F")}Instagram</button>
        <a aria-disabled={off} href={off ? undefined : `https://t.me/share/url?url=${encodeURIComponent(url ?? "")}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"
          className={`${chip} ${off ? "pointer-events-none opacity-40" : ""}`}>{dot("#2AABEE")}Telegram</a>
        {canShare && (
          <button type="button" disabled={off} className={chip} onClick={() => navigator.share({ text, url: url! }).catch(() => {})}>More…</button>
        )}
      </span>
      {note && <span role="status" className="text-[13px] text-ok">{note}</span>}
    </span>
  );
}

// Einladungslink (Board DeskChainStart3): weiße Karte, Link kopieren, teilen, Fortschritt; ersetzen, abschalten.
// pending: Track 1 ist noch nicht gespeichert, die Karte zeigt schon, was kommt.
export function InviteCard({ url, onRenew, onRevoke, busy, title = "Who plays track 2?", pending, entries = [{ role: "A" }], colors = ROLE_COLOR }: {
  url: string | null; onRenew?: () => void; onRevoke?: () => void; busy: boolean; title?: string; pending?: boolean; entries?: { role: Role }[]; colors?: RoleColors;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!url) return;
    try {
      if (!(await copyText(url))) throw new Error("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Feld ist markierbar */
    }
  };
  return (
    <section className="flex flex-col gap-5 rounded-[22px] bg-surface p-5 shadow-[0_1px_2px_rgba(17,17,17,0.06),0_24px_60px_rgba(17,17,17,0.08)] md:p-8" aria-labelledby="invite-title">
      <span className="flex items-center gap-3">
        <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-ink font-mono text-[12px] font-semibold text-night-t1">2</span>
        <span className="text-[20px] font-semibold tracking-[-0.02em]">Invite one DJ</span>
      </span>
      <h2 id="invite-title" className="text-[32px] font-extrabold leading-[0.92] tracking-[-0.045em] md:text-[40px]">{title}</h2>
      {url || pending ? (
        <>
          <span className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input readOnly value={url ?? ""} placeholder="Your link appears here" aria-label="Your invite link" onFocus={(e) => e.target.select()}
              className="h-14 min-w-0 flex-1 rounded-s border border-[#F4F4F1] bg-[#F4F4F1] px-4 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-ink-3" />
            <button type="button" onClick={copy} disabled={!url} className="cta h-14 flex-none rounded-full bg-ink px-6 text-[16px] font-semibold text-night-t1 shadow-cta disabled:bg-field-border disabled:shadow-none">
              {copied ? "Copied" : "Copy link"}
            </button>
          </span>
          <ShareChips url={url} text="Play the next track with me on Selectorz:" />
          <p className="text-[14px] leading-[1.45] text-ink-2">
            {pending && !url ? "Save track 1 and your link is ready. " : ""}Send it to one person. The first DJ who joins gets the spot. We don’t email people who aren’t on Selectorz yet.
          </p>
        </>
      ) : (
        <p className="text-[14px] leading-[1.45] text-ink-2">
          For safety we only show an invite link once. Lost it? Make a new one. The old link stops working.
        </p>
      )}
      <span className="flex flex-col gap-2.5 border-t border-[#E2E2DE] pt-4">
        <span className="flex justify-between"><span className="label-mono text-ink-3">THE CHAIN</span><span className="label-mono text-ink-3">{pending && !url ? 0 : entries.length} OF 6</span></span>
        <span className="grid grid-cols-6 gap-1.5" aria-hidden>
          {Array.from({ length: 6 }, (_, i) => {
            const done = !(pending && !url) && entries[i];
            const next = i === (pending && !url ? 0 : entries.length);
            const role: Role = i % 2 ? "B" : "A";
            return <span key={i} className={`h-2 rounded-full ${next ? "ping" : ""}`} style={{ background: done ? colors[done.role] : next ? colors[role] : "rgba(17,17,17,0.18)" }} />;
          })}
        </span>
      </span>
      {!pending && (onRenew || onRevoke) && (
        <span className="flex flex-wrap gap-x-5 gap-y-2 text-[14px]">
          {onRenew && (
            <button type="button" disabled={busy} onClick={onRenew} className="link-hover font-semibold underline underline-offset-4 disabled:opacity-50">
              Make a new link
            </button>
          )}
          {url && onRevoke && (
            <button type="button" disabled={busy} onClick={onRevoke} className="link-hover font-semibold text-ink-2 underline underline-offset-4 disabled:opacity-50">
              Turn off this link
            </button>
          )}
        </span>
      )}
    </section>
  );
}

export type Pick = { track: DraftTrack | null; comment: string };

// Track wählen: Link einfügen oder von der eigenen Seite; dazu „Why this one?“ (CHAIN-05, CHAIN-06)
export function TrackPick({ value, onChange, page, n, taken }: {
  value: Pick; onChange: (p: Pick) => void; page: PageTrack[]; n: number; taken: string[];
}) {
  const [tab, setTab] = useState<"link" | "page">("link");
  const [key, setKey] = useState(0); // TrackInput neu aufsetzen, wenn von der Seite gewählt wird
  const [all, setAll] = useState(false);
  const dup = value.track && taken.includes(urlKeyOf(value.track.url));
  const shown = all ? page : page.slice(0, 3);
  return (
    <div className="flex flex-col gap-4">
      {page.length > 0 && (
        <span role="tablist" className="grid grid-cols-2 rounded-full bg-[rgba(17,17,17,0.08)] p-1 md:flex md:self-start">
          {(["link", "page"] as const).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`flex h-10 items-center justify-center gap-2 rounded-full px-[18px] text-[14px] font-semibold ${tab === t ? "bg-ink text-night-t1" : ""}`}>
              {t === "link" ? "Paste a link" : <>From your page <span className="font-mono text-[10px] opacity-80">{page.length}</span></>}
            </button>
          ))}
        </span>
      )}
      {tab === "page" ? (
        // Liste wie Board DeskChainYourTurnList3: Titel über zwei Zeilen, Artist, Herkunft · Plattform
        <div className="flex flex-col gap-2.5">
          <ul className="flex flex-col gap-2" aria-label="Tracks from your page">
            {shown.map((t) => {
              const on = value.track?.url === t.url;
              const used = taken.includes(urlKeyOf(t.url));
              return (
                <li key={t.url} className="flex items-center gap-3 rounded-[12px] bg-surface p-3 md:gap-3.5 md:px-3.5" style={on ? { boxShadow: "0 0 0 2px #111111" } : undefined}>
                  <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                    <span className="line-clamp-2 text-[15px] font-semibold leading-[1.2] md:text-[16px]">{t.title}</span>
                    {t.artist && <span className="truncate text-[13px] text-ink-2">{t.artist}</span>}
                    <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{`${t.from} · ${PROVIDER_LABEL[providerOf(t.url)]}`.toUpperCase()}{used ? " · ALREADY IN THIS ROUND" : ""}</span>
                  </span>
                  {/* Mobil ein runder Auswahlknopf (ChainYourTurn2), Desktop „Use this“ (DeskChainYourTurnList3) */}
                  <button type="button" disabled={used} aria-pressed={on} aria-label={`Use ${t.title}`}
                    onClick={() => {
                      onChange({ ...value, track: { url: t.url, title: t.title, artist: t.artist, provider: providerOf(t.url), fetched: "ok" } });
                      setKey((k) => k + 1);
                    }}
                    className={`flex flex-none items-center justify-center rounded-full disabled:opacity-40 max-md:h-7 max-md:w-7 md:h-9 md:px-3.5 md:text-[13px] md:font-semibold ${on ? "bg-ink text-night-t1" : "border-[1.5px] border-field-border md:border-ink"}`}>
                    <span className="hidden md:inline">{on ? "Selected" : "Use this"}</span>
                    {on && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden className="md:hidden"><path d="M5 12l5 5 9-10" /></svg>}
                  </button>
                </li>
              );
            })}
          </ul>
          {!all && page.length > 3 && (
            <button type="button" onClick={() => setAll(true)} className="link-hover self-start text-[13px] font-semibold underline underline-offset-[3px]">Show all {page.length}</button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <span className="text-[14px] font-semibold">Track link</span>
          <TrackInput key={key} label={`Link of track ${n}`} placeholder="Paste a track link" track={value.track} onChange={(t) => onChange({ ...value, track: t })} />
          {!value.track && <WorksWith />}
        </div>
      )}
      {dup && <p role="alert" className="text-[13px] text-error-text">That track is already in this round. Pick another one.</p>}
      {/* „Why this one?“ erst, wenn ein Track gewählt ist (Boards DeskChainYourTurn3, DeskChainConfirm2) */}
      {value.track && (
        <label className="flex flex-col gap-2 text-[14px] font-semibold">
          <span className="flex justify-between">
            <span>Why this one? <span className="font-normal text-ink-3">Optional</span></span>
            <span className="font-mono text-[11px] font-normal tracking-[0.12em] text-ink-3">{value.comment.length}/140</span>
          </span>
          <input value={value.comment} maxLength={140} onChange={(e) => onChange({ ...value, comment: e.target.value })}
            className="field h-[52px] rounded-s border border-field-border bg-surface px-4 text-[15px] font-normal outline-none focus:border-2 focus:border-ink" />
        </label>
      )}
    </div>
  );
}

export const pickReady = (p: Pick, taken: string[]) => !!p.track && !!p.track.title.trim() && !taken.includes(urlKeyOf(p.track.url));

const noop = () => () => {};
