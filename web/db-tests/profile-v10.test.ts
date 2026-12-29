import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { admin, as, expectError, newUser, pool } from "./db";

// Abnahme Profil v10, P1 (Bauplan 14.12.2026): Kiste, Grunddaten, Veröffentlichen. Datenbank-Seite.
afterAll(() => pool.end());

const handle = () => `dj${randomUUID().replace(/-/g, "").slice(0, 10)}`;

async function withProfile() {
  const u = await newUser();
  const h = handle();
  await admin(async (q) => {
    const { rows } = await q("insert into public.profiles (account_id, handle) values ($1, $2) returning id", [u, h]);
    await q("insert into public.profile_drafts (profile_id) values ($1)", [rows[0].id]);
  });
  return { u, h };
}

const rec = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `r${n}`,
  url: `https://www.youtube.com/watch?v=v${n}${randomUUID().slice(0, 4)}`,
  src: "youtube",
  title: `Record ${n}`,
  artist: `Artist ${n}`,
  label: "Trax",
  cat: "TX 1",
  year: "1986",
  fmt: "vinyl",
  moment: "peak",
  cue: 72,
  cue_note: "the bassline",
  note: "always at the peak",
  ...extra,
});

const basics = (u: string, extra: Record<string, unknown> = {}) => ({
  display_name: "Luma",
  accent: "#F0532A",
  photo_path: `${u}/avatar.png`,
  photo_style: "dots",
  genres: ["House", "Disco"],
  city: "Berlin",
  ...extra,
});

const call = (u: string | null, sql: string, params: unknown[] = []) => as(u, (q) => q(sql, params)).then((r) => r.rows[0]?.s);
const saveBasics = (u: string, b: object) => call(u, "select public.save_basics_v10($1) as s", [JSON.stringify(b)]);
const saveCrate = (u: string, c: object[]) => call(u, "select public.save_crate($1) as s", [JSON.stringify(c)]);
const publish = (u: string) => call(u, "select public.publish_profile_v10() as s");
const pub = (h: string) => as(null, (q) => q("select published_v10 from public.profiles where handle = $1", [h])).then((r) => r.rows[0]?.published_v10 ?? null);

describe("Kiste und Grunddaten", () => {
  it("K1: Kiste speichern bleibt Entwurf; die Öffentlichkeit sieht nichts", async () => {
    const { u, h } = await withProfile();
    const s = await saveCrate(u, [rec(1), rec(2, { fmt: "digital", moment: "doors", src: "soundcloud", url: "https://soundcloud.com/a/b" })]);
    expect(s.draft.crate).toHaveLength(2);
    expect(s.changed.crate).toBe(true);
    expect(s.live).toBe(false);
    expect(await pub(h)).toBeNull();
    // Den Entwurf liest nur die Person selbst
    const other = await newUser();
    const seen = await as(other, (q) => q("select crate from public.profile_drafts")).then((r) => r.rows.filter((x) => JSON.stringify(x.crate).includes("Record 1")));
    expect(seen).toHaveLength(0);
  });

  it("K1b: Alle acht Momente gehen (PO 29.12.)", async () => {
    const { u } = await withProfile();
    const all = ["doors", "warmup", "build", "peak", "breather", "late", "last", "new"].map((m, i) => rec(i + 1, { moment: m }));
    expect((await saveCrate(u, all)).draft.crate.map((r: { moment: string }) => r.moment)).toEqual(["doors", "warmup", "build", "peak", "breather", "late", "last", "new"]);
  });

  it("K2: Höchstens 12 Platten; dieselbe Platte nur einmal", async () => {
    const { u } = await withProfile();
    await expectError(saveCrate(u, Array.from({ length: 13 }, (_, i) => rec(i + 1))), /crate_full/);
    const one = rec(1);
    await expectError(saveCrate(u, [one, { ...one, id: "r9" }]), /invalid_crate/);
    expect((await saveCrate(u, Array.from({ length: 12 }, (_, i) => rec(i + 1)))).draft.crate).toHaveLength(12);
  });

  it("K3: Ungültige Platten werden abgelehnt (Quelle, Link, Moment, Startpunkt, Textlängen)", async () => {
    const { u } = await withProfile();
    for (const bad of [
      { src: "mixcloud" },
      { url: "http://www.youtube.com/watch?v=x" },
      { moment: "afterhour" },
      { fmt: "cassette" },
      { cue: -1 },
      { cue: 21601 },
      { cue: "1:12" },
      { note: "x".repeat(41) },
      { cue_note: "x".repeat(25) },
      { title: "  " },
      { year: "86" },
    ]) {
      await expectError(saveCrate(u, [rec(1, bad)]), /invalid_crate/);
    }
  });

  it("K4: Auch direkt über RLS geht keine kaputte Kiste in die Tabelle", async () => {
    const { u } = await withProfile();
    await expectError(
      as(u, (q) => q("update public.profile_drafts set crate = $1", [JSON.stringify([rec(1, { src: "mixcloud" })])])),
      /crate|permission denied|violates/,
    );
  });

  it("K5: Grunddaten: Farbe nur aus der Palette, höchstens 3 Genres, Foto nur im eigenen Ordner", async () => {
    const { u } = await withProfile();
    await expectError(saveBasics(u, basics(u, { accent: "#123456" })), /invalid_accent/);
    await expectError(saveBasics(u, basics(u, { genres: ["A", "B", "C", "D"] })), /too_many_genres/);
    await expectError(saveBasics(u, basics(u, { photo_path: `${randomUUID()}/x.png` })), /invalid_photo/);
    const s = await saveBasics(u, basics(u));
    expect(s.draft.basics).toMatchObject({ display_name: "Luma", accent: "#F0532A", genres: ["House", "Disco"], city: "Berlin" });
  });
});

describe("Veröffentlichen v10", () => {
  it("V1: Ohne Foto, Name oder Platte kein Veröffentlichen", async () => {
    const { u, h } = await withProfile();
    await expectError(publish(u), /needs_photo/);
    await saveBasics(u, basics(u, { display_name: "" }));
    await expectError(publish(u), /needs_name/);
    await saveBasics(u, basics(u));
    await expectError(publish(u), /needs_record/);
    expect(await pub(h)).toBeNull();
  });

  it("V2: „Publish changes“ macht Kiste und Grunddaten öffentlich; danach nichts mehr geändert", async () => {
    const { u, h } = await withProfile();
    await saveBasics(u, basics(u));
    await saveCrate(u, [rec(1), rec(2)]);
    const s = await publish(u);
    expect(s).toMatchObject({ live: true, status: "published", changed: { basics: false, crate: false } });
    const p = await pub(h);
    expect(p).toMatchObject({ v: 10, handle: h, display_name: "Luma", accent: "#F0532A", city: "Berlin" });
    expect(p.crate.map((r: { title: string }) => r.title)).toEqual(["Record 1", "Record 2"]);
    // Die alte Fassung trägt Name, Foto und Farbe mit (für Runden und Selections)
    const old = await as(null, (q) => q("select published from public.profiles where handle = $1", [h])).then((r) => r.rows[0].published);
    expect(old).toMatchObject({ display_name: "Luma", accent: "#F0532A" });
  });

  it("V3: Änderungen nach dem Veröffentlichen bleiben im Entwurf; „Discard changes“ holt den Stand zurück", async () => {
    const { u, h } = await withProfile();
    await saveBasics(u, basics(u));
    await saveCrate(u, [rec(1)]);
    await publish(u);
    const s = await saveCrate(u, [rec(1), rec(2)]);
    expect(s.changed).toEqual({ basics: false, crate: true });
    expect((await pub(h)).crate).toHaveLength(1);
    const d = await call(u, "select public.discard_profile_v10() as s");
    expect(d.draft.crate).toHaveLength(1);
    expect(d.changed).toEqual({ basics: false, crate: false });
  });

  it("V4: Nichts zu verwerfen vor dem ersten Veröffentlichen", async () => {
    const { u } = await withProfile();
    await expectError(call(u, "select public.discard_profile_v10() as s"), /nothing_to_discard/);
  });

  it("V5: Adresse ändern geht sofort; vergebene Adresse wird abgelehnt; die alte zeigt nichts mehr", async () => {
    const a = await withProfile();
    const b = await withProfile();
    await saveBasics(a.u, basics(a.u));
    await saveCrate(a.u, [rec(1)]);
    await publish(a.u);
    await expectError(call(a.u, "select public.change_handle($1) as s", [b.h]), /handle_taken/);
    await expectError(call(a.u, "select public.change_handle($1) as s", ["Admin"]), /invalid_handle/);
    const nh = handle();
    expect((await call(a.u, "select public.change_handle($1) as s", [nh.toUpperCase()])).handle).toBe(nh);
    expect(await pub(a.h)).toBeNull();
    expect((await pub(nh)).handle).toBe(nh);
  });

  it("V6: Ausgeloggt kein Zugriff auf die Bearbeiten-Funktionen", async () => {
    for (const f of ["my_profile_v10()", "save_basics_v10('{}')", "save_crate('[]')", "publish_profile_v10()", "discard_profile_v10()", "change_handle('x')"]) {
      await expectError(as(null, (q) => q(`select public.${f}`)), /permission denied/);
    }
  });

  it("V7: Gesperrte Seiten können nicht veröffentlichen", async () => {
    const { u } = await withProfile();
    await saveBasics(u, basics(u));
    await saveCrate(u, [rec(1)]);
    await admin((q) => q("update public.profiles set status = 'suspended' where account_id = $1", [u]));
    await expectError(publish(u), /suspended/);
  });
});
