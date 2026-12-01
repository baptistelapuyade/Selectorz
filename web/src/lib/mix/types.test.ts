import { describe, expect, it } from "vitest";
import { askMessage } from "./types";

describe("Nachricht „Ask Kofi for the tracks“", () => {
  it("nennt die genauen Titel mit Position, Formathinweis und Link (Board „Platten laden“)", () => {
    const m = askMessage({
      other: "Kofi", title: "Slow Sunday", url: "https://www.selectorz.art/mix/x/ask",
      tracks: [{ position: 2, title: "Glass Floor", artist: "Teodora" }, { position: 4, title: "Harbour Lights", artist: "Sena Ruiz" }, { position: 6, title: "After Hours Choir", artist: "Dalton Pike" }],
    });
    expect(m).toBe("Hey Kofi, I'm turning Slow Sunday into a mix on Selectorz. Can you send me your three tracks? WAV or AIFF if you have them, MP3 is fine too.\n\n02 · Teodora – Glass Floor\n04 · Sena Ruiz – Harbour Lights\n06 · Dalton Pike – After Hours Choir\n\nhttps://www.selectorz.art/mix/x/ask");
  });
});
