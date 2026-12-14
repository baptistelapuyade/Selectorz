"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendMail } from "@/lib/mail";
import { checkLink, type LinkCheck } from "@/lib/mix/link-check";
import { linkService, tidyLink } from "@/lib/mix/press";
import { mixMail } from "@/lib/mix-mail";
import { processNotifications } from "@/lib/notify";
import { siteOrigin } from "@/lib/site-origin";
import { createClient } from "@/lib/supabase/server";

type Ok = { ok: true };
type Fail = { ok: false; error: string; code?: string };

const ERRORS: Record<string, string> = {
  not_authenticated: "You're logged out. Log in again, nothing is lost.",
  not_allowed: "That's not possible for this mix.",
  not_ready: "Mixing starts once your selection is complete.",
  locked: "The mix is already pressed. Changing who mixes isn't possible anymore.",
  too_early: "You can send a reminder three days after asking.",
  stale: "This mix changed in another tab. Reload to pick up the latest version.",
  too_big: "This mix is too big to save.",
  already_reminded: "You already sent the one reminder.",
  bad_link: "That's not a SoundCloud or Mixcloud link.",
  not_pressed: "Press the mix first, then send it.",
  bad_press: "Something went wrong while pressing. Press it again.",
  not_sent: "This mix isn't waiting for your yes anymore. Reload to see where it stands.",
  bad_blend: "Pick a blend first.",
  not_public: "Mixing opens when you both say yes to the selection.",
  paused: "This mix is paused. It opens again when you both say yes to the selection.",
  not_your_decks: "The decks just switched. Ask for them again.",
};

function fail(message: string | undefined): Fail {
  const code = Object.keys(ERRORS).find((k) => (message ?? "").includes(k));
  return { ok: false, error: code ? ERRORS[code] : "Something went wrong on our side. Try again in a moment.", code };
}
const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

async function call(fn: string, args: Record<string, unknown>): Promise<Ok | Fail> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  return error ? fail(error.message) : { ok: true };
}

// Automix-Karte auf dem Abschluss: Mix anlegen (oder den bestehenden öffnen) und hin
export async function startMix(chainId: string): Promise<Fail> {
  if (!isId(chainId)) return fail("not_allowed");
  const r = await call("start_mix", { p_chain: chainId, p_mode: "one" });
  if (!r.ok) return r;
  redirect(`/mix/${chainId}`);
}

export async function askTracks(mix: string) {
  return isId(mix) ? call("ask_tracks", { p_mix: mix }) : fail("not_allowed");
}

export async function markTracksSent(mix: string, sent: boolean) {
  return isId(mix) ? call("mark_tracks_sent", { p_mix: mix, p_sent: !!sent }) : fail("not_allowed");
}

// Kofi: „I'd rather mix it myself“
export async function swapMixer(mix: string, chainId: string): Promise<Fail> {
  if (!isId(mix) || !isId(chainId)) return fail("not_allowed");
  const r = await call("swap_mixer", { p_mix: mix });
  if (!r.ok) return r;
  redirect(`/mix/${chainId}`);
}

// „Send one reminder“: Ereignis anlegen und gleich verschicken (wie bei den Ketten-Mails)
export async function remindTracks(mix: string) {
  if (!isId(mix)) return fail("not_allowed");
  const r = await call("remind_tracks", { p_mix: mix });
  if (r.ok) after(() => processNotifications());
  return r;
}

// „Email me the link“ (Handy): nur an die eigene Adresse, nie an eine eingegebene
export async function emailMeLink(chainId: string): Promise<Ok | Fail> {
  if (!isId(chainId)) return fail("not_allowed");
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims?.email as string | undefined;
  if (!email) return fail("not_authenticated");
  const { data: c } = await supabase.rpc("chain_view", { p_chain: chainId });
  if (!c) return fail("not_allowed");
  const people = (c.participants ?? []) as { me: boolean; name: string }[];
  // Together: eigener Text (Board MailMixLinkTogether)
  const { data: v } = await supabase.rpc("mix_view", { p_chain: chainId });
  const m = mixMail("mix_link", {
    chain: { id: chainId, title: String(c.title ?? "") },
    me: people.find((p) => p.me)?.name ?? "",
    other: people.find((p) => !p.me)?.name ?? "",
    together: (v as { mode?: string } | null)?.mode === "together",
  }, await siteOrigin());
  const ok = await sendMail({ to: email, subject: m.subject, text: m.text, html: m.html, headers: m.headers });
  return ok ? { ok: true as const } : { ok: false as const, error: "We couldn't send the email right now. Copy the link instead." };
}

// 02/03: Rezept speichern (nur Entscheidungen, kein Audio). Optimistisch mit Versionsnummer.
export async function saveRecipe(mixId: string, recipe: unknown, version: number): Promise<{ ok: true; version: number } | Fail> {
  if (!isId(mixId) || !Number.isInteger(version) || !recipe || typeof recipe !== "object") return { ok: false, error: "Something went wrong on our side. Try again in a moment." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_recipe", { p_mix: mixId, p_recipe: recipe, p_version: version });
  return error ? fail(error.message) : { ok: true, version: Number(data) };
}

// 04 Press it: gepresst (Länge und Sprungmarken, kein Audio). Nach „Ask for a change“ fällt der alte Link weg.
export async function markPressed(mix: string, lengthS: number, cues: number[], blends: number[]) {
  if (!isId(mix) || !Number.isInteger(lengthS) || !Array.isArray(cues) || cues.length !== 6 || !cues.every(Number.isInteger)) return fail("bad_press");
  if (!Array.isArray(blends) || blends.length > 5 || !blends.every((b) => Number.isInteger(b) && b >= 0 && b <= lengthS)) return fail("bad_press");
  return call("mark_pressed", { p_mix: mix, p_length_s: lengthS, p_cues: cues, p_blends: blends });
}

// „Paste the private link“: Form prüfen und fragen, ob er ohne Login spielt (oEmbed der Plattform)
export async function checkMixLink(raw: string): Promise<LinkCheck & { url: string }> {
  const url = tidyLink(String(raw ?? "")).slice(0, 300);
  const service = linkService(url);
  if (!service) return { ok: false, reason: "format", service: null, url };
  // Attrappe für Tests (OEMBED_FAKE=1, wie beim Start der Kette): spielt, außer „blocked“ steht im Link
  if (process.env.OEMBED_FAKE === "1") return url.includes("blocked") ? { ok: false, reason: "blocked", service, url } : { ok: true, service, url };
  return { url, ...(await checkLink(url)) };
}

// „Send to Kofi“: Link und optionale Notiz; die Datenbank prüft den Link noch einmal
export async function sendMix(mix: string, link: string, note: string): Promise<{ ok: true; state: string } | Fail> {
  if (!isId(mix)) return fail("not_allowed");
  const url = tidyLink(String(link ?? "")).slice(0, 300);
  if (!linkService(url)) return fail("bad_link");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("send_mix", { p_mix: mix, p_link: url, p_note: String(note ?? "").slice(0, 500) });
  if (error) return fail(error.message);
  after(() => processNotifications());
  return { ok: true, state: String(data) };
}

// ───────── Kofi (Schritt 6): freigeben, Änderung wünschen, Link spielt nicht, von der eigenen Seite nehmen ─────────
async function callAndMail(fn: string, args: Record<string, unknown>) {
  const r = await call(fn, args);
  if (r.ok) after(() => processNotifications());
  return r;
}
export async function approveMix(mix: string) {
  return isId(mix) ? callAndMail("approve_mix", { p_mix: mix }) : fail("not_allowed");
}
export async function requestMixChange(mix: string, blend: number, kind: string | null, note: string) {
  if (!isId(mix) || !Number.isInteger(blend)) return fail("bad_blend");
  const k = kind && ["shorter", "longer", "later", "earlier"].includes(kind) ? kind : null;
  return callAndMail("request_mix_change", { p_mix: mix, p_blend: blend, p_kind: k, p_note: String(note ?? "").slice(0, 500) });
}
export async function reportMixLink(mix: string) {
  return isId(mix) ? callAndMail("report_mix_link", { p_mix: mix }) : fail("not_allowed");
}
export async function hideMix(mix: string, hidden: boolean) {
  return isId(mix) ? call("hide_mix", { p_mix: mix, p_hidden: !!hidden }) : fail("not_allowed");
}

// ───────── Together, back to back (AM-20 bis AM-24) ─────────

// „Invite Kofi to mix together“: Mix auf Together stellen (lädt Kofi per Mail ein) und neu laden
export async function startTogether(chainId: string): Promise<Fail> {
  if (!isId(chainId)) return fail("not_allowed");
  const r = await call("start_mix", { p_chain: chainId, p_mode: "together" });
  if (!r.ok) return r;
  after(() => processNotifications());
  redirect(`/mix/${chainId}`);
}

// Together: die eingeladene Person hat die Session geöffnet (Home zeigt dann kein „not here yet“ mehr)
export async function markTogetherSeen(mix: string): Promise<void> {
  if (!isId(mix)) return;
  await call("mark_together_seen", { p_mix: mix });
}

// „Switch to One of you mixes“
export async function switchToOne(chainId: string): Promise<Fail> {
  if (!isId(chainId)) return fail("not_allowed");
  const r = await call("start_mix", { p_chain: chainId, p_mode: "one" });
  if (!r.ok) return r;
  redirect(`/mix/${chainId}`);
}

// Aktueller Stand des Mixes (Decks, Ready), nach jeder Nachricht „view“ aus dem anderen Browser
export async function mixView(chainId: string): Promise<{ ok: true; view: unknown } | Fail> {
  if (!isId(chainId)) return fail("not_allowed");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mix_view", { p_chain: chainId });
  return error ? fail(error.message) : { ok: true, view: data };
}

export async function takeDecks(mix: string): Promise<{ ok: true; mine: boolean } | Fail> {
  if (!isId(mix)) return fail("not_allowed");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("take_decks", { p_mix: mix });
  return error ? fail(error.message) : { ok: true, mine: !!data };
}

export async function answerDecks(mix: string, handOver: boolean) {
  return isId(mix) ? call("answer_decks", { p_mix: mix, p_hand_over: !!handOver }) : fail("not_allowed");
}

export async function passDecks(mix: string) {
  return isId(mix) ? call("pass_decks", { p_mix: mix }) : fail("not_allowed");
}

export async function setMixReady(mix: string, ready: boolean): Promise<{ ok: true; count: number } | Fail> {
  if (!isId(mix)) return fail("not_allowed");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_mix_ready", { p_mix: mix, p_ready: !!ready });
  return error ? fail(error.message) : { ok: true, count: Number(data ?? 0) };
}
