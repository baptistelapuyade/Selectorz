import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MixFlow } from "@/components/mix/mix-flow";
import { TogetherFlow } from "@/components/mix/together/together-flow";
import type { Chain } from "@/lib/chains";
import { AUTOMIX_ON } from "@/lib/mix/engine";
import type { MixView } from "@/lib/mix/types";
import { siteOrigin } from "@/lib/site-origin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Automix · Selectorz" };
type Props = { params: Promise<{ id: string }> };

async function Load({ params }: Props) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/login?next=/mix/${encodeURIComponent(id)}`);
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
  if (!mix) redirect(`/chain/${id}`);
  const m = mix as MixView;
  if (!m.i_mix && m.mode === "one") redirect(`/mix/${id}/ask`);
  const site = await siteOrigin();
  // Together: beide im selben Ablauf, fertig gemixt geht der Gast zu seiner Seite
  if (m.mode === "together") {
    if (!m.i_mix && m.state === "approved") redirect(`/mix/${id}/listen`);
    return <TogetherFlow chain={chain as Chain} mix={m} email={String(claims.claims.email ?? "")} site={site} />;
  }
  return <MixFlow chain={chain as Chain} mix={m} email={String(claims.claims.email ?? "")} site={site} />;
}

export default function MixPage(props: Props) {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <Load {...props} />
    </Suspense>
  );
}
