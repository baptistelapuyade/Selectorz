"use client";
// Automix am Laptop: 01 Records → 02 First pass → 03 Shape → 04 Press it.
// Schritt steht in der Adresse (?step=pass, ?step=shape&blend=3). Die Dateien leben im Browser; eine Kopie
// liegt auf diesem Laptop (keep.ts), damit ein Neuladen an dieselbe Stelle zurückführt (PR 9).
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { track as log } from "@/components/analytics";
import { saveRecipe } from "@/app/(build)/mix/actions";
import { firstName, type Chain } from "@/lib/chains";
import { initials } from "@/lib/mix/kofi";
import { type PassTrack } from "@/lib/mix/firstpass";
import { sweep } from "@/lib/mix/keep";
import { useLeaveGuard } from "@/lib/mix/leave-guard";
import { useSession } from "@/lib/mix/session";
import { useStudio, type SaveFn } from "@/lib/mix/studio";
import type { MixView } from "@/lib/mix/types";
import { palette, selectionTitle } from "@/lib/selection";
import { FirstPass } from "./first-pass";
import { MixHeader, type MixStep } from "./mix-header";
import { ChangeCard } from "./change-card";
import { Press, type PressActions } from "./press";
import { Records } from "./records";
import { Shape } from "./shape";

export function MixFlow({ chain, mix, email, site, pressActions }: { chain: Chain; mix: MixView; email: string; site: string; pressActions?: PressActions }) {
  const router = useRouter();
  const params = useSearchParams();
  const people = chain.participants;
  const other = people.find((p) => !p.me);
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
  const note = "";
  const [building, setBuilding] = useState(false);

  const built = !!s.timeline && s.phase !== "idle" && s.phase !== "planning";
  const want = params.get("step");
  const blend = Math.max(0, Number(params.get("blend") ?? 1) - 1);
  const step: MixStep = !built ? 1 : want === "press" ? 4 : want === "shape" && s.timeline!.transitions[blend] ? 3 : want === "pass" || want === "shape" ? 2 : 1;

  // Nach dem Neuladen: Dateien von diesem Laptop zurückholen und an dieselbe Stelle bauen (AM-11a).
  // Geht das nicht, zurück zu Records mit Hinweis; nach erneutem Ablegen führt „Build“ an die alte Stelle (AM-11f).
  const { session, state: ss } = useSession(mix.id, positions);
  const [autoBuild, setAutoBuild] = useState(false);
  const live = mix.state === "approved";
  useEffect(() => {
    void sweep();
    if (live) { void session.keeper.forget(); return; }
    if (built || s.phase !== "idle" || Object.values(session.state.slots).some((x) => x.file)) return;
    let alive = true;
    const target = want === "press" ? "?then=press" : want === "shape" ? `?fix=${blend + 1}` : want === "pass" ? "?" : null;
    void session.restore().then((n) => {
      if (!alive) return;
      if (n > 0) {
        setFlash("Your files are back from this laptop.");
        if (target) { router.replace(target, { scroll: false }); setAutoBuild(true); }
      } else if (target) {
        setFlash("Your files only live in this tab. Drop them in again, your blends are saved.");
        router.replace(target, { scroll: false });
      }
    });
    return () => { alive = false; };
    // nur beim Öffnen der Seite
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Dateien, die nicht abgelegt werden konnten: vor dem Neuladen fragen
  useLeaveGuard(() => !session.keeper.ok || session.keeper.off ? Object.values(session.state.slots).some((x) => x.file && x.file.size > 0 && !x.remote) : false);
  // Schleife endet beim Verlassen des Blends
  useEffect(() => { if (step !== 3) studio.stopLoop(); }, [step, studio]);
  useEffect(() => () => studio.dispose(), [studio]);

  const go = (st: MixStep, b?: number) => {
    const q = st === 1 ? "?" : st === 2 ? "?step=pass" : st === 4 ? "?step=press" : `?step=shape&blend=${(b ?? blend) + 1}`;
    router.push(q, { scroll: true });
  };
  // Sobald der Plan steht, geht es zum First pass (aus Kofis Änderungs-Mail direkt zum Blend, aus „Link doesn't play“
  // direkt zum Pressen); dort läuft das Strecken mit Fortschritt weiter
  const fix = Number(params.get("fix") ?? 0);
  const then = params.get("then");
  useEffect(() => {
    if (!(building && built && step === 1)) return;
    queueMicrotask(() => setBuilding(false));
    const n = studio.state.timeline?.transitions.length ?? 0;
    router.push(fix >= 1 && fix <= n ? `?step=shape&blend=${fix}` : then === "press" ? "?step=press" : "?step=pass", { scroll: true });
  }, [building, built, step, router, fix, then, studio]);
  const onBuild = async () => {
    if (building) return;
    setFlash("");
    if (s.timeline) { go(2); return; }
    setBuilding(true);
    await studio.build(positions, mix.recipe, mix.recipe_version);
    if (studio.state.phase === "error") { setBuilding(false); setFlash(studio.state.error === "memory" ? "Your laptop is out of breath. Close a few tabs and reload." : studio.state.error ?? ""); return; }
    log("mix_built", { tracks: studio.state.positions.length, stored: mix.recipe_version > 0 });
  };
  // Zurückgeholte Dateien fertig gelesen: bauen, der Effekt oben führt an die alte Stelle
  const reading = Object.values(ss.slots).some((x) => x.status === "reading");
  useEffect(() => {
    if (!autoBuild || reading || building) return;
    queueMicrotask(() => { setAutoBuild(false); void onBuild(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBuild, reading, building]);

  const tracks: PassTrack[] = s.positions.map((p) => {
    const e = chain.entries.find((x) => x.position === p)!;
    return { id: String(p), position: p, title: e.title, artist: e.artist, role: e.role, color: col[e.role] };
  });
  const pair = `${nameOf("A").toUpperCase()} × ${nameOf("B").toUpperCase()}`;
  const x = step === 3 ? s.timeline!.transitions[blend] : null;
  if (step === 4) {
    const me = people.find((p) => p.me);
    return (
      <div className="flex flex-1 flex-col">
        <MobileNote />
        <div className="hidden flex-1 flex-col md:flex">
          <Press
            studio={studio} s={s} mix={mix} chainId={chain.id} title={title} pair={`${firstName(nameOf("A"))} × ${firstName(nameOf("B"))}`.toUpperCase()}
            tracks={tracks.map((t) => ({ title: t.title, artist: t.artist, position: t.position }))}
            colors={{ A: col.A, B: col.B }}
            otherColor={col[other?.role ?? (me?.role === "A" ? "B" : "A")]}
            other={firstName(other?.name ?? (me?.role === "A" ? nameOf("B") : nameOf("A")))}
            onStep={(n) => go(n, n === 3 ? 0 : undefined)}
            actions={pressActions}
          />
        </div>
      </div>
    );
  }
  const strip = step === 1
    ? ["AUTOMIX", title.toUpperCase(), pair, `${chain.entries.length} TRACKS`, "YOUR FILES STAY ON THIS COMPUTER"]
    : step === 2
      ? ["AUTOMIX", title.toUpperCase(), pair, s.phase === "ready" ? "FIRST PASS READY" : "STRETCHING"]
      : ["AUTOMIX", title.toUpperCase(), `BLEND ${x!.from + 1} → ${x!.to + 1}`, `${tracks[x!.from].title.toUpperCase()} INTO ${tracks[x!.to].title.toUpperCase()}`];
  const header = (
    <MixHeader strip={strip} step={step} reach={built ? 2 : 1} onStep={(n) => (n === 1 ? go(1) : n === 2 ? go(2) : undefined)} closeHref={`/chain/${chain.id}`} />
  );

  const change = mix.state === "change_requested" && mix.last_change ? mix.last_change : null;
  const changeCard = (withButton: boolean) => change && other ? (
    <ChangeCard
      change={change} other={firstName(other.name)} initials={initials(other.name)} color={col[other.role]}
      onShape={withButton ? () => { router.replace(`?fix=${change.blend}`, { scroll: false }); void onBuild(); } : undefined}
      shapeBusy={building}
    />
  ) : null;

  if (step === 1) return <Records banner={changeCard(true)} chain={chain} mix={mix} email={email} site={site} onBuild={() => void onBuild()} building={building || s.phase === "planning"} onTracksChanged={() => studio.invalidate()} header={header} flash={flash} />;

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
          onPress={() => go(4)}
        />
      ) : (
        <Shape studio={studio} s={s} tracks={tracks} index={blend} onAll={() => go(2)} names={{ A: firstName(nameOf("A")), B: firstName(nameOf("B")) }} change={change && change.blend === blend + 1 ? changeCard(false) : null} />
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
