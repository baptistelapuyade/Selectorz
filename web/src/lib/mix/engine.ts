// Lädt die Automix-Engine erst im Browser und erst bei Bedarf (public/engine, gebaut von scripts/engine.mjs).
// Worker und WASM liegen daneben und werden relativ zum Modul geladen. Audio verlässt nie den Browser.
import type * as Engine from "../../../engine-types";

export type MixEngine = typeof Engine;
export type { TrackAnalysis, MixRecipe } from "../../../engine-types";

let loading: Promise<MixEngine> | null = null;

export function loadEngine(): Promise<MixEngine> {
  if (!loading) {
    const url = "/engine/engine.js";
    loading = import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url) as Promise<MixEngine>;
    loading.catch(() => { loading = null; });
  }
  return loading;
}

// Automix ist hinter einem Schalter, bis alle Schritte gebaut sind (Plan „Automix Alpha“, Reihenfolge der PRs).
export const AUTOMIX_ON = process.env.NEXT_PUBLIC_AUTOMIX === "1";
