"use server";

import { updateTag } from "next/cache";
import type { CrateRecord } from "@/lib/profile-v10/crate";
import { readLink, type ReadLink } from "@/lib/profile-v10/read-link";
import type { V10Basics, V10State } from "@/lib/profile-v10/editor";
import { createClient } from "@/lib/supabase/server";

export type V10Result = { ok: true; state: V10State } | { ok: false; error: string; code?: string };

// Texte aus den Boards M2Editor, M2Crate_v4_Zustaende und M2Basics_v3
const ERRORS: Record<string, string> = {
  not_authenticated: "You're logged out. Log in again, your draft is kept.",
  needs_photo: "Add a photo first. Your page needs a photo and at least one record in your crate.",
  needs_name: "Add your DJ name first. Your page needs a name, a photo and at least one record in your crate.",
  needs_record: "Add a record first. Your page needs a photo and at least one record in your crate.",
  crate_full: "Your crate is full. Remove one to add another.",
  invalid_crate: "One of the records isn't complete. Check title and artist.",
  invalid_photo: "The photo didn't save. Choose it again.",
  invalid_accent: "Pick one of the colours shown.",
  too_many_genres: "Up to 3 genres.",
  handle_taken: "Someone already has that address. Try another one.",
  invalid_handle: "Use 3 to 30 letters, numbers, dots or underscores.",
  nothing_to_discard: "There's nothing to discard yet.",
  suspended: "Your page is paused. Write to us if you think that's a mistake.",
};

function fail(message: string | undefined): V10Result {
  const code = Object.keys(ERRORS).find((k) => (message ?? "").includes(k));
  return { ok: false, error: code ? ERRORS[code] : "Something went wrong on our side. Try again in a moment.", code };
}

async function run(rpc: string, args?: Record<string, unknown>): Promise<V10Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(rpc, args);
  if (error || !data) return fail(error?.message);
  return { ok: true, state: data as V10State };
}

export async function saveBasicsV10(b: V10Basics): Promise<V10Result> {
  return run("save_basics_v10", { p: b });
}

export async function saveCrateV10(crate: CrateRecord[]): Promise<V10Result> {
  return run("save_crate", { p_crate: crate });
}

// Adresse ändern geht sofort (auch die öffentliche Seite zieht um)
export async function changeHandleV10(handle: string, oldHandle: string): Promise<V10Result> {
  const r = await run("change_handle", { p_handle: String(handle ?? "") });
  if (r.ok && r.state.handle !== oldHandle) {
    updateTag(`profile:${oldHandle}`);
    updateTag(`profile:${r.state.handle}`);
  }
  return r;
}

export async function publishV10(): Promise<V10Result> {
  const r = await run("publish_profile_v10");
  if (r.ok) updateTag(`profile:${r.state.handle}`);
  return r;
}

export async function discardV10(): Promise<V10Result> {
  return run("discard_profile_v10");
}

export async function readRecordLink(url: string): Promise<ReadLink> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { ok: false, reason: "invalid" };
  return readLink(url);
}
