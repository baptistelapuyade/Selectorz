"use client";
// Automix am Laptop: 01 Records → 02 First pass → 03 Shape (→ 04 Press it im nächsten Schritt).
// Schritt steht in der Adresse (?step=pass, ?step=shape&blend=3), die Dateien leben nur in diesem Tab.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { track as log } from "@/components/analytics";
import { saveRecipe } from "@/app/(build)/mix/actions";
import { firstName, type Chain } from "@/lib/chains";
import { type PassTrack } from "@/lib/mix/firstpass";
import { useStudio, type SaveFn } from "@/lib/mix/studio";
import type { MixView } from "@/lib/mix/types";
import { palette, selectionTitle } from "@/lib/selection";
import { FirstPass } from "./first-pass";
import { MixHeader, type MixStep } from "./mix-header";
import { Records } from "./records";
import { Shape } from "./shape";

export function MixFlow({ chain, mix, email, site }: { chain: Chain; mix: MixView; email: string; site: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const people = chain.participants;
  const nameOf = (r: "A" | "B") => people.find((p) => p.role === r)?.name ?? "";
  const col = palette(people.map((p) => ({ role: p.role, color: p.color ?? null })));
  const title = selectionTitle(chain, nameOf("A"), nameOf("B"));
  const positions = useMemo(() => chain.entries.map((e) => e.position), [chain.entries]);

  const saver = useCallback<SaveFn>(async (recipe, version) => {
    const r = await saveRecipe(mix.id, recipe, version);
    return r.ok ? { ok: true, version: r.version } : { ok: false, code: r.code };
  }, [mix.id]);
  const { studio, state: s } = useStudio(mix.id, saver);
  const [flash, setFlash] = useState("");
  const [note, setNote] = useState("");
  const [building, setBuilding] = useState(false);

  const built = !!s.timeline && s.phase !== "idle" && s.phase !== "planning";
  const want = params.get("step");
  const blend = Math.max(0, Number(params.get("blend") ?? 1) - 1);
  const step: MixStep = !built ? 1 : want === "shape" && s.timeline!.transitions[blend] ? 3 : want === "pass" || want === "shape" ? 2 : 1;

  // Nach dem Neuladen sind die Dateien weg: zurück zu Records mit Hinweis
  useEffect(() => {
    if (!built && (want === "pass" || want === "shape") && s.phase === "idle") {
      queueMicrotask(() => setFlash("Your files only live in this tab. Drop them in again, your blends are saved."));
      router.replace("?", { scroll: false });
    }
  }, [built, want, s.phase, router]);
  // Schleife endet beim Verlassen des Blends
  useEffect(() => { if (step !== 3) studio.stopLoop(); }, [step, studio]);
  useEffect(() => () => studio.dispose(), [studio]);

  const go = (st: MixStep, b?: number) => {
    const q = st === 1 ? "?" : st === 2 ? "?step=pass" : `?step=shape&blend=${(b ?? blend) + 1}`;
    router.push(q, { scroll: true });
  };
  // Sobald der Plan steht, geht es zum First pass; dort läuft das Strecken mit Fortschritt weiter
  useEffect(() => {
    if (building && built && step === 1) { queueMicrotask(() => setBuilding(false)); router.push("?step=pass", { scroll: true }); }
  }, [building, built, step, router]);
  const onBuild = async () => {
    if (building) return;
    setFlash("");
    if (s.timeline) { go(2); return; }
    setBuilding(true);
    await studio.build(positions, mix.recipe, mix.recipe_version);
    if (studio.state.phase === "error") { setBuilding(false); setFlash(studio.state.error === "memory" ? "Your laptop is out of breath. Close a few tabs and reload." : studio.state.error ?? ""); return; }
    log("mix_built", { tracks: studio.state.positions.length, stored: mix.recipe_version > 0 });
  };

  const tracks: PassTrack[] = s.positions.map((p) => {
    const e = chain.entries.find((x) => x.position === p)!;
    return { id: String(p), position: p, title: e.title, artist: e.artist, role: e.role, color: col[e.role] };
  });
  const pair = `${nameOf("A").toUpperCase()} × ${nameOf("B").toUpperCase()}`;
  const x = step === 3 ? s.timeline!.transitions[blend] : null;
  const strip = step === 1
    ? ["AUTOMIX", title.toUpperCase(), pair, `${chain.entries.length} TRACKS`, "YOUR FILES STAY ON THIS COMPUTER"]
    : step === 2
      ? ["AUTOMIX", title.toUpperCase(), pair, s.phase === "ready" ? "FIRST PASS READY" : "STRETCHING"]
      : ["AUTOMIX", title.toUpperCase(), `BLEND ${x!.from + 1} → ${x!.to + 1}`, `${tracks[x!.from].title.toUpperCase()} INTO ${tracks[x!.to].title.toUpperCase()}`];
  const header = (
    <MixHeader strip={strip} step={step} reach={built ? 2 : 1} onStep={(n) => (n === 1 ? go(1) : n === 2 ? go(2) : undefined)} closeHref={`/chain/${chain.id}`} />
  );

  if (step === 1) return <Records chain={chain} mix={mix} email={email} site={site} onBuild={() => void onBuild()} building={building || s.phase === "planning"} onTracksChanged={() => studio.invalidate()} header={header} flash={flash} />;

  return (
    <div className="flex flex-1 flex-col">
      {header}
      <MobileNote />
      {step === 2 ? (
        <FirstPass
          studio={studio}
          s={s}
          tracks={tracks}
          note={note}
          onOpen={(b) => go(3, b)}
          onBack={() => go(1)}
          onPress={() => setNote("Pressing arrives with the next update. Your blends are saved.")}
        />
      ) : (
        <Shape studio={studio} s={s} tracks={tracks} index={blend} onAll={() => go(2)} names={{ A: firstName(nameOf("A")), B: firstName(nameOf("B")) }} />
      )}
    </div>
  );
}

function MobileNote() {
  return (
    <div className="flex flex-col gap-3 px-4 py-10 md:hidden">
      <h1 className="text-[44px] font-extrabold leading-[0.88] tracking-[-0.05em]">Mix it on your laptop.</h1>
      <p className="text-[15px] leading-[1.45] text-ink-2">The blends need your audio files and a bigger screen.</p>
    </div>
  );
}
