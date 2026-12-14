import { describe, expect, it } from "vitest";
import { mixHome, type RoundMix } from "./home";

const base = { id: "c1", state: "completed", public: true, other: { name: "Kofi Mensah" } };
const mix = (m: Partial<RoundMix>): RoundMix => ({ state: "draft", i_mix: true, sent_at: null, hidden: false, length_s: 1872, change: null, ...m });
const now = new Date("2026-12-09T12:00:00Z").getTime();

describe("Mix-Stand auf Home", () => {
  it("zeigt nichts für Runden, die nicht fertig oder nicht öffentlich sind", () => {
    expect(mixHome({ ...base, state: "active" })).toBeNull();
    expect(mixHome({ ...base, public: false })).toBeNull();
    // Mix da, Selection zurückgezogen: pausiert, für beide (PO 10.12.)
    expect(mixHome({ ...base, public: false, my_yes: true, mix: mix({ state: "sent", i_mix: false }) })).toMatchObject({ kind: "paused", label: "Paused", sub: "Kofi took back the yes · needs both yeses again", turn: false, action: { label: "Open the selection", href: "/chain/c1" } });
    expect(mixHome({ ...base, public: false, my_yes: false, mix: mix({ state: "approved" }) })).toMatchObject({ kind: "paused", sub: "You took back the yes · needs both yeses again", action: { href: "/chain/c1" } });
    // wer mixt, kann in der Pause weiter formen
    expect(mixHome({ ...base, public: false, my_yes: true, mix: mix({ state: "pressed" }) })).toMatchObject({ kind: "paused", action: { label: "Back to the mix", href: "/mix/c1" } });
  });

  it("bietet bei öffentlichen Runden ohne Mix „Press it into a mix“ an", () => {
    expect(mixHome(base)).toMatchObject({ kind: "public", label: "Public", action: { label: "Press it into a mix", href: "/mix/c1" } });
  });

  it("Mixing: für Luma zurück zum Mix, für Kofi nur der Hinweis", () => {
    expect(mixHome({ ...base, mix: mix({ state: "pressed" }) })).toMatchObject({ kind: "mixing", label: "Mixing", action: { label: "Back to the mix", mobile: "Continue on your laptop" } });
    expect(mixHome({ ...base, mix: mix({ i_mix: false }) })).toMatchObject({ kind: "mixing", label: "Kofi is mixing", action: null });
  });

  it("Gesendet: Luma wartet, Kofi braucht ein Ja (in „Your turn“)", () => {
    expect(mixHome({ ...base, mix: mix({ state: "sent", sent_at: "2026-12-07T10:00:00Z" }) }, now)).toMatchObject({ kind: "wait", label: "Waiting for Kofi", sub: "Mix sent 2 days ago", turn: false });
    expect(mixHome({ ...base, mix: mix({ state: "sent", i_mix: false }) })).toMatchObject({ kind: "pill", label: "Needs a yes", turn: true, action: { href: "/mix/c1/listen" } });
  });

  it("Änderungswunsch: Luma sieht Blend, Art und Notiz und landet bei diesem Blend", () => {
    const h = mixHome({ ...base, mix: mix({ state: "change_requested", change: { blend: 3, kind: "shorter", note: "Start it after the vocal." } }) });
    expect(h).toMatchObject({ kind: "pill", label: "Kofi asked for a change", turn: true, sub: "Blend 3 · Shorter · “Start it after the vocal.”", action: { label: "Fix blend 3", mobile: "Fix it on your laptop", href: "/mix/c1?fix=3" } });
    expect(mixHome({ ...base, mix: mix({ state: "change_requested", i_mix: false, change: { blend: 3, kind: "shorter", note: null } }) })).toMatchObject({ kind: "wait", sub: "You asked for blend 3 · shorter" });
  });

  it("Freigegeben: Mixed mit „Share the mix“", () => {
    expect(mixHome({ ...base, mix: mix({ state: "approved" }) })).toMatchObject({ kind: "mixed", label: "Mixed", action: { label: "Share the mix", href: "/s/c1?story=mix" } });
  });

  it("Together: wer einlädt wartet mit Link zurück in die Session, wer eingeladen ist hat einen Zug", () => {
    const inv = "2026-12-09T11:40:00Z";
    expect(mixHome({ ...base, mix: mix({ mode: "together", invited_at: inv }) }, now)).toMatchObject({ kind: "wait", label: "Waiting for Kofi", sub: "Invited Kofi 20 min ago · not here yet", action: { label: "Back to the session", href: "/mix/c1" }, turn: false });
    // Kofi hat die Session seit der Einladung geöffnet: kein „not here yet“ (Board M1cHomeRounds6_Together)
    expect(mixHome({ ...base, mix: mix({ mode: "together", invited_at: inv, other_here: true }) }, now)).toMatchObject({ sub: "Invited Kofi 20 min ago" });
    expect(mixHome({ ...base, mix: mix({ mode: "together", i_mix: false }) }, now)).toMatchObject({ kind: "pill", label: "Invited", sub: "Kofi invited you to mix together, back to back", action: { label: "Join on your laptop" }, turn: true });
    expect(mixHome({ ...base, mix: mix({ mode: "together", state: "approved" }) }, now)).toMatchObject({ kind: "mixed" });
  });
});
