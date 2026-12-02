import { describe, expect, it } from "vitest";
import { matchFiles, normalize } from "./match";

const tracks = [
  { position: 1, title: "Ostkreuz Dub", artist: "Halden" },
  { position: 2, title: "Glass Floor", artist: "Teodora" },
  { position: 3, title: "Slow Motor", artist: "Okon & Vale" },
  { position: 4, title: "Harbour Lights", artist: "Sena Ruiz" },
  { position: 5, title: "Low Ceiling", artist: "Mirea" },
  { position: 6, title: "After Hours Choir", artist: "Dalton Pike" },
];

describe("Zuordnung Datei → Track (Board „Fehler und Grenzfälle“ 01)", () => {
  it("normalisiert Dateinamen: Endung, Nummern, Zusätze und Trennzeichen weg", () => {
    expect(normalize("01_GLASS_FLOOR_MASTER.WAV")).toBe("glass floor");
    expect(normalize("Harbour Lights (Original Mix).aiff")).toBe("harbour lights");
    expect(normalize("06 - Dalton Pike - After Hours Choir [Extended].mp3")).toBe("dalton pike after hours choir");
  });

  it("eindeutige Treffer gehen direkt rein, nur Vermutungen fragen nach", () => {
    const r = matchFiles(["GLASS_FLOOR_MASTER.WAV", "HARBOUR LIGHTS (ORIGINAL).AIFF", "DP_CHOIR_V2_FINAL.MP3"], tracks);
    expect(r).toEqual([
      { file: 0, position: 2, sure: true },
      { file: 1, position: 4, sure: true },
      { file: 2, position: 6, sure: false },
    ]);
  });

  it("Künstler im Dateinamen hilft, Reihenfolge egal, jeder Track nur einmal", () => {
    const r = matchFiles(["Mirea - Low Ceiling.flac", "halden_ostkreuz-dub.m4a", "Slow Motor (Okon & Vale remaster).wav", "Slow Motor copy.wav"], tracks);
    expect(r.find((m) => m.file === 0)).toEqual({ file: 0, position: 5, sure: true });
    expect(r.find((m) => m.file === 1)).toEqual({ file: 1, position: 1, sure: true });
    expect(r.find((m) => m.file === 2)).toEqual({ file: 2, position: 3, sure: true });
    expect(r.find((m) => m.file === 3)).toEqual({ file: 3, position: null, sure: false });
  });

  it("unbekannte Datei bleibt ohne Track; nur offene Plätze werden vergeben", () => {
    expect(matchFiles(["voice memo 12.m4a"], tracks)).toEqual([{ file: 0, position: null, sure: false }]);
    expect(matchFiles(["Glass Floor.wav"], tracks, [2])).toEqual([{ file: 0, position: null, sure: false }]);
  });

  it("Nummer am Anfang allein reicht nicht, zählt aber bei gleichstand", () => {
    expect(matchFiles(["04.wav"], tracks)).toEqual([{ file: 0, position: null, sure: false }]);
  });
});

describe("pickableFor", async () => {
  const { pickableFor } = await import("./match");
  it("jeder Track nur für eine Datei", () => {
    const open = [{ position: 2 }, { position: 4 }, { position: 6 }];
    const guesses = [{ position: 6 }, { position: null }, { position: 4 }];
    expect(pickableFor(open, guesses, 0).map((e) => e.position)).toEqual([2, 6]);
    expect(pickableFor(open, guesses, 1).map((e) => e.position)).toEqual([2]);
    expect(pickableFor(open, guesses, 2).map((e) => e.position)).toEqual([2, 4]);
  });
});
