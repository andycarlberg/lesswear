import { isDarkHex, isVeryLightHex } from "@/lib/color";
import { cn } from "@/lib/utils";
import {
  GARMENT_LABEL_BY_TYPE,
  type GarmentType,
  type ItemStatus,
} from "@/types/wardrobe";
import { GARMENT_GEOMETRY } from "./garments";

const NEED_BACKING_HEX = "#D9D4C9";
const OWNED_OUTLINE_HEX = "#1F2428";
const NEED_OUTLINE_HEX = "#6B7280";
const DARK_DETAIL_STROKE = "rgba(255,255,255,0.45)";
const LIGHT_DETAIL_STROKE = "rgba(31,36,40,0.42)";

export interface GarmentIllustrationProps {
  garmentType: GarmentType;
  fillHex: string;
  status: ItemStatus;
  className?: string | undefined;
  title?: string | undefined;
}

/** Shared 120x120 SVG garment renderer with status- and luminance-aware contrast layers. */
export function GarmentIllustration({
  garmentType,
  fillHex,
  status,
  className,
  title,
}: GarmentIllustrationProps) {
  const geometry = GARMENT_GEOMETRY[garmentType];
  const resolvedTitle = title ?? GARMENT_LABEL_BY_TYPE[garmentType];
  const isNeed = status === "Need";
  const detailStroke =
    !isNeed && isDarkHex(fillHex) ? DARK_DETAIL_STROKE : LIGHT_DETAIL_STROKE;

  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      className={cn("block h-full w-full", className)}
    >
      <title>{resolvedTitle}</title>
      {isNeed ? (
        isVeryLightHex(fillHex) ? (
          <>
            {geometry.renderFill({ fill: NEED_BACKING_HEX, fillOpacity: 0.35 })}
            {geometry.renderFill({ fill: fillHex, fillOpacity: 0.55 })}
          </>
        ) : (
          geometry.renderFill({ fill: fillHex, fillOpacity: 0.26 })
        )
      ) : (
        geometry.renderFill({ fill: fillHex, fillOpacity: 1 })
      )}
      {geometry.renderDetail({ stroke: detailStroke, strokeWidth: 1.35 })}
      {isNeed
        ? geometry.renderOutline({
            stroke: NEED_OUTLINE_HEX,
            strokeWidth: 1.6,
            strokeDasharray: "4 3",
          })
        : geometry.renderOutline({
            stroke: OWNED_OUTLINE_HEX,
            strokeWidth: 1.85,
          })}
    </svg>
  );
}
