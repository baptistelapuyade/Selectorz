import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { V10State } from "./editor";
import { profileV10On } from "./flag";

// Editor v10 laden: eingeloggt, mit Seite, Schalter an. Sonst dorthin, wo es weitergeht.
export async function loadV10(next: string): Promise<V10State> {
  await connection(); // Sitzung pro Request (Cache Components)
  if (!(await profileV10On())) redirect("/edit");
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect(`/login?next=${encodeURIComponent(next)}`);
  const { data } = await supabase.rpc("my_profile_v10");
  if (!data) redirect("/start"); // noch keine Seite: erst bauen
  return data as V10State;
}
