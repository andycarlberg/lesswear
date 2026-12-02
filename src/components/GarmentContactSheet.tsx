import { cn } from "@/lib/utils";
import {
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type ItemStatus,
} from "@/types/wardrobe";
import { GarmentIllustration } from "./GarmentIllustration";

const CONTACT_SWATCHES = [
  { label: "Light", hex: "#F4F3EE" },
  { label: "Mid", hex: "#5E738B" },
  { label: "Dark", hex: "#1C2026" },
] as const;

const CONTACT_STATUSES: readonly ItemStatus[] = ["Owned", "Need", "Upgrade"];

/** Developer contact sheet rendering all garment types across Light/Mid/Dark swatches and all 3 statuses. */
export function GarmentContactSheet() {
  return (
    <section className="mx-auto max-w-6xl bg-canvas px-6 py-10 text-ink">
      <header className="border-b border-hairline pb-4">
        <p className="text-xs font-medium tracking-[0.16em] text-ink-muted uppercase">
          Garment Contact Sheet
        </p>
        <h1 className="mt-1 text-xl font-medium tracking-tight">
          {GARMENT_TYPES.length} Silhouettes &times; 3 Swatches &times; 3
          Statuses
        </h1>
      </header>

      <div className="mt-8 space-y-10">
        {GARMENT_CATEGORIES.map((category) => {
          const types = GARMENT_TYPES.filter(
            (type) => GARMENT_CATEGORY_BY_TYPE[type] === category,
          );

          return (
            <section key={category} aria-label={category} className="space-y-4">
              <h2 className="border-b border-hairline pb-2 text-sm font-medium tracking-wide text-ink-muted uppercase">
                {category}
              </h2>

              <div className="space-y-6">
                {types.map((garmentType) => (
                  <div
                    key={garmentType}
                    className="rounded-lg border border-hairline bg-surface p-4"
                  >
                    <div className="mb-3 flex items-baseline justify-between">
                      <h3 className="text-sm font-medium text-ink">
                        {GARMENT_LABEL_BY_TYPE[garmentType]}
                      </h3>
                      <span className="font-mono text-xs text-ink-muted">
                        {garmentType}
                      </span>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                      {CONTACT_SWATCHES.map((swatch) => (
                        <div
                          key={swatch.hex}
                          className="rounded-md border border-hairline bg-canvas p-3"
                        >
                          <div className="mb-2 flex items-center justify-between text-xs text-ink-muted">
                            <span className="flex items-center gap-1.5 font-medium text-ink">
                              <span
                                aria-hidden="true"
                                className="inline-block h-2.5 w-2.5 rounded-full border border-hairline"
                                style={{ backgroundColor: swatch.hex }}
                              />
                              {swatch.label}
                            </span>
                            <span className="font-mono">{swatch.hex}</span>
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            {CONTACT_STATUSES.map((status) => (
                              <div
                                key={status}
                                className={cn(
                                  "relative flex flex-col items-center rounded border px-1.5 pt-5 pb-2",
                                  status === "Need"
                                    ? "border-dashed border-ink/25 bg-canvas/70"
                                    : "border-hairline bg-surface",
                                )}
                              >
                                {status === "Upgrade" ? (
                                  <span className="absolute top-1.5 right-1.5 rounded-full border border-hairline bg-surface px-1.5 py-0.5 text-[10px] leading-none font-medium text-ink">
                                    Upgrade
                                  </span>
                                ) : status === "Need" ? (
                                  <span className="absolute top-1.5 right-1.5 rounded-full border border-hairline bg-surface px-1.5 py-0.5 text-[10px] leading-none font-medium text-ink-muted">
                                    Need
                                  </span>
                                ) : null}
                                <div className="h-16 w-16">
                                  <GarmentIllustration
                                    garmentType={garmentType}
                                    fillHex={swatch.hex}
                                    title={`${GARMENT_LABEL_BY_TYPE[garmentType]} — ${swatch.label} (${status})`}
                                  />
                                </div>
                                <span className="mt-1 text-[11px] text-ink-muted">
                                  {status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
