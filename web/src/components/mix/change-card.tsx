"use client";
// „Kofi asked: Blend 3, shorter.“ (Board MixStates5 Nr. 08): oben auf Records (mit „Shape blend 3“) und auf Schritt 03.
import { inkOn } from "@/lib/color";
import { changeText, type MixChange } from "@/lib/mix/kofi";

export function ChangeCard({ change, other, initials, color, onShape, shapeBusy }: {
  change: MixChange;
  other: string;
  initials: string;
  color: string;
  /** Nur auf Records: Mix bauen und bei diesem Blend landen */
  onShape?: () => void;
  shapeBusy?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[6px] border-[1.5px] border-ink bg-surface p-4" data-testid="change-card">
      <span className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full font-mono text-[9px] font-semibold" style={{ background: color, color: inkOn(color) }}>{initials}</span>
        <span className="text-[20px] font-extrabold leading-[1.05] tracking-[-0.02em]">{other} asked: {changeText(change)}</span>
      </span>
      <span className="text-[14px] leading-[1.45] text-ink-3">
        {change.note ? `“${change.note}” ` : ""}You land right on blend {change.blend}. Everything else stays as you pressed it.
      </span>
      {onShape && (
        <span className="flex flex-wrap gap-2">
          <button type="button" onClick={onShape} aria-busy={shapeBusy || undefined} className="cta flex h-10 items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-bg">Shape blend {change.blend}</button>
        </span>
      )}
    </div>
  );
}
