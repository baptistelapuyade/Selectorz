import { describe, expect, it } from "vitest";
import {
  bandItems,
  crateSlots,
  filterCount,
  filterCrate,
  formatTime,
  markOf,
  nameSizeDesk,
  nameSizeMobile,
  newRecord,
  parseCue,
  sleeveOf,
  sourceOf,
  usedFilters,
  usedMoments,
  splitLabelCat,
  joinLabelCat,
  waveOf,
  youtubeId,
  type CrateRecord,
  type Moment,
} from "./crate";
import { bandcampSlugTitle, parseBandcamp } from "./read-link";
import { changeText, crateSub, missing, statusLine, type V10State } from "./editor";

const rec = (id: string, moment: Moment): CrateRecord => ({ ...newRecord(id, "youtube", `https://youtu.be/${id}xxxxxx`, { title: `T ${id}`, artist: "A" }), moment });

describe("Kiste: Filter nach Moment (Kopf_v5e8)", () => {
  const crate = [rec("a", "doors"), rec("b", "peak"), rec("c", "peak"), rec("d", "new")];
  it("Whole crate zeigt alles, ein Moment nur seine Platten", () => {
    expect(filterCrate(crate, "all")).toHaveLength(4);
    expect(filterCrate(crate, "peak").map((r) => r.id)).toEqual(["b", "c"]);
    expect(filterCount(crate, "last")).toBe(0);
  });
  it("Filter nur für benutzte Momente, in der Reihenfolge der Nacht", () => {
    expect(usedFilters(crate).map((f) => f.id)).toEqual(["all", "doors", "peak", "new"]);
    expect(usedMoments([rec("x", "late"), rec("y", "warmup"), rec("z", "breather")]).map((m) => m.label)).toEqual(["Warm-up", "Breather", "Late"]);
    expect(usedFilters([]).map((f) => f.id)).toEqual(["all"]);
  });
  it("DJ-Hülle steht in der Mitte der Reihe", () => {
    const { slots, djIndex } = crateSlots(crate);
    expect(djIndex).toBe(2);
    expect(slots[2]).toEqual({ dj: true });
    expect(slots).toHaveLength(5);
    expect(crateSlots([]).slots).toEqual([{ dj: true }]);
    expect(crateSlots([rec("x", "new")]).djIndex).toBe(1);
  });
});

describe("Startpunkt (M2Crate_v4: „Use minutes and seconds, like 1:12.“)", () => {
  it("liest m:ss", () => {
    expect(parseCue("1:12")).toBe(72);
    expect(parseCue("0:05")).toBe(5);
    expect(parseCue("12:00")).toBe(720);
  });
  it("leer heißt: von vorn", () => expect(parseCue("  ")).toBe(0));
  it("anderes ist ein Fehler", () => {
    for (const s of ["72", "1:2", "1:60", "a:bc", "1.12", "1:12:00"]) expect(parseCue(s)).toBeNull();
  });
  it("Zeit anzeigen", () => {
    expect(formatTime(72)).toBe("1:12");
    expect(formatTime(5.9)).toBe("0:05");
  });
});

describe("Quellen", () => {
  it("nur YouTube, Bandcamp, SoundCloud", () => {
    expect(sourceOf("https://www.youtube.com/watch?v=abcdefghijk")).toBe("youtube");
    expect(sourceOf("https://youtu.be/abcdefghijk")).toBe("youtube");
    expect(sourceOf("https://roomnine.bandcamp.com/track/hand-clap")).toBe("bandcamp");
    expect(sourceOf("https://soundcloud.com/kemi/warm-concrete")).toBe("soundcloud");
    expect(sourceOf("https://www.mixcloud.com/a/b/")).toBeNull();
    expect(sourceOf("https://open.spotify.com/track/1")).toBeNull();
  });
  it("YouTube-ID", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.youtube.com/@someone")).toBeNull();
  });
  it("Bandcamp: Titel, Artist und offizieller Player aus der Seite", () => {
    const html = `<meta property="og:title" content="Hand Clap Gospel, by Rhonda Jay"><meta name="bc-page-properties" content="{&quot;item_type&quot;:&quot;t&quot;,&quot;item_id&quot;:2741}">`;
    expect(parseBandcamp(html)).toEqual({ title: "Hand Clap Gospel", artist: "Rhonda Jay", embed: "https://bandcamp.com/EmbeddedPlayer/track=2741/" });
    expect(parseBandcamp("<html></html>")).toBeNull();
    // einfache Anführungszeichen mit JSON darin, Attribute in anderer Reihenfolge
    const html2 = `<meta content="Feeling Free, by St. David &amp; wildbox" property="og:title"><meta name='bc-page-properties' content='{"item_type":"a","item_id":99}'>`;
    expect(parseBandcamp(html2)).toEqual({ title: "Feeling Free", artist: "St. David & wildbox", embed: "https://bandcamp.com/EmbeddedPlayer/album=99/" });
  });
  it("Bandcamp: Titel aus dem Pfad, wenn die Seite nicht lesbar ist", () => {
    expect(bandcampSlugTitle("https://stdavid.bandcamp.com/track/feeling-free")).toBe("Feeling Free");
    expect(bandcampSlugTitle("https://stdavid.bandcamp.com/")).toBe("");
  });
});

describe("Hüllen", () => {
  it("Farbe bleibt pro Platte gleich, Zeichen aus dem Titel", () => {
    expect(sleeveOf("abc")).toEqual(sleeveOf("abc"));
    expect(markOf("Basement Prayer")).toBe("BP");
    expect(markOf("Glass")).toBe("G");
    expect(waveOf("gf")).toHaveLength(30);
    expect(waveOf("gf")).toEqual(waveOf("gf"));
  });
  it("Label und Katalognummer in einem Feld", () => {
    expect(splitLabelCat("Room 9 Records · R9-002")).toEqual({ label: "Room 9 Records", cat: "R9-002" });
    expect(splitLabelCat("Trax")).toEqual({ label: "Trax", cat: "" });
    expect(joinLabelCat("Trax", "")).toBe("Trax");
  });
  it("lange Namen werden kleiner", () => {
    expect(nameSizeDesk("Luma")).toContain("190px");
    expect(nameSizeDesk("Marlon & The Night Bus Crew")).toContain("96px");
    expect(nameSizeMobile("Luma Reyes-Okafor")).toBe("52px");
  });
  it("Band: Genres und Stadt in Großbuchstaben", () => {
    expect(bandItems(["Disco House", "Ruff'n House"], "Berlin")).toEqual(["DISCO HOUSE", "RUFF'N HOUSE", "BERLIN"]);
    expect(bandItems([], "")).toEqual([]);
  });
});

describe("Editor-Status (M2Editor)", () => {
  const st = (over: Partial<V10State> = {}): V10State => ({
    id: "p",
    handle: "luma",
    status: "published",
    live: true,
    draft: { basics: { display_name: "Luma", accent: "#8C93FF", photo_path: "u/a.png", photo_style: "dots", genres: [], city: "" }, crate: [rec("a", "peak")] },
    changed: { basics: false, crate: false },
    published_accent: "#8C93FF",
    ...over,
  });
  it("Statuszeile", () => {
    expect(statusLine(st(), false).text).toBe("LIVE · UP TO DATE");
    expect(statusLine(st({ changed: { basics: true, crate: false } }), false).text).toBe("LIVE · CHANGES NOT PUBLISHED");
    expect(statusLine(st(), true).text).toBe("LIVE · CAN’T PUBLISH YET");
    expect(statusLine(st({ live: false }), false).text).toBe("NOT LIVE YET");
  });
  it("Änderungen zählen", () => {
    expect(changeText(1)).toBe("1 change is");
    expect(changeText(2)).toBe("2 changes are");
  });
  it("Pflicht: Foto und eine Platte", () => {
    expect(missing(st())).toEqual([]);
    const empty = st({ draft: { basics: { ...st().draft.basics, photo_path: null }, crate: [] } });
    expect(missing(empty)).toEqual(["photo", "record"]);
  });
  it("Untertitel der Kiste", () => {
    expect(crateSub([])).toBe("Add your first record");
    expect(crateSub([rec("a", "peak"), rec("b", "doors")])).toBe("2 records · Doors, Peak");
  });
});
