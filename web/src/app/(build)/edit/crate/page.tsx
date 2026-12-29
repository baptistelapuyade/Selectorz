import type { Metadata } from "next";
import { Suspense } from "react";
import { CrateEditor } from "@/components/edit-v10/crate";
import { stateKey } from "@/lib/profile-v10/editor";
import { loadV10 } from "@/lib/profile-v10/load";

export const metadata: Metadata = { title: "Your crate · Selectorz" };

async function Load() {
  const s = await loadV10("/edit/crate");
  return <CrateEditor key={stateKey(s)} initial={s} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <Load />
    </Suspense>
  );
}
