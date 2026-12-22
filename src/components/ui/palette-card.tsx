import type { ReactElement, ReactNode } from "react";
import { SWATCH_ROLE_LABEL } from "@/lib/color";
import type { ColorPalette, PaletteId } from "@/types/wardrobe";

export interface PaletteCardProps {
  /** Resolved palette — appetite/tuning are applied by the caller. */
  readonly palette: ColorPalette;
  readonly isSelected: boolean;
  /** Selection callback; the view wires it to its own state slice. */
  readonly onSelect: (paletteId: PaletteId) => void;
  /** Full card chrome for the selected state (per-surface, never merged here). */
  readonly selectedClassName: string;
  /** Full card chrome for the unselected state (per-surface). */
  readonly unselectedClassName: string;
  /** Full swatch-bar chrome (height/rounding differ per surface). */
  readonly swatchBarClassName: string;
  /**
   * Leading header content replacing the plain name span (Profile's
   * guide-match badge cluster). Any inter-node spacing the surface's
   * accessible name relied on travels with it; defaults to the shared name
   * span.
   */
  readonly leading?: ReactNode;
}

/**
 * Shared selectable palette card (Issue #158): the swatch bar keeps the
 * `name · role` title contract and hex stays style-only. Per-surface chrome
 * stays in the callers' props — Profile and Onboarding deliberately look
 * different around the card.
 */
export function PaletteCard({
  palette,
  isSelected,
  onSelect,
  selectedClassName,
  unselectedClassName,
  swatchBarClassName,
  leading,
}: PaletteCardProps): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(palette.id)}
      className={isSelected ? selectedClassName : unselectedClassName}
    >
      <div className="flex w-full items-baseline justify-between gap-2">
        {leading ?? (
          <span className="text-sm font-medium text-ink">{palette.name}</span>
        )}
        <span className="text-xs text-ink-muted">{palette.subtitle}</span>
      </div>
      <div aria-hidden="true" className={swatchBarClassName}>
        {palette.swatches.map((swatch) => (
          <span
            key={`${palette.id}-${swatch.name}`}
            title={`${swatch.name} · ${SWATCH_ROLE_LABEL[swatch.role]}`}
            className="h-full flex-1"
            style={{ backgroundColor: swatch.hex }}
          />
        ))}
      </div>
    </button>
  );
}
