import type { Metadata } from "next";
import { Suspense } from "react";
import { EditHeader, toPublic } from "@/components/edit-v10/ui";
import { ProfileV10 } from "@/components/profile-v10/view";
import { loadV10 } from "@/lib/profile-v10/load";

export const metadata: Metadata = { title: "Preview · Selectorz" };

// Vorschau des Entwurfs (mobil: „Preview my page“ auf M2MobEditor)
async function Load() {
  const s = await loadV10("/edit/preview");
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <EditHeader back="← Your page" backHref="/edit" right={<span className="text-[10px] uppercase tracking-[0.12em] text-ink-3" style={{ fontFamily: "var(--font-mono)" }}>Preview of your draft</span>} />
      <ProfileV10 p={toPublic(s)} preview />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <Load />
    </Suspense>
  );
}
