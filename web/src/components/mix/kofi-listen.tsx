"use client";
// Kofi hört den Mix und entscheidet (Automix Schritt 6). Boards: KofiApprove3 / DeskKofiApprove4 (anhören),
// KofiApproveChanged / DeskKofiApproveChanged (neu gesendet), KofiChange2 / DeskKofiChange2 (Änderung wünschen),
// KofiChangeSent / DeskKofiChangeSent (gesendet), KofiLive2 / DeskKofiLive3 (live), KofiLinkBroken2 (Link spielt nicht).
import Link from "next/link";
import { useMemo, useState } from "react";
import { track as log } from "@/components/analytics";
import { approveMix, hideMix, reportMixLink, requestMixChange } from "@/app/(build)/mix/actions";
import { Record as Sleeve } from "@/components/selection/record";
import { firstName, type Chain } from "@/lib/chains";
import { inkOn } from "@/lib/color";
import { CHANGE_KINDS, changeShort, initials, mixRows, type ChangeKind } from "@/lib/mix/kofi";
import { clockLong } from "@/lib/mix/press";
import type { MixView } from "@/lib/mix/types";
import { providerOf } from "@/lib/profile";
import { useEmbed } from "./embed";
import { palette, selectionPath, selectionTitle, selectionUrl } from "@/lib/selection";

type View = "approve" | "change" | "sent" | "live" | "broken" | "paused";
const SERVICE: Record<string, string> = { soundcloud: "SoundCloud", mixcloud: "Mixcloud" };

export function KofiListen({ chain, mix, plays }: { chain: Chain; mix: MixView; plays: boolean }) {
  const people = chain.participants;
  const me = people.find((p) => p.me)!;
  const luma = people.find((p) => !p.me)!;
  const col = palette(people.map((p) => ({ role: p.role, color: p.color ?? null })));
  const nameOf = (r: "A" | "B") => people.find((p) => p.role === r)?.name ?? "";
  const title = selectionTitle(chain, nameOf("A"), nameOf("B"));
  const L = firstName(luma.name);
  const pair = `${firstName(nameOf("A"))} × ${firstName(nameOf("B"))}`.toUpperCase();
  const len = mix.length_s ?? 0;
  const rows = useMemo(() => mixRows(chain.entries, mix.cues ?? null, mix.blends ?? null), [chain.entries, mix.cues, mix.blends]);
  const blends = rows.filter((r) => r.blend).map((r) => r.blend!);
  const service = SERVICE[mix.link ? providerOf(mix.link) : ""] ?? "SoundCloud";
  const changed = mix.state === "sent" && (mix.changed_blends ?? []).length > 0 ? mix.changed_blends! : [];

  const [view, setView] = useState<View>(mix.paused ? "paused" : mix.state === "approved" ? "live" : mix.state === "change_requested" ? "sent" : plays ? "approve" : "broken");
  const [asked, setAsked] = useState<{ blend: number; kind: ChangeKind | null; note: string | null } | null>(mix.state === "change_requested" ? (mix.last_change ?? null) : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [told, setTold] = useState(false);
  const [hidden, setHidden] = useState(!!mix.hidden_for_me);
  const [copied, setCopied] = useState(false);
  const [justNow, setJustNow] = useState(false);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void) => {
    if (busy) return;
    setBusy(key); setError("");
    const r = await fn();
    setBusy(null);
    if (!r.ok) { setError(r.error ?? "Something went wrong on our side. Try again in a moment."); return; }
    done();
  };
  const approve = () => run("approve", () => approveMix(mix.id), () => { setView("live"); setJustNow(true); log("mix_approved", { blends: blends.length }); window.scrollTo({ top: 0 }); });
  const copy = async () => { try { await navigator.clipboard.writeText(selectionUrl(chain.id)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* gesperrt */ } };

  const ctx: Ctx = { chain, mix, title, pair, L, me, luma, col, rows, blends, len, service, changed };

  if (view === "change")
    return (
      <ChangeView ctx={ctx} busy={busy === "change"} error={error}
        onBack={() => { setView(plays ? "approve" : "broken"); setError(""); }}
        onSend={(b, k, n) => run("change", () => requestMixChange(mix.id, b, k, n), () => { setAsked({ blend: b, kind: k, note: n || null }); setView("sent"); log("mix_change_requested", { blend: b, kind: k ?? "none" }); window.scrollTo({ top: 0 }); })} />
    );
  if (view === "live")
    return <LiveView ctx={ctx} justNow={justNow} hidden={hidden} copied={copied} onCopy={() => void copy()} busy={busy === "hide"} error={error}
      onHide={() => run("hide", () => hideMix(mix.id, !hidden), () => setHidden(!hidden))} />;

  // Anhören, neu gesendet, Link spielt nicht, Änderung gesendet: gleicher Aufbau
  const broken = view === "broken";
  const sent = view === "sent";
  const paused = view === "paused";
  const who = mix.paused_by_me ? "You" : L;
  const pausedLead = `${who} took back the yes for ${title}. The mix is saved and nothing is public. When you both say yes to the selection again, ${mix.state === "approved" ? "it goes live right away" : "you can approve it here"}.`;
  const head = paused ? "This mix is paused." : sent ? `Sent to ${L}.` : broken ? `${L}’s link doesn’t play.` : changed.length ? `${L} changed ${changed.length === 1 ? `blend ${changed[0]}` : "the blends"}.` : `${L} pressed your chain.`;
  const lead = paused ? pausedLead : sent
    ? `${asked ? `${changeShort(asked)}. ` : ""}${L} fixes it on the laptop and sends the mix again. You get an email. Still not public.`
    : broken
      ? `${service} may have blocked it, or ${L} changed the link. Tell ${L} in one tap, a new link is quick. Nothing is public.`
      : changed.length
        ? `Listen again: ${changed.length === 1 ? `blend ${changed[0]} is` : "the blends are"} ${changed.length === 1 && mix.last_change?.blend === changed[0] && mix.last_change.kind ? mix.last_change.kind : "new"} now. Approve it, or ask for one more change. Still not public.`
        : `Listen first, on ${L}’s private ${service} link. It goes public on both your pages only when you approve.`;
  const leadDesk = !paused && !sent && !broken && !changed.length ? `Listen first, on ${L}’s private ${service} link. It goes public on both your pages only when you say yes.` : lead;
  const mark = (n: number): string | null => (sent && asked?.blend === n ? "CHANGE ASKED" : changed.includes(n) ? "CHANGED" : null);
  const note = sent ? (asked?.note ? { who: "You", label: `YOUR NOTE TO ${L.toUpperCase()}`, text: asked.note, person: me } : null) : mix.note ? { who: L, label: "NOTE WITH THE MIX", text: mix.note, person: luma } : null;

  const actions = paused ? (
    <>
      <button type="button" disabled aria-disabled className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg opacity-40 md:px-[26px]" data-testid="approve">Approve the mix <ArrowR /></button>
      <span className="text-center text-[13px] leading-[1.4] text-ink-3 md:hidden">Opens again when you both say yes. <Link href={`/chain/${chain.id}`} className="font-semibold text-ink underline underline-offset-[3px]">Go to the selection</Link></span>
      <Link href={`/chain/${chain.id}`} className="hidden h-[52px] items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-[22px] text-[15px] font-semibold md:flex">Go to the selection</Link>
    </>
  ) : sent ? (
    <Link href={selectionPath(chain.id)} className="flex h-[50px] items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-[18px] text-[15px] font-semibold md:h-[52px] md:px-[22px]">Back to the selection</Link>
  ) : broken ? (
    <>
      <button type="button" className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg disabled:opacity-40 md:px-[26px]" onClick={() => run("tell", () => reportMixLink(mix.id), () => setTold(true))} aria-busy={busy === "tell" || undefined} disabled={told}>
        {told ? `${L} knows. Thanks.` : `Tell ${L}`} {!told && <ArrowR />}
      </button>
      <span className="text-center text-[13px] leading-[1.4] text-ink-3 md:text-left">Heard it another way? You can still approve: <button type="button" onClick={() => void approve()} className="font-semibold text-ink underline underline-offset-[3px]">Approve without the player</button></span>
    </>
  ) : (
    <>
      <button type="button" className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg disabled:opacity-40 md:px-[26px]" onClick={() => void approve()} aria-busy={busy === "approve" || undefined} data-testid="approve">Approve the mix <ArrowR /></button>
      <button type="button" className="flex h-[50px] items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-[18px] text-[15px] font-semibold md:h-[52px] md:px-[22px]" onClick={() => { setView("change"); setError(""); window.scrollTo({ top: 0 }); }}>Ask for a change</button>
    </>
  );

  return (
    <div className="flex flex-1 flex-col" data-testid="kofi-listen" data-view={view}>
      {/* ───────── Handy ───────── */}
      <div className="flex min-h-full flex-1 flex-col md:hidden">
        <MobileHeader title={title} label={paused ? "MIX · PAUSED" : "MIX · FOR YOU"} back={selectionPath(chain.id)} />
        <section className="mx-4 mt-1 flex flex-col items-center gap-[18px] rounded-[18px] bg-night-bg px-[18px] pb-[18px] pt-[22px] text-night-t1">
          <Disc size={190} title={title} count={rows.length} pair={pair} colors={col} />
          {broken ? (
            <span className="flex items-center gap-3 self-stretch">
              <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full shadow-[inset_0_0_0_1.5px_var(--color-ink-2)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="stroke-night-t2" strokeWidth="2.2" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg></span>
              <span className="flex flex-1 flex-col gap-1"><span className="text-[15px] font-semibold">This link doesn’t play right now.</span><span className="font-mono text-[10px] tracking-[0.08em] text-night-t2">{service.toUpperCase()} · NOT AVAILABLE</span></span>
            </span>
          ) : (
            <MobilePlayer link={mix.link} title={title} meta={`${clockLong(len)} · PRIVATE LINK · ${service.toUpperCase()}`} service={service} />
          )}
        </section>
        {paused && <span className="mx-4 mt-[22px] inline-flex h-7 items-center gap-2 self-start rounded-full px-3 font-mono text-[10px] tracking-[0.12em] shadow-[inset_0_0_0_1.5px_var(--color-ink)]"><span className="box-border h-2 w-2 rounded-full border-[1.5px] border-dashed border-ink" />PAUSED</span>}
        <h1 className={`mx-4 ${paused ? "mt-3" : "mt-[22px]"} text-[40px] font-extrabold leading-[0.9] tracking-[-0.05em]`}>{head}</h1>
        <p className="mx-4 mt-2.5 text-[15px] leading-[1.45] text-ink-2">{lead}</p>
        {note && <NoteCard {...note} color={col[note.person.role]} />}
        <MobileList ctx={ctx} mark={mark} />
        <div className="mt-auto flex flex-col gap-2.5 border-t border-line px-4 pb-6 pt-[18px]">
          {actions}
          {error && <p role="alert" className="text-center text-[13px] text-error-text">{error}</p>}
          {told && <p role="status" className="text-center text-[13px] text-ink-3">{L} gets an email to send a new link.</p>}
        </div>
      </div>

      {/* ───────── Desktop ───────── */}
      <div className="hidden flex-1 flex-col md:flex">
        <DeskHeader pair={pair} col={col} label={paused ? "MIX · PAUSED" : "MIX · FOR YOU"} />
        <main className="mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(0,1fr)_560px] items-start gap-16 px-20 pb-10 pt-11">
          <div className="flex flex-col gap-[22px]">
            <SleeveWithDisc chain={chain} title={title} width={300} />
            <DeskPlayer link={broken ? null : mix.link} title={title} len={len} blends={blends} service={service}
              sub={broken ? `${service.toUpperCase()} · NOT AVAILABLE` : `PRIVATE ${service.toUpperCase()} LINK · NOT PUBLIC YET`} />
            {note && (
              <span className="flex items-start gap-3.5 rounded-2xl border border-line bg-surface p-[18px]">
                <Avatar name={note.person.name} color={col[note.person.role]} size={40} />
                <span className="flex flex-col gap-1">
                  <span className="flex items-baseline gap-2.5"><span className="text-[15px] font-semibold">{note.who}</span><span className="font-mono text-[10px] tracking-[0.12em] text-ink-4">{note.label}</span></span>
                  <span className="text-[17px] leading-[1.4] tracking-[-0.01em]">“{note.text}”</span>
                </span>
              </span>
            )}
          </div>
          <div className="flex flex-col gap-[18px]">
            <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">
              {paused ? <span className="flex items-center gap-2 text-ink"><span className="box-border h-[9px] w-[9px] rounded-full border-[1.5px] border-dashed border-ink" />PAUSED · {who.toUpperCase()} TOOK BACK THE YES</span> : sent ? "YOU ASKED FOR ONE CHANGE" : changed.length ? `PRESSED AGAIN BY ${L.toUpperCase()} · ${changed.map((b) => `BLEND ${b}`).join(", ")} CHANGED` : `PRESSED BY ${L.toUpperCase()} · ${Math.round(len / 60)} MIN · ${blends.length} BLENDS`}
            </span>
            <h1 className="text-[64px] font-extrabold leading-[0.88] tracking-[-0.055em]">{head}</h1>
            <p className="text-[17px] leading-[1.5] text-ink-2">{leadDesk}</p>
            <DeskList ctx={ctx} mark={mark} label={`${rows.length} TRACKS · ${blends.length} BLENDS`} />
          </div>
        </main>
        <footer className="sticky bottom-0 mt-auto border-t border-line bg-bg">
          <div className="mx-auto flex h-[104px] w-full max-w-[1440px] items-center justify-between gap-6 px-20">
            <span className="flex items-center gap-3 text-[14px] leading-[1.4] text-ink-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.A }} />
              {paused ? "Paused. Opens again when you both say yes to the selection." : sent || broken ? "Nothing is public yet." : "Nothing is public yet. Your yes puts it on both pages."}
              {error && <span role="alert" className="text-error-text">{error}</span>}
              {told && <span role="status">{L} gets an email to send a new link.</span>}
            </span>
            <span className="flex items-center gap-3.5 [&>.kofi-cta]:order-2">{actions}</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

type Ctx = {
  chain: Chain; mix: MixView; title: string; pair: string; L: string;
  me: Chain["participants"][number]; luma: Chain["participants"][number];
  col: Record<"A" | "B", string>; rows: ReturnType<typeof mixRows>; blends: { n: number; at: string | null; sec: number | null }[];
  len: number; service: string; changed: number[];
};

// ───────── Bausteine ─────────
const ArrowR = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>;
const Play = ({ size = 14, className = "" }: { size?: number; className?: string }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>;

function Avatar({ name, color, size }: { name: string; color: string; size: number }) {
  return <span className="flex flex-none items-center justify-center rounded-full font-mono text-[10px] font-semibold" style={{ width: size, height: size, background: color, color: inkOn(color) }}>{initials(name)}</span>;
}

function MobileHeader({ title, label, back }: { title: string; label: string; back: string }) {
  return (
    <header className="flex h-14 items-center gap-1 pl-1 pr-4">
      <Link href={back} aria-label="Back" className="flex h-11 w-11 items-center justify-center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></svg></Link>
      <span className="truncate text-[16px] font-semibold">{title}</span>
      <span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-ink-3">{label}</span>
    </header>
  );
}

function DeskHeader({ pair, col, label }: { pair: string; col: Record<"A" | "B", string>; label: string }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-[72px] w-full max-w-[1440px] items-center justify-between px-10">
        <Link href="/home" className="text-[26px] font-extrabold tracking-[-0.045em]">Selectorz</Link>
        <span className="flex items-center gap-2.5 font-mono text-[10px] tracking-[0.12em] text-ink-3">
          <span className="h-2 w-2 rounded-full" style={{ background: col.A }} />{pair}<span className="h-2 w-2 rounded-full" style={{ background: col.B }} />
        </span>
        <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{label}</span>
      </div>
    </header>
  );
}

/** Platte ohne Hülle (Handy) */
function Disc({ size, title, count, pair, colors }: { size: number; title: string; count: number; pair: string; colors: Record<"A" | "B", string> }) {
  const lab = size * 0.38;
  return (
    <span className="press-disc relative flex-none rounded-full shadow-[0_0_0_3px_var(--color-night-line)]" style={{ width: size, height: size }} aria-hidden>
      <span className="absolute left-1/2 top-1/2 flex flex-col items-center justify-center gap-0.5 rounded-full px-2 text-center"
        style={{ width: lab, height: lab, margin: -lab / 2, background: `linear-gradient(90deg, ${colors.A} 50%, ${colors.B} 50%)`, color: inkOn(colors.A) }}>
        <span className="font-mono text-[5px] tracking-[0.12em]">{count} TRACKS</span>
        <span className="line-clamp-2 text-[11px] font-extrabold leading-[0.9] tracking-[-0.04em]">{title}</span>
        <span className="font-mono text-[5px] tracking-[0.12em]">{pair}</span>
      </span>
    </span>
  );
}

/** Hülle mit beiden Fotos, Platte schaut rechts heraus (Desktop) */
function SleeveWithDisc({ chain, title, width }: { chain: Chain; title: string; width: number }) {
  return (
    <div className="relative" style={{ width: width * 1.55, height: width }}>
      <div className="[--disc-out:61%]" style={{ width }}>
        <Sleeve id={chain.id} title={title} people={chain.participants.map((p) => ({ role: p.role, name: p.name, handle: p.handle, color: p.color ?? null, instagram: p.instagram ?? null, photo: p.photo }))} tracks={chain.entries.length} />
      </div>
    </div>
  );
}

function NoteCard({ who, text, person, color }: { who: string; label: string; text: string; person: { name: string }; color: string }) {
  return (
    <section className="mx-4 mt-4 flex gap-3 rounded-[18px] bg-surface p-3.5 shadow-[0_1px_2px_rgba(17,17,17,0.06),0_16px_40px_rgba(17,17,17,0.07)]">
      <Avatar name={person.name} color={color} size={34} />
      <span className="flex flex-col gap-1"><span className="text-[13px] font-semibold">{who}</span><span className="text-[14px] leading-[1.4] text-ink-2">“{text}”</span></span>
    </section>
  );
}

function MobileList({ ctx, mark, pick }: { ctx: Ctx; mark: (n: number) => string | null; pick?: number }) {
  return (
    <section className="mx-4 mt-6 flex flex-col gap-2 border-t-2 border-ink pt-3" data-testid="mix-list">
      <span className="flex justify-between"><span className="text-[18px] font-semibold">In the mix</span>{!pick && <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{ctx.rows.length} TRACKS · {Math.round(ctx.len / 60)} MIN</span>}</span>
      <ol>
        {ctx.rows.map((r) => (
          <li key={r.position} className="contents">
            <span className="flex h-11 items-center gap-2.5 border-t border-line">
              <span className="w-[34px] font-mono text-[10px] text-ink-3">{r.at ?? ""}</span>
              <span className="h-2 w-2 flex-none rounded-full" style={{ background: ctx.col[r.role] }} />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{r.title} <span className="font-normal text-ink-3">· {r.artist}</span></span>
            </span>
            {r.blend && (pick === r.blend.n ? (
              <span className="-mx-2 my-0.5 flex h-[34px] items-center gap-2 rounded-lg bg-ink pl-[52px] text-bg" data-testid={`blend-row-${r.blend.n}`}>
                <span className="font-mono text-[9px] tracking-[0.12em]">BLEND {r.blend.n} · CHANGE THIS</span>
              </span>
            ) : (
              <span className="flex h-[22px] items-center gap-2 pl-11" data-testid={`blend-row-${r.blend.n}`}>
                <span className={`font-mono text-[9px] tracking-[0.12em] ${mark(r.blend.n) ? "font-semibold text-ink" : "text-ink-4"}`}>
                  BLEND {r.blend.n}{mark(r.blend.n) ? ` · ${mark(r.blend.n)}` : ""}
                </span>
                {mark(r.blend.n) === "CHANGED" && <span className="h-1.5 w-1.5 rounded-full bg-ink" />}
              </span>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

function DeskList({ ctx, mark, label, pick, pickKind, onBlend }: { ctx: Ctx; mark: (n: number) => string | null; label: string; pick?: number; pickKind?: ChangeKind | null; onBlend?: (n: number) => void }) {
  return (
    <section className="flex flex-col gap-1.5 rounded-[20px] bg-night-bg px-[26px] py-6 text-night-t1" data-testid="mix-list">
      <span className="flex items-baseline justify-between pb-1.5"><span className="text-[24px] font-extrabold tracking-[-0.035em]">{pick ? ctx.title : "In the mix"}</span><span className="font-mono text-[10px] tracking-[0.12em] text-night-t2">{label}</span></span>
      <ol>
        {ctx.rows.map((r) => (
          <li key={r.position} className="contents">
            <span className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3.5 border-t border-night-line py-3">
              <span className="flex h-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold" style={{ background: ctx.col[r.role], color: inkOn(ctx.col[r.role]) }}>{String(r.position).padStart(2, "0")}</span>
              <span className="flex min-w-0 flex-col gap-[3px]">
                <span className="truncate text-[16px] font-semibold">{r.title} <span className="font-normal text-night-t2">· {r.artist}</span></span>
                {r.comment && <span className="truncate text-[12px] italic text-night-t2">“{r.comment}”</span>}
              </span>
              <span className="font-mono text-[10px] tracking-[0.12em] text-night-t3">{r.at ?? ""}</span>
            </span>
            {r.blend && (pick === r.blend.n ? (
              <span className="-mx-2.5 my-1 flex items-center gap-3 rounded-[12px] bg-night-surface px-3.5 py-2.5 shadow-[inset_0_0_0_1.5px_var(--color-night-t1)]" data-testid={`blend-row-${r.blend.n}`}>
                <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-night-t1 text-ink"><Play size={11} /></span>
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="font-mono text-[10px] tracking-[0.12em]">BLEND {r.blend.n}{r.blend.at ? ` · ${r.blend.at}` : ""} · YOUR PICK</span>
                  <span className="text-[13px] text-night-t2">{r.title} into {ctx.rows[ctx.rows.indexOf(r) + 1]?.title}</span>
                </span>
                {pickKind && <span className="rounded-full bg-orange px-2 py-1 font-mono text-[10px] tracking-[0.12em] text-ink">{pickKind.toUpperCase()}</span>}
              </span>
            ) : (
              <span className="flex h-[30px] items-center gap-2.5 pl-[58px]" data-testid={`blend-row-${r.blend.n}`}>
                <span className="h-px flex-1 bg-[repeating-linear-gradient(90deg,var(--color-ink-2)_0_4px,transparent_4px_8px)]" />
                <span className={`font-mono text-[9px] tracking-[0.12em] ${mark(r.blend.n) ? "font-semibold text-night-t1" : "text-night-t3"}`}>BLEND {r.blend.n}{r.blend.at ? ` · ${r.blend.at}` : ""}{mark(r.blend.n) ? ` · ${mark(r.blend.n)}` : ""}</span>
                <button type="button" onClick={() => onBlend?.(r.blend!.n)} aria-label={`Play blend ${r.blend.n}`} className="flex h-[22px] w-[22px] items-center justify-center rounded-full text-night-t2 shadow-[inset_0_0_0_1px_var(--color-ink-2)]"><Play size={8} /></button>
              </span>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

function MobilePlayer({ link, title, meta, service }: { link: string | null; title: string; meta: string; service: string }) {
  const p = useEmbed(link);
  return (
    <>
      <span className="flex items-center gap-3 self-stretch">
        <button type="button" onClick={() => p.seek(0)} aria-label={`Load ${service} player and play`} className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-night-t1 text-ink" data-testid="play"><Play /></button>
        <span className="flex flex-1 flex-col gap-1"><span className="text-[15px] font-semibold">{title} · the mix</span><span className="font-mono text-[10px] tracking-[0.08em] text-night-t2">{meta}</span></span>
      </span>
      {p.iframe ?? <span className="self-stretch border-t border-night-line pt-3 font-mono text-[10px] leading-[1.5] tracking-[0.06em] text-night-t2">TAP PLAY TO LOAD THE {service.toUpperCase()} PLAYER · DATA GOES TO {service.toUpperCase()}</span>}
    </>
  );
}

/** Pseudo-Wellenform (keine Audiodaten auf Kofis Seite), Blends als schwarze Marken an ihrer Zeit */
function useBars(n: number, len: number, blends: { sec: number | null }[]) {
  return useMemo(() => {
    const marks = new Set(blends.filter((b) => b.sec != null && len > 0).map((b) => Math.min(n - 1, Math.round((b.sec! / len) * (n - 1)))));
    return Array.from({ length: n }, (_, i) => ({ h: marks.has(i) ? 56 : Math.round(24 + 30 * Math.abs(Math.sin(i * 0.61) * Math.cos(i * 0.17))), mark: marks.has(i) }));
  }, [n, len, blends]);
}

function DeskPlayer({ link, title, len, blends, service, sub }: { link: string | null; title: string; len: number; blends: { n: number; sec: number | null }[]; service: string; sub: string }) {
  const p = useEmbed(link);
  const bars = useBars(100, len, blends);
  return (
    <section className="flex flex-col gap-3.5 rounded-[20px] border border-line bg-surface px-6 py-[22px]" data-testid="mix-player">
      <span className="flex items-center gap-3.5">
        <button type="button" disabled={!link} onClick={() => p.seek(0)} aria-label={`Load ${service} player and play`} className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-full bg-ink text-bg disabled:bg-transparent disabled:text-ink-4 disabled:shadow-[inset_0_0_0_1.5px_var(--color-field-border)]" data-testid="play"><Play size={16} /></button>
        <span className="flex flex-1 flex-col gap-[3px]"><span className="text-[18px] font-semibold">{title} · the mix</span><span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{sub}</span></span>
        <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{clockLong(len)}</span>
      </span>
      <div className="relative pt-[22px]">
        {blends.map((b) => b.sec != null && len > 0 && (
          <button key={b.n} type="button" disabled={!link} onClick={() => p.seek(Math.max(0, b.sec! - 10))} aria-label={`Jump to just before blend ${b.n}`}
            className="absolute -top-0.5 -translate-x-1/2 font-mono text-[9px] tracking-[0.12em] text-ink-3 hover:text-ink" style={{ left: `${(b.sec! / len) * 100}%` }}>B{b.n}</button>
        ))}
        <div className="flex h-14 items-center justify-between" aria-hidden>
          {bars.map((x, i) => <span key={i} className={`w-1 rounded-[3px] ${x.mark ? "bg-ink" : "bg-[#CFCFCA]"}`} style={{ height: x.h }} />)}
        </div>
      </div>
      {p.iframe}
      <span className="text-[13px] text-ink-3">Black marks are the {blends.length === 5 ? "five" : blends.length} blends. Click one to jump right before it. Play loads the {service} player, data goes to {service}.</span>
    </section>
  );
}

// ───────── Änderung wünschen ─────────
function ChangeView({ ctx, busy, error, onBack, onSend }: { ctx: Ctx; busy: boolean; error: string; onBack: () => void; onSend: (blend: number, kind: ChangeKind | null, note: string) => void }) {
  const [blend, setBlend] = useState<number | null>(null);
  const [kind, setKind] = useState<ChangeKind | null>(null);
  const [note, setNote] = useState("");
  const b = ctx.blends.find((x) => x.n === blend) ?? null;
  const from = blend ? ctx.rows[blend - 1] : null, to = blend ? ctx.rows[blend] : null;
  const summary = blend ? changeShort({ blend, kind }) : null;
  const send = () => { if (blend) onSend(blend, kind, note.trim()); };
  const p = useEmbed(ctx.mix.link);
  const bars = useMemo(() => Array.from({ length: 48 }, (_, i) => ({ h: Math.round(16 + 38 * Math.abs(Math.sin(i * 0.73) * Math.cos(i * 0.21))), x: 2 + i * 2 })), []);

  const kinds = (big: boolean) => (
    <span role="radiogroup" aria-label="What to change" className={`flex flex-wrap ${big ? "gap-2" : "gap-1.5"}`}>
      {CHANGE_KINDS.map(([k, label, sym]) => (
        <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(kind === k ? null : k)}
          className={big
            ? `flex h-11 items-center gap-2 rounded-full px-[18px] text-[15px] font-semibold ${kind === k ? "bg-ink text-bg" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-chip-border)]"}`
            : `flex h-8 items-center rounded-full border px-2.5 text-[13px] font-semibold ${kind === k ? "border-ink bg-ink text-bg" : "border-chip-border bg-surface-sunken"}`}>
          {big && <span className="font-mono text-[13px]">{sym}</span>}{label}
        </button>
      ))}
    </span>
  );
  const blendsPick = (big: boolean) => (
    <span role="radiogroup" aria-label="Which blend" className={`flex ${big ? "gap-2" : "gap-1.5"}`}>
      {ctx.blends.map((x) => (
        <button key={x.n} type="button" role="radio" aria-checked={blend === x.n} onClick={() => setBlend(x.n)} data-testid={`pick-blend-${x.n}`}
          className={big
            ? `flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-[14px] ${blend === x.n ? "press-cta bg-ink text-bg" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-chip-border)]"}`
            : `flex h-10 flex-1 items-center justify-center rounded-[10px] text-[14px] font-semibold ${blend === x.n ? "bg-ink text-bg" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-chip-border)]"}`}>
          {big ? <><span className="text-[18px] font-extrabold">{x.n}</span><span className={`font-mono text-[9px] tracking-[0.12em] ${blend === x.n ? "text-night-t2" : "text-ink-4"}`}>{x.at ?? ""}</span></> : x.n}
        </button>
      ))}
    </span>
  );
  const noteField = (big: boolean) => (
    <>
      <label htmlFor={big ? "chg-note-d" : "chg-note"} className={`${big ? "text-[15px]" : "mt-2 text-[14px]"} font-semibold`}>Note <span className="font-normal text-ink-3">(optional)</span></label>
      <textarea id={big ? "chg-note-d" : "chg-note"} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. start it after the vocal"
        className={`h-[84px] resize-none rounded-lg border border-field-border bg-surface outline-none focus:border-ink ${big ? "p-3.5 text-[16px]" : "p-3 text-[15px]"}`} />
    </>
  );

  return (
    <div className="flex flex-1 flex-col" data-testid="kofi-listen" data-view="change">
      <div className="flex flex-1 flex-col md:hidden">
        <header className="flex h-14 items-center gap-1 pl-1 pr-4">
          <button type="button" onClick={onBack} aria-label="Back" className="flex h-11 w-11 items-center justify-center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></svg></button>
          <span className="truncate text-[16px] font-semibold">{ctx.title}</span>
          <span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-ink-3">ASK FOR A CHANGE</span>
        </header>
        <h1 className="mx-4 mt-2 text-[40px] font-extrabold leading-[0.9] tracking-[-0.05em]">What should {ctx.L} change?</h1>
        <p className="mx-4 mt-2.5 text-[15px] leading-[1.45] text-ink-2">Pick the blend and say what you hear. {ctx.L} fixes it on the laptop and sends it again.</p>
        <section className="mx-4 mt-[22px] flex flex-col gap-2.5">
          <span className="text-[14px] font-semibold">Which blend</span>
          {blendsPick(false)}
          {blend && <span className="text-[13px] text-ink-3">Blend {blend} · {from?.title} into {to?.title}{b?.at ? ` · ${b.at}` : ""}</span>}
        </section>
        <section className="mx-4 mt-[18px] flex flex-col gap-2">
          <span className="text-[14px] font-semibold">What to change <span className="font-normal text-ink-3">· one tap is enough</span></span>
          {kinds(false)}
          {noteField(false)}
          {summary && <span className="rounded-[10px] bg-surface px-3 py-2.5 text-[13px] text-ink-2">{ctx.L} gets: <b>{summary}</b></span>}
        </section>
        <MobileList ctx={ctx} mark={() => null} pick={blend ?? undefined} />
        <div className="mt-auto flex flex-col gap-2.5 border-t border-line px-4 pb-6 pt-[18px]">
          <button type="button" className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg disabled:opacity-40 md:px-[26px]" disabled={!blend} onClick={send} aria-busy={busy || undefined}>Send to {ctx.L} <ArrowR /></button>
          <button type="button" onClick={onBack} className="text-center text-[14px] font-semibold underline underline-offset-[3px]">Cancel</button>
          {error && <p role="alert" className="text-center text-[13px] text-error-text">{error}</p>}
        </div>
      </div>

      <div className="hidden flex-1 flex-col md:flex">
        <DeskHeader pair={ctx.pair} col={ctx.col} label="ASK FOR A CHANGE" />
        <main className="mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(0,1fr)_560px] items-start gap-16 px-20 pb-10 pt-11">
          <div className="flex flex-col gap-[22px]">
            <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">ASK FOR A CHANGE · {ctx.title.toUpperCase()}</span>
            <h1 className="text-[64px] font-extrabold leading-[0.88] tracking-[-0.055em]">What should {ctx.L} change?</h1>
            <p className="max-w-[560px] text-[17px] leading-[1.5] text-ink-2">Pick the blend and say what you hear. {ctx.L} fixes it on the laptop and sends it again.</p>
            <section className="flex flex-col gap-2.5"><span className="text-[15px] font-semibold">Which blend</span>{blendsPick(true)}</section>
            {blend && (
              <section className="flex flex-col gap-3.5 rounded-[20px] border border-line bg-surface px-6 py-[22px]">
                <span className="flex items-center gap-3.5">
                  <button type="button" onClick={() => p.seek(Math.max(0, (b?.sec ?? 0) - 20))} aria-label={`Play blend ${blend}`} className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-ink text-bg"><Play size={15} /></button>
                  <span className="flex flex-1 flex-col gap-[3px]"><span className="text-[18px] font-semibold">Blend {blend}{b?.at ? ` · ${b.at}` : ""}</span><span className="text-[13px] text-ink-3">{from?.title} into {to?.title}</span></span>
                  <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">PLAYS 20 S BEFORE</span>
                </span>
                <div className="relative h-24 overflow-hidden rounded-[12px] bg-surface-sunken" aria-hidden>
                  {bars.map((x, i) => <span key={`a${i}`} className="absolute w-[5px] rounded-[3px]" style={{ left: `${x.x}%`, top: (96 - x.h) / 2 - 6, height: x.h, background: ctx.col[from?.role ?? "A"], opacity: x.x < 30 ? 1 : Math.max(0.15, 1 - (x.x - 30) / 50) }} />)}
                  {bars.map((x, i) => <span key={`b${i}`} className="absolute w-[5px] rounded-[3px] mix-blend-multiply" style={{ left: `${x.x + 1}%`, top: (96 - x.h) / 2 + 2, height: Math.max(14, x.h - 8), background: ctx.col[to?.role ?? "B"], opacity: x.x < 30 ? 0.15 : Math.min(1, 0.15 + (x.x - 30) / 50) }} />)}
                  <span className="absolute inset-y-0 left-[30%] w-1/2 border-x-[1.5px] border-dashed border-ink bg-ink/[0.04]" />
                  <span className="absolute left-[31%] top-1.5 font-mono text-[9px] tracking-[0.12em] text-ink">BLEND</span>
                </div>
                {p.iframe}
                <span className="flex justify-between font-mono text-[10px] tracking-[0.12em]">
                  <span style={{ color: ctx.col[from?.role ?? "A"] }}>{from?.title.toUpperCase()} · {firstName(ctx.chain.participants.find((x) => x.role === from?.role)?.name ?? "").toUpperCase()}</span>
                  <span style={{ color: ctx.col[to?.role ?? "B"] }}>{to?.title.toUpperCase()} · {firstName(ctx.chain.participants.find((x) => x.role === to?.role)?.name ?? "").toUpperCase()}</span>
                </span>
              </section>
            )}
            <section className="flex flex-col gap-2.5"><span className="text-[15px] font-semibold">What to change <span className="font-normal text-ink-3">· one tap is enough</span></span>{kinds(true)}</section>
            <section className="flex flex-col gap-2">{noteField(true)}</section>
          </div>
          <div className="flex flex-col gap-[18px]">
            <DeskList ctx={ctx} mark={() => null} label={blend ? `BLEND ${blend} MARKED` : `${ctx.rows.length} TRACKS · ${ctx.blends.length} BLENDS`} pick={blend ?? undefined} pickKind={kind} onBlend={setBlend} />
            {summary && (
              <span className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-[18px] py-4">
                <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{ctx.L.toUpperCase()} GETS</span>
                <span className="text-[16px] font-semibold">{summary}</span>
                <span className="ml-auto text-[13px] text-ink-3">plus your note, if you add one</span>
              </span>
            )}
          </div>
        </main>
        <footer className="sticky bottom-0 mt-auto border-t border-line bg-bg">
          <div className="mx-auto flex h-[104px] w-full max-w-[1440px] items-center justify-between gap-6 px-20">
            <span className="flex items-center gap-3 text-[14px]"><button type="button" onClick={onBack} className="font-semibold underline underline-offset-[3px]">Back to the mix</button>{error && <span role="alert" className="text-error-text">{error}</span>}</span>
            <button type="button" className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg disabled:opacity-40 md:px-[26px]" disabled={!blend} onClick={send} aria-busy={busy || undefined}>Send to {ctx.L} <ArrowR /></button>
          </div>
        </footer>
      </div>
    </div>
  );
}

// ───────── Live ─────────
function LiveView({ ctx, justNow, hidden, copied, onCopy, onHide, busy, error }: { ctx: Ctx; justNow: boolean; hidden: boolean; copied: boolean; onCopy: () => void; onHide: () => void; busy: boolean; error: string }) {
  const { chain, title, L } = ctx;
  const a = chain.participants.find((p) => p.me)!;
  const b = chain.participants.find((p) => !p.me)!;
  const stamp = justNow ? "● YOU APPROVED · JUST NOW" : "● YOU APPROVED";
  const take = (
    <span className="text-[13px] leading-[1.45] text-ink-3 md:text-[14px] md:leading-[1.5]">
      {hidden ? <>Off your page. <button type="button" onClick={onHide} aria-busy={busy || undefined} className="font-semibold text-ink underline underline-offset-[3px]">Put it back</button> any time.</>
        : <>Changed your mind? <button type="button" onClick={onHide} aria-busy={busy || undefined} className="font-semibold text-ink underline underline-offset-[3px]">Take it off my page</button> any time.<span className="hidden md:inline"> It stays on {L}’s page.</span></>}
      {error && <span role="alert" className="block text-error-text">{error}</span>}
    </span>
  );
  const pages = [a, b].filter((p) => !(p.me && hidden)).map((p) => {
    const other = p.me ? b : a;
    return { p, other, handle: (p.handle ?? firstName(p.name)).toUpperCase() };
  });
  const sticker = (size: number) => (
    <span className="absolute -right-[18px] -top-[18px] flex rotate-12 flex-col items-center justify-center rounded-full bg-lime font-extrabold leading-none tracking-[-0.02em] text-ink shadow-[0_10px_24px_rgba(0,0,0,0.25)]" style={{ width: size, height: size, fontSize: size > 80 ? 15 : 13 }}>
      LIVE<span className="font-mono font-medium tracking-[0.1em]" style={{ fontSize: size > 80 ? 10 : 9 }}>{hidden ? `${L.toUpperCase()}’S PAGE` : "BOTH PAGES"}</span>
    </span>
  );
  return (
    <div className="flex flex-1 flex-col" data-testid="kofi-listen" data-view="live">
      <div className="flex flex-1 flex-col md:hidden">
        <header className="flex h-14 items-center gap-1 pl-4 pr-4"><Link href="/home" className="text-[18px] font-extrabold tracking-[-0.03em]">Selectorz</Link><span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-ink-3">MIX · LIVE</span></header>
        <section className="mx-4 mt-3 flex h-[250px] items-center pl-1">
          <div className="relative" style={{ width: 325, height: 210 }}><SleeveWithDisc chain={chain} title={title} width={210} />{sticker(76)}</div>
        </section>
        <span className="mx-4 mt-[22px] font-mono text-[10px] tracking-[0.12em] text-ok">{stamp}</span>
        <h1 className="mx-4 mt-2.5 text-[46px] font-extrabold leading-[0.88] tracking-[-0.055em]">It’s out. On both pages.</h1>
        <p className="mx-4 mt-3 text-[15px] leading-[1.45] text-ink-2">{L} gets a ping. {title} now sits under Played with on both your pages.</p>
        <section className="mx-4 mt-[18px] flex flex-col gap-2">
          {pages.map(({ p, other, handle }) => (
            <span key={p.role} className="flex items-center gap-3 rounded-[18px] bg-surface p-3 shadow-[0_1px_2px_rgba(17,17,17,0.06),0_16px_40px_rgba(17,17,17,0.07)]">
              <span className="press-disc flex h-[38px] w-[38px] flex-none items-center justify-center rounded-full"><span className="h-3.5 w-3.5 rounded-full" style={{ background: `linear-gradient(90deg, ${ctx.col.A} 50%, ${ctx.col.B} 50%)` }} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] text-ink-3"><span className="h-2 w-2 rounded-full" style={{ background: ctx.col[p.role] }} />{handle} · PLAYED WITH</span>
                <span className="truncate text-[15px] font-semibold">{title} <span className="font-normal text-ink-3">· with {other.name}</span></span>
              </span>
              <span className="rounded-full bg-lime px-[7px] py-[3px] font-mono text-[9px] tracking-[0.12em]">NEW</span>
            </span>
          ))}
        </section>
        <span className="mx-4 mt-4">{take}</span>
        <div className="mt-auto flex flex-col gap-2.5 border-t border-line px-4 pb-6 pt-[18px]">
          <Link href={`${selectionPath(chain.id)}?story=mix`} className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg disabled:opacity-40 md:px-[26px]">Share the mix <ArrowR /></Link>
          <span className="text-center text-[12px] text-ink-3">A story for Instagram, or just the link</span>
          <button type="button" onClick={onCopy} className="flex h-[50px] items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-[18px] text-[15px] font-semibold md:h-[52px] md:px-[22px]">{copied ? "Copied" : "Copy link"}</button>
        </div>
      </div>

      <div className="hidden flex-1 flex-col md:flex">
        <DeskHeader pair={ctx.pair} col={ctx.col} label="MIX · LIVE" />
        <main className="mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(0,1fr)_600px] items-start gap-16 px-20 pb-12 pt-11">
          <div className="relative" style={{ width: 496, height: 320 }}><SleeveWithDisc chain={chain} title={title} width={320} />{sticker(96)}</div>
          <div className="flex flex-col gap-[18px]">
            <span className="font-mono text-[10px] tracking-[0.12em] text-ok">{stamp}</span>
            <h1 className="text-[72px] font-extrabold leading-[0.86] tracking-[-0.06em]">It’s out. On both pages.</h1>
            <p className="text-[17px] leading-[1.5] text-ink-2">{L} gets a ping. {title} now sits under Played with on both your pages.</p>
            <span className="flex gap-3">
              {pages.map(({ p, other }) => (
                <div key={p.role} className="flex-1 overflow-hidden rounded-2xl border border-line bg-surface">
                  <div className="flex h-[34px] items-center gap-2 border-b border-line-soft bg-surface-sunken px-3.5">
                    <Avatar name={p.name} color={ctx.col[p.role]} size={20} />
                    <span className="truncate font-mono text-[10px] tracking-[0.12em] text-ink-3">SELECTORZ.ART/{(p.handle ?? "").toUpperCase()}</span>
                  </div>
                  <div className="flex flex-col gap-2.5 p-3.5">
                    <span className="flex items-center justify-between"><span className="text-[15px] font-semibold">Played with</span><span className="rounded-full bg-lime px-[7px] py-[3px] font-mono text-[9px] tracking-[0.12em]">NEW</span></span>
                    <span className="flex items-center gap-3 rounded-[12px] bg-night-bg p-2.5 text-night-t1">
                      <span className="press-disc flex h-11 w-11 flex-none items-center justify-center rounded-full"><span className="h-4 w-4 rounded-full" style={{ background: `linear-gradient(90deg, ${ctx.col.A} 50%, ${ctx.col.B} 50%)` }} /></span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="truncate text-[15px] font-extrabold tracking-[-0.02em]">{title}</span><span className="truncate text-[11px] text-night-t2">with {other.name} · {Math.round(ctx.len / 60)} min</span></span>
                    </span>
                  </div>
                </div>
              ))}
            </span>
            <span className="mt-1.5 flex items-center gap-2.5">
              <Link href={`${selectionPath(chain.id)}?story=mix`} className="kofi-cta cta press-cta flex h-[58px] items-center justify-between gap-7 whitespace-nowrap rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg disabled:opacity-40 md:px-[26px]">Share the mix <ArrowR /></Link>
              <button type="button" onClick={onCopy} className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px] font-semibold">{copied ? "Copied" : "Copy link"}</button>
            </span>
            <span className="-mt-1.5 text-[13px] text-ink-3">Share opens the story of the mix. Copy link is the quick one.</span>
            <span className="border-t border-line pt-3.5">{take}</span>
          </div>
        </main>
      </div>
    </div>
  );
}
