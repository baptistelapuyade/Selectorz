import type { Metadata } from "next";
import { Suspense } from "react";
import { BasicsEditor } from "@/components/edit-v10/basics";
import { stateKey } from "@/lib/profile-v10/editor";
import { loadV10 } from "@/lib/profile-v10/load";

export const metadata: Metadata = { title: "About you · Selectorz" };

async function Load() {
  const s = await loadV10("/edit/basics");
  return <BasicsEditor key={stateKey(s)} initial={s} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <Load />
    </Suspense>
  );
}
