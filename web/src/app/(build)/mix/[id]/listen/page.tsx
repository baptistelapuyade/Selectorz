import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { KofiListen } from "@/components/mix/kofi-listen";
import type { Chain } from "@/lib/chains";
import { AUTOMIX_ON } from "@/lib/mix/engine";
import { checkLink } from "@/lib/mix/link-check";
import type { MixView } from "@/lib/mix/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your mix · Selectorz" };
type Props = { params: Promise<{ id: string }> };

// Kofi hört und entscheidet (Boards KofiApprove3, DeskKofiApprove4 und Folgezustände). Nur für die andere Person.
async function Load({ params }: Props) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/login?next=/mix/${encodeURIComponent(id)}/listen`);
  const ok = AUTOMIX_ON && /^[0-9a-f-]{36}$/i.test(id);
  const [{ data: chain }, { data: mix }] = ok
    ? await Promise.all([supabase.rpc("chain_view", { p_chain: id }), supabase.rpc("mix_view", { p_chain: id })])
    : [{ data: null }, { data: null }];
  if (!chain)
    return (
      <main className="flex flex-1 flex-col items-start gap-4 px-4 py-16 md:px-20">
        <h1 className="text-[44px] font-extrabold leading-[0.95] tracking-[-0.05em]">No mix here.</h1>
        <p className="text-[16px] text-ink-2">This selection doesn’t exist or you’re not part of it.</p>
        <Link href="/home" className="link-hover font-semibold underline underline-offset-4">Go to my rounds</Link>
      </main>
    );
  const m = mix as MixView | null;
  if (!m || m.state === "draft" || m.state === "pressed") redirect(`/chain/${id}`);
  if (m.i_mix) redirect(`/mix/${id}`);
  // Spielt der private Link? (Board KofiLinkBroken2). Im Test (OEMBED_FAKE) spielt alles außer „blocked“.
  let plays = true;
  if (m.state === "sent" && m.link) plays = process.env.OEMBED_FAKE === "1" ? !m.link.includes("blocked") : (await checkLink(m.link)).ok;
  return <KofiListen chain={chain as Chain} mix={m} plays={plays} />;
}

export default function ListenPage(props: Props) {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <Load {...props} />
    </Suspense>
  );
}
