"use client";
import { Complete } from "@/components/chain/complete";
import type { Chain } from "@/lib/chains";
export function CompleteWrap({ c }: { c: Chain }) { return <Complete c={c} onChange={() => {}} />; }
