import { describe, expect, it } from "vitest";
import { accentName, assetPalette, chainColors, palette, pickLabel, selectionTitle, stampFor, STAMPS } from "./selection";

describe("Selection", () => {
  it("palette: Akzente der Personen, Rollenfarbe ohne Seite, White label bei gleicher Farbe", () => {
    expect(palette([{ role: "A", color: "#C8F25C" }, { role: "B", color: null }])).toEqual({ white: false, unison: false, shared: null, A: "#C8F25C", B: "#F0532A" });
    // gleiche Farbe: White label nur in Cover, Story, Poster; die Bedienung bleibt zweifarbig
    expect(assetPalette([{ role: "A", color: "#8C93FF" }, { role: "B", color: "#8c93ff" }]).white).toBe(true);
    expect(palette([{ role: "A", color: "#8C93FF" }, { role: "B", color: "#8c93ff" }])).toEqual({ white: false, unison: true, shared: "#8C93FF", A: "#ADB6FE", B: "#5F61C8" });
    expect(accentName("#8c93ff")).toBe("Lilac");
  });
  it("stampFor ist fest pro ID und aus der Liste", () => {
    expect(stampFor("abc")).toBe(stampFor("abc"));
    expect(STAMPS).toContain(stampFor("e0c2"));
  });
  it("Titel fällt auf die Namen zurück, Labels picked/answered", () => {
    expect(selectionTitle({ title: " " }, "Luma Reyes", "Kofi Mensah")).toBe("Luma × Kofi");
    const n = { A: "Luma Reyes", B: "Kofi" };
    expect(pickLabel({ position: 1 }, n, "A")).toBe("Luma picked");
    expect(pickLabel({ position: 2 }, n, "B")).toBe("Kofi answered");
  });
});

describe("Kettenfarben", () => {
  it("Personenfarben, fehlende Seite Rollenfarbe, gleiche Farbe zwei Töne", () => {
    expect(chainColors([{ role: "A", color: "#3FD0E0" }, { role: "B", color: "#FFB020" }])).toEqual({ A: "#3FD0E0", B: "#FFB020" });
    expect(chainColors([{ role: "A", color: null }])).toEqual({ A: "#8C93FF", B: "#F0532A" });
    expect(chainColors([{ role: "A", color: "#8C93FF" }, { role: "B", color: "#8C93FF" }])).toEqual({ A: "#ADB6FE", B: "#5F61C8" });
    // Zweite Person fehlt noch und die eigene Farbe ist zufällig die Standardfarbe von B: kein Unison
    expect(chainColors([{ role: "A", color: "#F0532A" }])).toEqual({ A: "#F0532A", B: "#8C93FF" });
  });
});
