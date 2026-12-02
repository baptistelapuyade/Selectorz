"use client";
// Dot-Matrix als Canvas (statt Tausender Spans im Board): Spalten füllen die Breite, Zeilen haben feste Höhe.
// colorAt(Zeile, Spalte) liefert die Farbe oder null (dann „off“).
import { useEffect, useRef } from "react";

export function DotGrid({ cols, rows, pitch, dot, colorAt, off, sig, className, onPick, label }: {
  cols: number;
  rows: number;
  /** Zeilenhöhe in px */
  pitch: number;
  /** Punktdurchmesser in px */
  dot: number;
  colorAt: (r: number, c: number) => string | null;
  off?: string;
  /** Neu zeichnen, wenn sich dieser Schlüssel ändert */
  sig: string;
  className?: string;
  /** Klick: Anteil 0..1 über die Breite */
  onPick?: (x: number) => void;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useRef(colorAt);
  useEffect(() => { draw.current = colorAt; });

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const paint = () => {
      const w = cv.clientWidth;
      const h = rows * pitch;
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const g = cv.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const fill = draw.current(r, c) ?? off;
          if (!fill) continue;
          g.fillStyle = fill;
          g.beginPath();
          g.arc(c * cw + cw / 2, r * pitch + pitch / 2, dot / 2, 0, Math.PI * 2);
          g.fill();
        }
      }
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [cols, rows, pitch, dot, off, sig]);

  return (
    <canvas
      ref={ref}
      className={`block w-full ${onPick ? "cursor-pointer" : ""} ${className ?? ""}`}
      style={{ height: rows * pitch }}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      onClick={onPick ? (e) => { const r = e.currentTarget.getBoundingClientRect(); onPick((e.clientX - r.left) / r.width); } : undefined}
    />
  );
}
