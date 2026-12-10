"use client";

import { firstName, type Role } from "@/lib/chains";
import { clockLong } from "@/lib/mix/press";
import { assetPalette, type SelPerson } from "@/lib/selection";
import { SAFE, SITE, STORY_H, STORY_W, fitName } from "@/lib/story";
import { arrow, fonts, pill } from "./selection-story";

// Mix-Story (Board StoryMixRecord2, PO 08.12.): ein Format, die gepresste Platte. 360 × 640 → 1080 × 1920.
export type MixStoryData = { title: string; people: SelPerson[]; tracks: number; blends: number; length: number };

const S = 3;
const INK = "#111111";
const PAPER = "#EDEDEA";
const GREY = "#A6A6AC";

export async function drawMixStory(d: MixStoryData): Promise<HTMLCanvasElement> {
  if (document.fonts?.ready) await document.fonts.ready;
  const { sans, mono } = fonts();
  const c = document.createElement("canvas");
  c.width = STORY_W;
  c.height = STORY_H;
  const x = c.getContext("2d")!;
  const col = assetPalette(d.people);
  const name = (r: Role) => firstName(d.people.find((p) => p.role === r)?.name ?? "");

  x.fillStyle = INK;
  x.fillRect(0, 0, STORY_W, STORY_H);

  // Kopf: Wortmarke links, Länge rechts (oberhalb von 13 % liegt nichts)
  const top = 90 * S;
  x.fillStyle = PAPER;
  x.font = `800 45px ${sans}`;
  x.textBaseline = "middle";
  x.fillText("Selectorz", 22 * S, top + 9 * S);
  x.font = `400 27px ${mono}`;
  x.fillStyle = GREY;
  const meta = `THE MIX · ${clockLong(d.length)}`;
  x.letterSpacing = "3px";
  x.fillText(meta, STORY_W - 22 * S - x.measureText(meta).width, top + 9 * S);
  x.letterSpacing = "0px";
  x.textBaseline = "alphabetic";

  // Hook
  x.fillStyle = PAPER;
  x.font = `800 120px ${sans}`;
  x.letterSpacing = "-6.6px";
  let y = top + 18 * S + 16 * S;
  for (const line of ["Two DJs.", `${d.tracks === 6 ? "Six" : d.tracks} tracks.`, "One mix."]) {
    y += 108;
    x.fillText(line, 22 * S, y - 14);
  }
  x.letterSpacing = "0px";

  // Platte mit Rillen, geteiltem Label und Titel
  const R = (188 * S) / 2;
  const cx = STORY_W / 2;
  const cy = 272 * S + R;
  x.save();
  x.shadowColor = "rgba(0,0,0,0.5)";
  x.shadowBlur = 60 * S / 2;
  x.shadowOffsetY = 24 * S / 2;
  x.fillStyle = "#0B0B0C";
  x.beginPath();
  x.arc(cx, cy, R, 0, Math.PI * 2);
  x.fill();
  x.restore();
  x.strokeStyle = "#2A2A2E";
  x.lineWidth = 6;
  x.beginPath();
  x.arc(cx, cy, R + 3, 0, Math.PI * 2);
  x.stroke();
  x.strokeStyle = "#1C1C1F";
  x.lineWidth = 6;
  for (let r = R - 6; r > 40 * S; r -= 12) {
    x.beginPath();
    x.arc(cx, cy, r, 0, Math.PI * 2);
    x.stroke();
  }
  const L = (84 * S) / 2;
  x.fillStyle = col.A;
  x.beginPath();
  x.arc(cx, cy, L, Math.PI / 2, (Math.PI * 3) / 2);
  x.fill();
  x.fillStyle = col.B;
  x.beginPath();
  x.arc(cx, cy, L, -Math.PI / 2, Math.PI / 2);
  x.fill();
  x.fillStyle = INK;
  x.textAlign = "center";
  x.font = `400 15px ${mono}`;
  x.fillText(`${name("A")} × ${name("B")}`.toUpperCase(), cx, cy - 44);
  x.fillText(`${d.tracks} TRACKS · ${d.blends} BLENDS`, cx, cy + 58);
  const t = fitName(d.title, L * 1.6, (s, size) => { x.font = `800 ${size}px ${sans}`; return x.measureText(s).width; }, 42, 24, 2);
  x.font = `800 ${t.size}px ${sans}`;
  const lh = t.size * 0.9;
  const ty = cy - ((t.lines.length - 1) * lh) / 2 + t.size * 0.34;
  t.lines.slice(0, 2).forEach((l, i) => x.fillText(l, cx, ty + i * lh));
  x.textAlign = "left";
  x.fillStyle = INK;
  x.beginPath();
  x.arc(cx, cy, 9, 0, Math.PI * 2);
  x.fill();

  // Aufforderung und Landeplatz für den Link-Sticker, über der unteren Zone (17 %)
  const ctaTop = Math.min(STORY_H - 112 * S - 102, SAFE.bottom - 102);
  x.fillStyle = PAPER;
  x.font = `600 45px ${sans}`;
  x.textBaseline = "middle";
  x.fillText("Listen to the mix", 22 * S, ctaTop + 51);
  x.textBaseline = "alphabetic";
  x.font = `600 36px ${sans}`;
  const pw = x.measureText(SITE).width + 108;
  const pl = STORY_W - 22 * S - pw;
  arrow(x, pl - 66, ctaTop + 51, PAPER);
  pill(x, pl, ctaTop, sans, "rgba(237,237,234,0.32)", INK);
  return c;
}
