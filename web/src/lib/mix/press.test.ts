import { describe, expect, it } from "vitest";
import { clockLong, cuesFor, fileName, fileSizes, linkService, pressedLine, pressProgress, tidyLink, tracklist } from "./press";

describe("Links (AM-13)", () => {
  it("nimmt SoundCloud (auch Secret-Link und Kurzlink) und Mixcloud", () => {
    expect(linkService("https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx")).toBe("soundcloud");
    expect(linkService("https://on.soundcloud.com/AbC123")).toBe("soundcloud");
    expect(linkService("https://www.mixcloud.com/lumareyes/slow-sunday/")).toBe("mixcloud");
  });
  it("lehnt alles andere ab", () => {
    for (const u of ["https://youtube.com/watch?v=1", "https://soundcloud.com/lumareyes", "http://evil.com/soundcloud.com/a/b", "https://soundcloud.com.evil.com/a/b", "javascript:alert(1)"])
      expect(linkService(u)).toBeNull();
  });
  it("räumt eingefügte Links auf", () => {
    expect(tidyLink("  soundcloud.com/a/b ")).toBe("https://soundcloud.com/a/b");
    expect(tidyLink("http://soundcloud.com/a/b")).toBe("https://soundcloud.com/a/b");
    expect(tidyLink("")).toBe("");
  });
});

describe("Texte und Dateien", () => {
  it("Zeile nach dem Pressen wie auf dem Board", () => {
    expect(pressedLine("Slow Sunday", 31 * 60 + 12, 6, 5)).toBe("Slow Sunday · 31:12 · six tracks, five blends.");
    expect(clockLong(3725)).toBe("1:02:05");
  });
  it("Dateigrößen etwa wie auf dem Board (31 Minuten: MP3 72 MB, WAV 330 MB)", () => {
    expect(fileSizes(31 * 60 + 12)).toEqual({ mp3: 75, wav: 330 });
  });
  it("Dateiname aus dem Titel", () => {
    expect(fileName("Slow Sunday", "mp3")).toBe("slow-sunday.mp3");
    expect(fileName("Café × Nuit!", "wav")).toBe("cafe-nuit.wav");
    expect(fileName("×", "mp3")).toBe("selectorz-mix.mp3");
  });
  it("Tracklist mit Zeiten", () => {
    expect(tracklist([{ title: "Ostkreuz Dub", artist: "Halden", at: 0 }, { title: "Glass Floor", artist: "Teodora", at: 310 }])).toEqual(["00:00 Halden – Ostkreuz Dub", "05:10 Teodora – Glass Floor"]);
  });
  it("Sprungmarken: sechs Werte, fehlende Tracks −1", () => {
    expect(cuesFor([1, 2, 4, 5, 6], [0, 300.4, 610, 905, 1210])).toEqual([0, 300, -1, 610, 905, 1210]);
  });
  it("Fortschritt steigt über die Stufen stetig", () => {
    expect(pressProgress("beats", 0)).toBe(0);
    expect(pressProgress("beats", 1)).toBeCloseTo(pressProgress("blends", 0));
    expect(pressProgress("blends", 1)).toBeCloseTo(pressProgress("file", 0));
    expect(pressProgress("done", 0)).toBe(1);
  });
});
