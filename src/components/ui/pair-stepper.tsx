import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

export type PairStepperVariant = "fieldset" | "footer";

export interface PairStepperProps {
  /** Group title carried into the buttons' accessible names and sr-only copy. */
  readonly label: string;
  readonly ownedCount: number;
  readonly targetCount: number;
  /**
   * Delta dispatch (-1/+1). Clamp/truncate-before-sum semantics stay in the
   * quantity contract (`@/lib/sockContract`) — this component only guards the
   * visible bounds and never computes the next count itself.
   */
  readonly onChange: (delta: number) => void;
  /**
   * Sheet fieldset chrome (live-region count inside a rounded control tray)
   * vs. card-footer chrome (plain count between full-bleed buttons); the two
   * anatomies are deliberately kept, not unified.
   */
  readonly variant: PairStepperVariant;
  /** Footer-only wrapper chrome (dashed Need framing vs hairline). */
  readonly wrapperClassName?: string | undefined;
}

const BUTTON_BASE_CLASS =
  "inline-flex min-h-11 min-w-11 flex-1 items-center justify-center text-base font-medium transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-45";

const BUTTON_CLASS_BY_VARIANT: Record<PairStepperVariant, string> = {
  fieldset: cn(
    BUTTON_BASE_CLASS,
    "rounded-md text-ink enabled:hover:bg-surface",
  ),
  footer: cn(
    BUTTON_BASE_CLASS,
    "focus-visible:-outline-offset-2 enabled:hover:text-ink",
  ),
};

const COUNT_CLASS_BY_VARIANT: Record<PairStepperVariant, string> = {
  fieldset: "min-w-16 text-center text-xs font-medium text-ink",
  footer: "text-xs font-medium",
};

/**
 * Shared sock pair stepper (Issue #147): one aria-disabled-at-limit control
 * for the ItemDetailSheet fieldset and the WardrobeView card footer. Buttons
 * stay focusable at their bound (`aria-disabled`, never `disabled`) so
 * keyboard focus survives; the handlers guard the bound instead.
 */
export function PairStepper({
  label,
  ownedCount,
  targetCount,
  onChange,
  variant,
  wrapperClassName,
}: PairStepperProps): ReactElement {
  const atMinimum = ownedCount <= 0;
  const atTarget = ownedCount >= targetCount;
  return (
    <div
      className={
        variant === "fieldset"
          ? "flex items-center justify-between gap-2 rounded-lg border border-hairline bg-surface-muted p-1"
          : cn(
              "flex w-full items-center border-t text-ink-muted transition-colors",
              wrapperClassName,
            )
      }
    >
      <button
        type="button"
        aria-disabled={atMinimum}
        aria-label={`Remove a pair of ${label}`}
        onClick={() => {
          // aria-disabled keeps the button focusable at the limit, so the
          // handler guards the bound.
          if (atMinimum) {
            return;
          }
          onChange(-1);
        }}
        className={BUTTON_CLASS_BY_VARIANT[variant]}
      >
        −
      </button>
      {/* Fieldset live region: stepper clicks change the count without moving
          focus, so the result announces politely. The card footer relies on
          its own page-level announcement instead. */}
      <span
        {...(variant === "fieldset"
          ? { role: "status", "aria-live": "polite" as const }
          : {})}
        className={COUNT_CLASS_BY_VARIANT[variant]}
      >
        {variant === "fieldset"
          ? `${ownedCount} of ${targetCount} pairs`
          : `${ownedCount} / ${targetCount}`}
        <span className="sr-only">
          {` — ${label}: ${ownedCount} of ${targetCount} pairs owned`}
        </span>
      </span>
      <button
        type="button"
        aria-disabled={atTarget}
        aria-label={`Add a pair of ${label}`}
        onClick={() => {
          if (atTarget) {
            return;
          }
          onChange(1);
        }}
        className={BUTTON_CLASS_BY_VARIANT[variant]}
      >
        +
      </button>
    </div>
  );
}
