"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendMail } from "@/lib/mail";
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
  const m = mixMail("mix_link", {
    chain: { id: chainId, title: String(c.title ?? "") },
    me: people.find((p) => p.me)?.name ?? "",
    other: people.find((p) => !p.me)?.name ?? "",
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
