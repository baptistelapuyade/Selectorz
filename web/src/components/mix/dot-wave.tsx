"use client";
import { useEffect, useRef } from "react";
import { WAVE_COLS, WAVE_ROWS, dotOn } from "@/lib/mix/wave";

// Dot-Matrix wie auf den Boards: runde 3-px-Punkte, 4 px Reihenhöhe, Spalten gleichmäßig über die Breite.
// Gespielt/gelesen bis `progress` in der Personenfarbe, danach grau, aus = Nachtpunkt.
export function DotWave({ peaks, color, progress = 1, rows = WAVE_ROWS, rowH = 4, dot = 3, className = "" }: {
  peaks: number[]; color: string; progress?: number; rows?: number; rowH?: number; dot?: number; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const w = cv.clientWidth, h = rows * rowH, dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const cols = peaks.length || WAVE_COLS, pitch = w / cols;
      for (let c = 0; c < cols; c++) {
        const x = c * pitch + pitch / 2, played = (c + 0.5) / cols <= progress;
        for (let r = 0; r < rows; r++) {
          const on = dotOn(r, peaks[c] ?? 0, rows);
          g.fillStyle = on ? (played ? color : "#3A3A40") : "#222226";
          g.beginPath();
          g.arc(x, r * rowH + rowH / 2, dot / 2, 0, Math.PI * 2);
          g.fill();
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [peaks, color, progress, rows, rowH, dot]);
  return <canvas ref={ref} aria-hidden className={`block w-full ${className}`} style={{ height: rows * rowH }} />;
}
