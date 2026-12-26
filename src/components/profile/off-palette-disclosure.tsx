import { ArrowRight, Check, ChevronDown, ChevronRight } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { ItemColorUpdate } from "@/hooks/useWardrobeStore";
import { normalizeHex } from "@/lib/color";
import { findOffPaletteItems, planNeedRecolor } from "@/lib/paletteCohesion";
import { cn } from "@/lib/utils";
import type {
  ColorAppetite,
  ColorPalette,
  ColorSwatch,
  GarmentType,
  ItemStatus,
  PaletteMoodTuning,
  WardrobeItem,
  WardrobeTrack,
} from "@/types/wardrobe";

/**
 * Off-palette review disclosure (#20/#110/#112): Profile's calm, collapsed
 * list of pieces whose hex falls outside the active palette, with per-row
 * triage/Keep/Update affordances and the Need-only bulk recolor dialog. This
 * module also single-homes the #110 unified row anatomy and the status order
 * shared with the seed-drift disclosure.
 */
export const OFF_PALETTE_STATUS_ORDER: readonly ItemStatus[] = [
  "Owned",
  "Upgrade",
  "Need",
];
const MAX_OFF_PALETTE_SWATCH_DOTS = 6;

/**
 * Unified disclosure row anatomy (issue #110): one row contract shared by the
 * off-palette and seed-drift panels. A card with a main region (button when
 * triage is available, static div otherwise) plus trailing split affordances
 * — `Update color` only where a plan target exists, `Keep` where a Keep
 * handler is wired. Accessible names are title-anchored so screen readers can
 * distinguish sibling row controls.
 */
interface DisclosureRowItem {
  readonly id: string;
  readonly title: string;
  readonly garmentType: GarmentType;
  readonly colorName: string;
  readonly colorHex: string;
  readonly status: ItemStatus;
}

interface DisclosureRowTarget {
  readonly fromName: string;
  readonly fromHex: string;
  readonly toSwatch: ColorSwatch;
}

interface DisclosureRowAffordance {
  readonly ariaLabel: string;
  readonly onTrigger: () => void;
}

interface DisclosureRowProps {
  readonly item: DisclosureRowItem;
  /**
   * Main region renders as a button when a select handler is wired or the
   * row carries an Update affordance (actionable); a static div otherwise
   * (informational rows without triage stay quiet).
   */
  readonly selectable: boolean;
  readonly onSelect?: (() => void) | undefined;
  /** From-to target line; absent rows show the current color only. */
  readonly target?: DisclosureRowTarget | undefined;
  /** Informational caption (drift surplus rows): Keep-only context copy. */
  readonly caption?: string | undefined;
  readonly update?: DisclosureRowAffordance | undefined;
  readonly keep?: DisclosureRowAffordance | undefined;
}

const DISCLOSURE_ROW_MAIN_CLASSES =
  "flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2.5 px-2.5 py-2 text-left transition-colors";
const DISCLOSURE_ROW_TRAILING_CLASSES =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted";

export function DisclosureRow({
  item,
  selectable,
  onSelect,
  target,
  caption,
  update,
  keep,
}: DisclosureRowProps) {
  const statusBadge =
    item.status === "Owned" ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-muted px-2 py-0.5 text-2xs font-medium text-ink">
        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Owned</span>
      </span>
    ) : item.status === "Upgrade" ? (
      <span className="rounded-full border border-ink/25 bg-surface px-2 py-0.5 text-2xs font-medium text-ink">
        Upgrade
      </span>
    ) : (
      <span className="rounded-full border border-dashed border-hairline bg-canvas px-2 py-0.5 text-2xs font-medium text-ink-muted">
        Need
      </span>
    );

  const rowContent = (
    <>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas p-1"
          >
            <GarmentIllustration
              garmentType={item.garmentType}
              fillHex={item.colorHex}
            />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink">
              {item.title}
            </span>
            {target ? (
              <span className="mt-0.5 flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                  style={{ backgroundColor: target.fromHex }}
                />
                <span className="truncate text-xs text-ink-muted">
                  {target.fromName}
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                  aria-hidden="true"
                />
                <span className="sr-only">to</span>
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                  style={{ backgroundColor: target.toSwatch.hex }}
                />
                <span className="truncate text-xs font-medium text-ink">
                  {target.toSwatch.name}
                </span>
              </span>
            ) : (
              <span className="mt-0.5 flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                  style={{ backgroundColor: item.colorHex }}
                />
                <span className="truncate text-xs text-ink-muted">
                  {item.colorName}
                </span>
              </span>
            )}
          </span>
        </div>
        {caption ? (
          <p className="text-xs leading-relaxed text-ink-muted">{caption}</p>
        ) : null}
      </div>
      <span className="flex shrink-0 items-center gap-1.5">
        {statusBadge}
        {selectable ? (
          <ChevronRight
            className="h-4 w-4 shrink-0 text-ink-muted"
            aria-hidden="true"
          />
        ) : null}
      </span>
    </>
  );

  return (
    <li className="flex items-stretch justify-between gap-1.5 rounded-lg border border-hairline bg-surface pr-1.5">
      {selectable || update ? (
        <button
          type="button"
          onClick={onSelect}
          className={cn(
            DISCLOSURE_ROW_MAIN_CLASSES,
            "hover:border-ink/35 hover:bg-surface-muted/60",
          )}
        >
          {rowContent}
        </button>
      ) : (
        <div className={DISCLOSURE_ROW_MAIN_CLASSES}>{rowContent}</div>
      )}
      {update ? (
        <button
          type="button"
          onClick={update.onTrigger}
          aria-label={update.ariaLabel}
          className={DISCLOSURE_ROW_TRAILING_CLASSES}
        >
          Update color
        </button>
      ) : null}
      {keep ? (
        <button
          type="button"
          onClick={keep.onTrigger}
          aria-label={keep.ariaLabel}
          className={DISCLOSURE_ROW_TRAILING_CLASSES}
        >
          Keep
        </button>
      ) : null}
    </li>
  );
}

export interface OffPaletteDisclosureProps {
  readonly items: readonly WardrobeItem[];
  readonly palette: ColorPalette;
  readonly colorAppetite: ColorAppetite;
  readonly tuning: PaletteMoodTuning;
  readonly wardrobeTrack: WardrobeTrack;
  /** Keys the controlled panel DOM id: `${fieldIdPrefix}-off-palette-panel`. */
  readonly fieldIdPrefix: string;
  /**
   * Parent-owned toggle button ref (#112/#114 contract): the disclosure
   * attaches it so focus restoration can target the toggle while the panel
   * stays mounted.
   */
  readonly toggleRef: RefObject<HTMLButtonElement | null>;
  /** Fallback focus target once the disclosure unmounts with its last row. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly onSelectItem?:
    | ((item: WardrobeItem, triageQueueIds?: readonly string[]) => void)
    | undefined;
  readonly onRecolorItems?:
    | ((updates: readonly ItemColorUpdate[]) => void)
    | undefined;
  readonly onMarkColorEdited?: ((id: string) => void) | undefined;
}

export function OffPaletteDisclosure({
  items,
  palette,
  colorAppetite,
  tuning,
  wardrobeTrack,
  fieldIdPrefix,
  toggleRef,
  headingRef,
  onSelectItem,
  onRecolorItems,
  onMarkColorEdited,
}: OffPaletteDisclosureProps) {
  // Off-palette focus restoration: per-row Keep handlers set this signal, and
  // only the row-signature effect below consumes it (#112, mirroring #114).
  const offPaletteRowResolvedRef = useRef(false);
  const recolorConfirmedRef = useRef(false);
  const [offPaletteOpen, setOffPaletteOpen] = useState(false);
  const [recolorDialogOpen, setRecolorDialogOpen] = useState(false);
  const [offPaletteStatusFilter, setOffPaletteStatusFilter] = useState<
    "All" | ItemStatus
  >("All");

  const offPaletteItems = findOffPaletteItems(items, palette, wardrobeTrack);
  const needRecolorPlan = planNeedRecolor(items, palette, {
    colorAppetite,
    tuning,
    wardrobeTrack,
  });
  if (needRecolorPlan.length < 2 && recolorDialogOpen) {
    setRecolorDialogOpen(false);
  }
  useEffect(() => {
    if (needRecolorPlan.length < 2 && recolorConfirmedRef.current) {
      recolorConfirmedRef.current = false;
      const target = toggleRef.current ?? headingRef.current;
      target?.focus();
    }
    // The parent-owned ref props are listed per useExhaustiveDependencies;
    // their identities are stable, so the restore still keys on the plan
    // length (#112/#114).
  }, [needRecolorPlan.length, toggleRef.current, headingRef.current]);
  const offPalettePanelId = `${fieldIdPrefix}-off-palette-panel`;
  const offPaletteSwatches: string[] = [];
  const seenOffPaletteHexes = new Set<string>();
  const offPaletteStatusCounts: Record<ItemStatus, number> = {
    Need: 0,
    Owned: 0,
    Upgrade: 0,
  };
  for (const item of offPaletteItems) {
    offPaletteStatusCounts[item.status] += 1;
    const normalizedHex = normalizeHex(item.colorHex);
    if (!seenOffPaletteHexes.has(normalizedHex)) {
      seenOffPaletteHexes.add(normalizedHex);
      offPaletteSwatches.push(item.colorHex);
    }
  }
  const presentOffPaletteStatuses = OFF_PALETTE_STATUS_ORDER.filter(
    (status) => offPaletteStatusCounts[status] > 0,
  );
  const offPaletteBreakdown = presentOffPaletteStatuses
    .map((status) => `${offPaletteStatusCounts[status]} ${status}`)
    .join(" · ");
  const effectiveOffPaletteStatusFilter =
    offPaletteStatusFilter !== "All" &&
    offPaletteStatusCounts[offPaletteStatusFilter] > 0
      ? offPaletteStatusFilter
      : "All";
  const filteredOffPaletteItems =
    effectiveOffPaletteStatusFilter === "All"
      ? offPaletteItems
      : offPaletteItems.filter(
          (item) => item.status === effectiveOffPaletteStatusFilter,
        );
  const visibleOffPaletteSwatches = offPaletteSwatches.slice(
    0,
    MAX_OFF_PALETTE_SWATCH_DOTS,
  );
  const overflowOffPaletteSwatchCount = Math.max(
    0,
    offPaletteSwatches.length - MAX_OFF_PALETTE_SWATCH_DOTS,
  );
  // Per-row plan targets (#110): a row is actionable only when the recolor
  // planner carries an entry for it (Owned/Upgrade pieces and sock groups are
  // never planned), matched by item id.
  const needRecolorPlanById = new Map(
    needRecolorPlan.map((change) => [change.item.id, change] as const),
  );
  const filteredOffPaletteTriageIds = [
    ...new Set(filteredOffPaletteItems.map((entry) => entry.id)),
  ];
  // Three-variant intro copy (#112): the Keep sentence only appears when the
  // Keep affordance actually renders.
  const offPaletteIntroCopy = onSelectItem
    ? onMarkColorEdited
      ? "Items stay untouched when you switch palettes. Select any piece to re-color it, or Keep a piece to leave its color as-is. Kept pieces leave this list."
      : "Items stay untouched when you switch palettes. Select any piece to re-color it."
    : "Items stay untouched when you switch palettes.";
  // Off-palette row focus restoration (#112), mirroring the seed-drift
  // pattern in SeedDriftDisclosure: keyed on the unfiltered row signature so
  // it fires regardless of the active status pill. Covers "row dismissed,
  // panel stays" (toggle ref) and "last piece kept, disclosure unmounts"
  // (toggle ref is null -> heading).
  const offPaletteRowSignature = offPaletteItems
    .map((item) => item.id)
    .join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: offPaletteRowSignature keys the effect to re-run on row changes; it is intentionally a signal, not a value read in the body (#112)
  useEffect(() => {
    if (!offPaletteRowResolvedRef.current) {
      return;
    }
    offPaletteRowResolvedRef.current = false;
    const target = toggleRef.current ?? headingRef.current;
    target?.focus();
  }, [offPaletteRowSignature]);

  if (offPaletteItems.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 rounded-lg border border-hairline bg-canvas/60">
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={offPaletteOpen}
        aria-controls={offPalettePanelId}
        onClick={() => setOffPaletteOpen((prev) => !prev)}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 sm:px-4"
      >
        <span className="min-w-0 space-y-1">
          <span className="block text-xs font-medium text-ink">
            {offPaletteItems.length}{" "}
            {offPaletteItems.length === 1 ? "item" : "items"} outside{" "}
            {palette.name}
          </span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span aria-hidden="true" className="inline-flex items-center gap-1">
              {visibleOffPaletteSwatches.map((hex) => (
                <span
                  key={hex}
                  className="h-3.5 w-3.5 rounded-full border border-ink/15"
                  style={{ backgroundColor: hex }}
                />
              ))}
              {overflowOffPaletteSwatchCount > 0 ? (
                <span className="text-2xs font-medium text-ink-muted">
                  +{overflowOffPaletteSwatchCount}
                </span>
              ) : null}
            </span>
            <span className="text-xs text-ink-muted">
              {offPaletteBreakdown}
            </span>
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
          <span>{offPaletteOpen ? "Hide" : "Review"}</span>
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform",
              offPaletteOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {offPaletteOpen ? (
        <div
          id={offPalettePanelId}
          className="border-t border-hairline px-3.5 py-3 sm:px-4"
        >
          <p className="text-xs leading-relaxed text-ink-muted">
            {offPaletteIntroCopy}
          </p>

          {presentOffPaletteStatuses.length > 1 ? (
            <fieldset className="mt-3 flex flex-wrap gap-1.5 border-0 p-0">
              <legend className="sr-only">
                Filter off-palette items by status
              </legend>
              <button
                type="button"
                aria-pressed={effectiveOffPaletteStatusFilter === "All"}
                onClick={() => setOffPaletteStatusFilter("All")}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                  effectiveOffPaletteStatusFilter === "All"
                    ? "border-ink bg-surface-muted text-ink"
                    : "border-hairline bg-surface text-ink-muted hover:text-ink",
                )}
              >
                All ({offPaletteItems.length})
              </button>
              {presentOffPaletteStatuses.map((status) => {
                const isActive = effectiveOffPaletteStatusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setOffPaletteStatusFilter(status)}
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                      isActive
                        ? "border-ink bg-surface-muted text-ink"
                        : "border-hairline bg-surface text-ink-muted hover:text-ink",
                    )}
                  >
                    {status} ({offPaletteStatusCounts[status]})
                  </button>
                );
              })}
            </fieldset>
          ) : null}

          <ul
            // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
            tabIndex={0}
            aria-label={`Items outside ${palette.name}`}
            className="mt-3 grid max-h-96 grid-cols-1 gap-2 overflow-y-auto pr-0.5 rounded-lg focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
          >
            {filteredOffPaletteItems.map((item) => {
              const change = needRecolorPlanById.get(item.id);
              return (
                <DisclosureRow
                  key={item.id}
                  item={item}
                  selectable={onSelectItem !== undefined}
                  onSelect={
                    onSelectItem
                      ? () => onSelectItem(item, filteredOffPaletteTriageIds)
                      : undefined
                  }
                  target={
                    change
                      ? {
                          fromName: item.colorName,
                          fromHex: item.colorHex,
                          toSwatch: change.targetSwatch,
                        }
                      : undefined
                  }
                  update={
                    change && onRecolorItems
                      ? {
                          ariaLabel: `Update color: ${item.title} to ${change.targetSwatch.name}`,
                          onTrigger: () => {
                            offPaletteRowResolvedRef.current = true;
                            onRecolorItems([
                              {
                                id: change.item.id,
                                colorName: change.targetSwatch.name,
                                colorHex: change.targetSwatch.hex,
                                ...(change.nextTitle !== undefined
                                  ? { title: change.nextTitle }
                                  : {}),
                              },
                            ]);
                          },
                        }
                      : undefined
                  }
                  keep={
                    onMarkColorEdited
                      ? {
                          ariaLabel: `Keep ${item.title} as-is`,
                          onTrigger: () => {
                            offPaletteRowResolvedRef.current = true;
                            onMarkColorEdited(item.id);
                          },
                        }
                      : undefined
                  }
                />
              );
            })}
          </ul>

          {needRecolorPlan.length > 1 && onRecolorItems ? (
            <div className="mt-3">
              <AlertDialog
                open={recolorDialogOpen && needRecolorPlan.length > 1}
                onOpenChange={setRecolorDialogOpen}
              >
                <AlertDialogTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    Update {needRecolorPlan.length} unbought Need pieces to{" "}
                    {palette.name}
                  </button>
                </AlertDialogTrigger>

                <AlertDialogContent
                  className="sm:max-w-lg"
                  onCloseAutoFocus={(event) => {
                    if (!recolorConfirmedRef.current) {
                      return;
                    }
                    recolorConfirmedRef.current = false;
                    event.preventDefault();
                    const target = toggleRef.current ?? headingRef.current;
                    target?.focus();
                  }}
                >
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Update {needRecolorPlan.length} unbought Need pieces to{" "}
                      {palette.name}?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Assigns each unbought Need piece the highest-priority
                      missing color for its style in {palette.name}. Default
                      color-prefixed titles update to match, while custom
                      titles, Owned and Upgrade pieces, and notes stay
                      untouched.
                    </AlertDialogDescription>
                  </AlertDialogHeader>

                  <ul
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                    tabIndex={0}
                    aria-label="Planned Need color updates"
                    className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-hairline bg-canvas/60 p-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
                  >
                    {needRecolorPlan.map((change) => (
                      <li
                        key={change.item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-2 text-xs"
                      >
                        <span className="min-w-0 truncate font-medium text-ink">
                          {change.item.title}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-ink-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                              style={{
                                backgroundColor: change.item.colorHex,
                              }}
                            />
                            <span>{change.item.colorName}</span>
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                            aria-hidden="true"
                          />
                          <span className="sr-only">to</span>
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                            <span
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                              style={{
                                backgroundColor: change.targetSwatch.hex,
                              }}
                            />
                            <span>{change.targetSwatch.name}</span>
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>

                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        recolorConfirmedRef.current = true;
                        onRecolorItems(
                          needRecolorPlan.map(
                            ({ item, targetSwatch, nextTitle }) => ({
                              id: item.id,
                              colorName: targetSwatch.name,
                              colorHex: targetSwatch.hex,
                              ...(nextTitle !== undefined
                                ? { title: nextTitle }
                                : {}),
                            }),
                          ),
                        );
                      }}
                    >
                      Update Need items
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
