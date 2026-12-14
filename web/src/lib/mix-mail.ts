// Mix-Mails (Boards MailMixLink, MailMixTracks, MailMixPressed, MailMixReminder, MailMixApproved, MailMixChange,
// MailMixLinkBroken, MailMixPaused, MailMixTogether, MailMixLive; jeweils Handy und Desktop).
// Aufbau wie die übrigen Mix-Mails: Eyebrow, zweizeilige Überschrift, dunkle Karte mit Platte, ein Button.
import { firstName } from "@/lib/chains";

export type MixMailKind = "mix_link" | "mix_tracks_reminder" | "mix_sent" | "mix_reminder" | "mix_approved" | "mix_change" | "mix_link_broken" | "mix_paused" | "mix_together" | "mix_live";
export type MixMailMix = {
  length_s?: number | null;
  note?: string | null;
  link?: string | null;
  blends?: number[] | null;
  changed_blends?: number[] | null;
  sent_count?: number | null;
  change?: { blend: number; kind: string | null; note: string | null } | null;
  /** Alle Tracks der Selection (Reihenfolge der Kette) */
  all?: { position: number; title: string; artist: string }[] | null;
};
export type MixMailData = {
  chain: { id: string; title: string };
  /** Die andere Person der Selection */
  other: string;
  /** Empfänger */
  me: string;
  /** Tracks des Empfängers (Erinnerung) */
  tracks?: { title: string }[];
  mix?: MixMailMix | null;
  /** Mix it together (Mix-Link an mich) */
  together?: boolean;
};

const KIND_WORD: Record<string, string> = { shorter: "Shorter", longer: "Longer", later: "Later", earlier: "Earlier" };
const clock = (sec: number) => { const s = Math.max(0, Math.round(sec)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`; };
const WORDS = ["zero", "one", "two", "three", "four", "five", "six"];
/** „Six tracks, five blends“ */
function trackLine(n: number) {
  const b = Math.max(0, n - 1);
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  return `${cap(WORDS[n] ?? String(n))} tracks, ${WORDS[b] ?? String(b)} blend${b === 1 ? "" : "s"}`;
}
/** „Blend 3 · Shorter“ und „Slow Motor into Harbour Lights · 15:30“ */
export function changeLabel(m: MixMailMix): { short: string; head: string; meta: string } {
  const c = m.change!;
  const kind = c.kind ? KIND_WORD[c.kind] : null;
  const all = m.all ?? [];
  const a = all[c.blend - 1], b = all[c.blend];
  const at = m.blends?.[c.blend - 1];
  const meta = [a && b ? `${a.title} into ${b.title}` : null, at != null ? clock(at) : null].filter(Boolean).join(" · ");
  return { short: kind ? `Blend ${c.blend} · ${kind}` : `Blend ${c.blend}`, head: kind ? `Blend ${c.blend}, ${kind.toLowerCase()}.` : `Blend ${c.blend}.`, meta };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mixMail(kind: MixMailKind, d: MixMailData, site: string) {
  const o = firstName(d.other);
  const title = d.chain.title.trim() || `${firstName(d.me)} and ${o}`;
  const settings = `${site}/settings`;
  const names = (d.tracks ?? []).map((t) => t.title);
  let subject: string, preview: string, eyebrow: string, head: [string, string], label: string, meta: string, body: string, cta: string, url: string, why: string, labelColor: string;
  let big = title, quote: string | null = null, length: string | null = null, cardTag: string | null = null;
  const m = d.mix ?? {};
  const mins = m.length_s ? Math.round(m.length_s / 60) : null;
  if (m.length_s) length = clock(m.length_s);
  const count = m.all?.length ?? 6;
  const withOther = `You get this because you pressed a mix with ${d.other}.`;
  if (kind === "mix_sent" || kind === "mix_reminder") {
    const changed = (m.changed_blends ?? []).filter((x) => x >= 1);
    const again = kind === "mix_sent" && changed.length > 0;
    if (kind === "mix_sent") {
      subject = again ? `${o} changed ${changed.length === 1 ? `blend ${changed[0]}` : "the blends"} in ${title}` : `${o} pressed your chain into a mix`;
      preview = again ? `Listen again, then say yes.` : `${title}${mins ? `, ${mins} minutes` : ""}. Listen first, then say yes.`;
      eyebrow = "AUTOMIX · FOR YOU";
      head = again ? [`${o} changed`, changed.length === 1 ? `blend ${changed[0]}.` : "the blends."] : [`${o} made a mix`, "of your chain."];
      label = again ? (changed.length === 1 ? `BLEND ${changed[0]} CHANGED` : `BLENDS ${changed.join(", ")} CHANGED`) : `PRESSED BY ${o.toUpperCase()}`;
      meta = trackLine(count);
      quote = m.note ? `“${m.note}”` : null;
      body = "It only goes public on both your pages when you approve. Or ask for a change in one tap.";
      why = `You get this because you are in a track chain with ${d.other}.`;
    } else {
      subject = `${o}’s mix is waiting for you`;
      preview = `${title} is not public until you listen.`;
      eyebrow = "AUTOMIX · STILL WAITING";
      head = ["Still on your", "list?"];
      label = "WAITING FOR YOU";
      meta = `Pressed by ${o} 3 days ago`;
      body = "No rush. It stays private until you say yes. This is the only reminder for this mix.";
      why = "One reminder per mix, never more.";
    }
    cta = "Listen and decide";
    url = `${site}/mix/${d.chain.id}/listen`;
    labelColor = "#F0532A";
  } else if (kind === "mix_approved") {
    subject = `${o} approved ${title}`;
    preview = "It’s live on both your pages. Time to share it.";
    eyebrow = "AUTOMIX · APPROVED";
    head = [`${o} said yes.`, "It’s out."];
    label = "LIVE ON BOTH PAGES";
    meta = `Approved by ${o} just now`;
    body = "SoundCloud upload, story and link are unlocked now.";
    cta = "Get it out there";
    url = `${site}/s/${d.chain.id}`;
    why = withOther;
    labelColor = "#F0532A";
  } else if (kind === "mix_change") {
    const c = m.change ? changeLabel(m) : { short: "One change", head: "One change.", meta: "" };
    subject = `${o} asked for one change`;
    preview = `${c.short}. Fix it and send it again.`;
    eyebrow = "AUTOMIX · ONE CHANGE";
    head = ["Almost.", c.head];
    label = `${o.toUpperCase()} ASKED`;
    big = c.short;
    meta = c.meta;
    quote = m.change?.note ? `“${m.change.note}”` : null;
    const n = m.change?.blend ?? 1;
    body = `Open it on your laptop: Automix jumps straight to blend ${n}. Press again and it goes back to ${o}.`;
    cta = `Fix blend ${n}`;
    url = `${site}/mix/${d.chain.id}?fix=${n}`;
    why = withOther;
    labelColor = "#F0532A";
  } else if (kind === "mix_link_broken") {
    subject = `${o} says the link doesn’t play`;
    preview = `${title} is still private. Send a new link.`;
    eyebrow = "AUTOMIX · LINK";
    head = ["The link", "doesn’t play."];
    label = `${o.toUpperCase()} SAYS`;
    big = "Link doesn’t play";
    meta = (m.link ?? "").replace(/^https:\/\//, "");
    body = "SoundCloud may have blocked it, or the link changed. Paste a new private link, Mixcloud works too. Nothing is public.";
    cta = "Send a new link";
    url = `${site}/mix/${d.chain.id}?then=press`;
    why = withOther;
    labelColor = "#F0532A";
  } else if (kind === "mix_paused") {
    // Die andere Person hat das Ja zur Selection zurückgenommen (PO 10.12.)
    subject = `${o} took ${title} off for now`;
    preview = "The mix is saved. Nothing is public.";
    eyebrow = "AUTOMIX · PAUSED";
    head = ["Paused", "for now."];
    label = `${o.toUpperCase()} TOOK BACK THE YES`;
    big = `${title} is off both pages`;
    meta = "Selection, mix and story link";
    body = "Your blends are saved, keep mixing if you like. Sending is paused. When you both say yes to the selection again, the mix picks up where it was, and an approved mix goes live right away.";
    cta = "Open the selection";
    url = `${site}/chain/${d.chain.id}`;
    why = withOther;
    labelColor = "#F0532A";
  } else if (kind === "mix_together") {
    // Einladung zu „Mix it together“ (Board MailMixTogether)
    subject = `${o} wants to mix ${title} with you, live`;
    preview = "Back to back, at two laptops. Bring your three tracks.";
    eyebrow = "AUTOMIX · TOGETHER";
    head = ["Mix it", "together."];
    label = `${o.toUpperCase()} IS IN THE SESSION`;
    big = `${title}, back to back`;
    meta = "Bring your three tracks";
    body = `Open this on your laptop and drop your three tracks. They go straight from your laptop to ${o}’s browser, encrypted. Nothing is uploaded or saved. One of you has the decks at a time, the other listens along and asks for them.`;
    cta = "Join on your laptop";
    url = `${site}/mix/${d.chain.id}`;
    why = `You get this because you finished a selection with ${d.other}.`;
    labelColor = "#F0532A";
    cardTag = `${count} TRACKS`;
  } else if (kind === "mix_live") {
    // Together: Link eingefügt, ohne zweite Freigabe live (Board MailMixLive)
    subject = `${title} is live on both pages`;
    preview = "You pressed it together. Time to share it.";
    eyebrow = "AUTOMIX · LIVE";
    head = ["It’s out.", "On both pages."];
    label = `${o.toUpperCase()} ADDED THE LINK`;
    big = `${title} · the mix`;
    meta = "Selection page and both profiles";
    body = "You both said ready, so there was no second approval. The mix is on the selection page and on both your profiles. You can take it off your page anytime.";
    cta = "Share the mix";
    url = `${site}/mix/${d.chain.id}/listen`;
    why = withOther;
    labelColor = "#F0532A";
  } else if (kind === "mix_link" && d.together) {
    // Together: die eingeladene Person mailt sich den Link vom Handy (Board MailMixLinkTogether)
    subject = `Your mix link for ${title}`;
    preview = `Open it on your laptop to mix with ${o}.`;
    eyebrow = "AUTOMIX · TOGETHER · FOR YOUR LAPTOP";
    head = ["Open this on", "your laptop."];
    label = `MIXING LIVE WITH ${o.toUpperCase()}`;
    meta = "Six tracks, three each";
    body = `You two mix live, each in your own laptop’s browser. Drop in your three, they go straight to ${o}’s laptop. Nothing gets uploaded.`;
    cta = "Join on my laptop";
    url = `${site}/mix/${d.chain.id}`;
    why = "You asked for this link on your phone.";
    labelColor = "#F0532A";
  } else if (kind === "mix_link") {
    subject = `Your mix link for ${title}`;
    preview = "Open it on your laptop to press the mix.";
    eyebrow = "AUTOMIX · FOR YOUR LAPTOP";
    head = ["Open this on", "your laptop."];
    label = "READY TO PRESS";
    meta = "Six tracks, three each";
    body = `Automix runs in your laptop’s browser. Your files never leave it. Drop in your three, ${o} sends the other three.`;
    cta = "Open on my laptop";
    url = `${site}/mix/${d.chain.id}`;
    why = "You asked for this link on your phone.";
    labelColor = "#F0532A";
  } else {
    subject = `${o} is still waiting for your tracks`;
    preview = `${names.join(", ")}. Send them your usual way.`;
    eyebrow = "AUTOMIX · YOUR THREE";
    head = [`${o} needs`, names.length === 3 ? "your three." : "your tracks."];
    label = "FOR THE MIX";
    meta = names.join(" · ");
    body = `Send them your usual way: AirDrop, WeTransfer or your messenger. Then tap below so ${o} knows. This is the only reminder.`;
    cta = "Open the request";
    url = `${site}/mix/${d.chain.id}/ask`;
    why = `${o} asked for them 3 days ago. One reminder, never more.`;
    labelColor = "#F0532A";
  }

  const text = [head.join(" "), "", `${big} · ${meta}`, ...(quote ? [quote] : []), "", body, "", `${cta}: ${url}`, "", "--", why, `Turn off mix emails: ${settings}`].join("\n");
  const mono = "font-family:'Geist Mono',Menlo,Consolas,monospace;letter-spacing:0.12em";
  const disc = `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="96" height="96" align="center" valign="middle" style="width:96px;height:96px;border-radius:48px;background:#1B1B1E;border:2px solid #26262A">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="17" height="34" bgcolor="#8C93FF" style="border-radius:17px 0 0 17px"></td><td width="17" height="34" bgcolor="#F0532A" style="border-radius:0 17px 17px 0"></td></tr></table></td></tr></table>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#EDEDEA;color:#111111;font-family:'Inter Tight',Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(preview)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDEDEA"><tr><td align="center" style="padding:28px 12px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:4px 8px 0"><span style="font-size:16px;font-weight:800;letter-spacing:-0.03em">Selectorz</span></td></tr>
<tr><td style="padding:18px 8px 0;${mono};font-size:10px;color:#57575A">${esc(eyebrow)}</td></tr>
<tr><td style="padding:12px 8px 0;font-size:40px;line-height:0.92;font-weight:800;letter-spacing:-0.05em">${esc(head[0])}<br>${esc(head[1])}</td></tr>
<tr><td style="padding:18px 8px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#111111;border-radius:10px;color:#EDEDEA">
<tr><td colspan="2" style="padding:16px 16px 0;${mono};font-size:10px;color:#A6A6AC">${cardTag ? `${esc(title.toUpperCase())} · SELECTION<span style="float:right">${esc(cardTag)}</span>` : `${esc(title.toUpperCase())}${length ? ` · MIX<span style="float:right">${esc(length)}</span>` : ""}`}</td></tr>
<tr><td width="112" style="padding:14px 0 16px 16px;vertical-align:middle">${disc}</td>
<td style="padding:14px 16px 16px 4px;vertical-align:middle"><div style="${mono};font-size:10px;color:${labelColor}">${esc(label)}</div>
<div style="padding-top:4px;font-size:24px;line-height:0.95;font-weight:800;letter-spacing:-0.035em">${esc(big)}</div>
<div style="padding-top:6px;font-size:13px;line-height:1.35;color:#C4C4C8">${esc(meta)}</div></td></tr>
${quote ? `<tr><td colspan="2" style="padding:0 16px 16px"><div style="padding-top:12px;border-top:1px solid #2A2A2E;font-size:13px;line-height:1.45;color:#C4C4C8;font-style:italic">${esc(quote)}</div></td></tr>` : ""}
</table></td></tr>
<tr><td style="padding:18px 8px 0;font-size:15px;line-height:1.5">${esc(body)}</td></tr>
<tr><td style="padding:18px 8px 0"><a href="${esc(url)}" style="display:block;background:#111111;color:#EDEDEA;text-decoration:none;font-size:16px;font-weight:600;line-height:54px;padding:0 22px;border-radius:999px">${esc(cta)}<span style="float:right">&rarr;</span></a></td></tr>
<tr><td style="padding:32px 8px 0"><div style="border-top:1px solid #D2D2CE;padding:18px 0 26px;font-size:12px;line-height:1.5;color:#57575A">${esc(why)} <a href="${esc(settings)}" style="color:#57575A">Turn off mix emails</a></div></td></tr>
</table>
</td></tr></table></body></html>`;
  return { subject, text, html, headers: { "List-Unsubscribe": `<${settings}>` } };
}
