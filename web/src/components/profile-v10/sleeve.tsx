import { photoUrl } from "@/lib/profile";

// DJ-Hülle (Seite A): Foto im Punkteraster auf der eigenen Farbe (Kopf_v5e8, Kopf_Mobil_v2)
export function DjArt({ accent, photo, style }: { accent: string; photo: string | null; style: "dots" | "bw" }) {
  const src = photoUrl(photo, "day", style);
  return (
    <span aria-hidden="true" className="absolute inset-0" style={{ background: accent }}>
      {src && style === "bw" ? (
        // eslint-disable-next-line @next/next/no-img-element -- fertiges Bild aus dem Speicher
        <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ filter: "grayscale(1) contrast(1.35) brightness(1.05)", mixBlendMode: "multiply" }} />
      ) : src ? (
        <span className="absolute inset-0" style={{ background: "#111111", WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskSize: "cover", maskSize: "cover", WebkitMaskPosition: "center", maskPosition: "center" }} />
      ) : (
        <svg viewBox="0 0 300 300" className="absolute inset-0 h-full w-full">
          <defs>
            <pattern id="khMid" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2.3" fill="#111111" /></pattern>
            <pattern id="khLight" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.2" fill="#111111" /></pattern>
          </defs>
          <rect width="300" height="300" fill="url(#khLight)" />
          <path d="M30 300 C 40 240, 100 214, 150 212 C 200 214, 260 240, 270 300 Z" fill="url(#khMid)" />
          <ellipse cx="150" cy="130" rx="54" ry="66" fill="url(#khMid)" />
        </svg>
      )}
    </span>
  );
}

export function Wave({ heights, height, opacity = 1 }: { heights: number[]; height: number; opacity?: number }) {
  return (
    <div aria-hidden="true" className="flex items-center gap-[3px]" style={{ height }}>
      {heights.map((h, i) => (
        <span key={i} className="w-1 flex-none rounded-[2px]" style={{ height: h, background: "currentColor", opacity }} />
      ))}
    </div>
  );
}
