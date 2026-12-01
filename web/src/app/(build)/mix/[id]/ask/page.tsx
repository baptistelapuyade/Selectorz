import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { KofiAsk } from "@/components/mix/kofi-ask";
import type { Chain } from "@/lib/chains";
import { AUTOMIX_ON } from "@/lib/mix/engine";
import type { MixView } from "@/lib/mix/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mix request · Selectorz" };
type Props = { params: Promise<{ id: string }> };

async function Load({ params }: Props) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/login?next=/mix/${encodeURIComponent(id)}/ask`);
  const ok = AUTOMIX_ON && /^[0-9a-f-]{36}$/i.test(id);
  const [{ data: chain }, { data: mix }] = ok
    ? await Promise.all([supabase.rpc("chain_view", { p_chain: id }), supabase.rpc("mix_view", { p_chain: id })])
    : [{ data: null }, { data: null }];
  if (!chain || !mix) redirect(chain ? `/chain/${id}` : "/home");
  const m = mix as MixView;
  if (m.i_mix) redirect(`/mix/${id}`);
  return <KofiAsk chain={chain as Chain} mix={m} />;
}

export default function AskPage(props: Props) {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <Load {...props} />
    </Suspense>
  );
}
