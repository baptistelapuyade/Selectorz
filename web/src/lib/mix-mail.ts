// Mix-Mails (Boards „Mail · Mix-Link an mich“, „Mail · Erinnerung an Kofis Tracks“; weitere folgen mit Schritt 5).
// Aufbau wie die übrigen Mix-Mails: Eyebrow, zweizeilige Überschrift, dunkle Karte mit Platte, ein Button.
import { firstName } from "@/lib/chains";

export type MixMailKind = "mix_link" | "mix_tracks_reminder";
export type MixMailData = {
  chain: { id: string; title: string };
  /** Die andere Person der Selection */
  other: string;
  /** Empfänger */
  me: string;
  /** Tracks des Empfängers (Erinnerung) */
  tracks?: { title: string }[];
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mixMail(kind: MixMailKind, d: MixMailData, site: string) {
  const o = firstName(d.other);
  const title = d.chain.title.trim() || `${firstName(d.me)} and ${o}`;
  const settings = `${site}/settings`;
  const names = (d.tracks ?? []).map((t) => t.title);
  let subject: string, preview: string, eyebrow: string, head: [string, string], label: string, meta: string, body: string, cta: string, url: string, why: string, labelColor: string;
  if (kind === "mix_link") {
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

  const text = [head.join(" "), "", `${title} · ${meta}`, "", body, "", `${cta}: ${url}`, "", "--", why, `Turn off mix emails: ${settings}`].join("\n");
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
<tr><td colspan="2" style="padding:16px 16px 0;${mono};font-size:10px;color:#A6A6AC">${esc(title.toUpperCase())}</td></tr>
<tr><td width="112" style="padding:14px 0 16px 16px;vertical-align:middle">${disc}</td>
<td style="padding:14px 16px 16px 4px;vertical-align:middle"><div style="${mono};font-size:10px;color:${labelColor}">${esc(label)}</div>
<div style="padding-top:4px;font-size:24px;line-height:0.95;font-weight:800;letter-spacing:-0.035em">${esc(title)}</div>
<div style="padding-top:6px;font-size:13px;line-height:1.35;color:#C4C4C8">${esc(meta)}</div></td></tr>
</table></td></tr>
<tr><td style="padding:18px 8px 0;font-size:15px;line-height:1.5">${esc(body)}</td></tr>
<tr><td style="padding:18px 8px 0"><a href="${esc(url)}" style="display:block;background:#111111;color:#EDEDEA;text-decoration:none;font-size:16px;font-weight:600;line-height:54px;padding:0 22px;border-radius:999px">${esc(cta)}<span style="float:right">&rarr;</span></a></td></tr>
<tr><td style="padding:32px 8px 0"><div style="border-top:1px solid #D2D2CE;padding:18px 0 26px;font-size:12px;line-height:1.5;color:#57575A">${esc(why)} <a href="${esc(settings)}" style="color:#57575A">Turn off mix emails</a></div></td></tr>
</table>
</td></tr></table></body></html>`;
  return { subject, text, html, headers: { "List-Unsubscribe": `<${settings}>` } };
}
