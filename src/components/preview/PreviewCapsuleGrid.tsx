import { WardrobeView } from "@/components/WardrobeView";
import type { CuratedColorRanks } from "@/lib/wardrobeOrder";
import type { ColorPalette, SwatchRole, WardrobeItem } from "@/types/wardrobe";

const SWATCH_ROLE_GROUPS: ReadonlyArray<{ role: SwatchRole; label: string }> = [
  { role: "anchor", label: "Anchors" },
  { role: "top", label: "Tops & Layers" },
  { role: "accent", label: "Accents" },
];

export interface PreviewCapsuleGridProps {
  /** Seeded closet from the pure preview seam. */
  readonly closet: readonly WardrobeItem[];
  /**
   * Curated per-type color ranks from the preview seam, so the read-only
   * WardrobeView sorts exactly like the main wardrobe grid.
   */
  readonly colorRanks: CuratedColorRanks;
  /** The draft-resolved palette whose colors the capsule was seeded from. */
  readonly palette: ColorPalette;
}

/**
 * Read-only capsule preview (issue #220, PLP refactor): the capsule renders
 * through the main `WardrobeView` in readOnly mode — the exact canonical
 * category sections, counts, Basics/sock grouping, and priority ordering of
 * the live grid with every mutating affordance omitted — plus the palette's
 * color spread. No status cycling, no detail triggers: statuses are
 * meaningless for a capsule that doesn't exist yet, and interactive cards
 * would fork the real wardrobe grid's contract.
 */
export function PreviewCapsuleGrid({
  closet,
  colorRanks,
  palette,
}: PreviewCapsuleGridProps) {
  return (
    <div className="space-y-5">
      <WardrobeView readOnly items={closet} colorRanks={colorRanks} />

      <div className="space-y-2.5 border-t border-hairline pt-4">
        {SWATCH_ROLE_GROUPS.map((group) => {
          const swatches = palette.swatches.filter(
            (swatch) => swatch.role === group.role,
          );
          if (swatches.length === 0) {
            return null;
          }
          return (
            <div key={group.role} className="space-y-1.5">
              <span className="block text-2xs font-medium tracking-label text-ink-muted uppercase">
                {group.label}
              </span>
              <ul className="flex flex-wrap gap-1.5">
                {swatches.map((swatch) => (
                  <li
                    key={`${group.role}-${swatch.name}`}
                    className="flex items-center gap-1.5 rounded-full border border-hairline bg-surface py-1 pr-2.5 pl-1.5"
                  >
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-full border border-ink/15"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span className="text-xs text-ink">{swatch.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
