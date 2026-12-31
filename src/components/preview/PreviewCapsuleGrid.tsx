import { GarmentIllustration } from "@/components/GarmentIllustration";
import type { ColorPalette, SwatchRole, WardrobeItem } from "@/types/wardrobe";

const SWATCH_ROLE_GROUPS: ReadonlyArray<{ role: SwatchRole; label: string }> = [
  { role: "anchor", label: "Anchors" },
  { role: "top", label: "Tops & Layers" },
  { role: "accent", label: "Accents" },
];

export interface PreviewCapsuleGridProps {
  /** Seeded closet in generation order — never re-sorted here. */
  readonly closet: readonly WardrobeItem[];
  /** The draft-resolved palette whose colors the capsule was seeded from. */
  readonly palette: ColorPalette;
}

/**
 * Read-only capsule preview (issue #220): garment cards over the ephemeral
 * closet in generator order, plus the palette's color spread. No status
 * cycling — statuses are meaningless for a capsule that doesn't exist yet,
 * and interactive cards would fork the real wardrobe grid's contract.
 */
export function PreviewCapsuleGrid({
  closet,
  palette,
}: PreviewCapsuleGridProps) {
  return (
    <div className="space-y-5">
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {closet.map((item) => (
          <li
            key={item.id}
            className="flex flex-col items-center rounded-lg border border-hairline bg-surface px-3 py-4 text-center"
          >
            <div aria-hidden="true" className="h-20 w-20">
              <GarmentIllustration
                garmentType={item.garmentType}
                fillHex={item.colorHex}
              />
            </div>
            <span className="mt-2 text-xs leading-snug font-medium text-ink">
              {item.title}
            </span>
            <span className="mt-0.5 text-2xs text-ink-muted">
              {item.colorName}
            </span>
          </li>
        ))}
      </ul>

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
