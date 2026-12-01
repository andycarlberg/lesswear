import { isDarkHex } from "@/lib/color";
import { cn } from "@/lib/utils";
import { GARMENT_LABEL_BY_TYPE, type GarmentType } from "@/types/wardrobe";
import { GARMENT_GEOMETRY } from "./garments";

const OUTLINE_HEX = "#1F2428";
const DARK_DETAIL_STROKE = "rgba(255,255,255,0.45)";
const LIGHT_DETAIL_STROKE = "rgba(31,36,40,0.42)";

export interface GarmentIllustrationProps {
  garmentType: GarmentType;
  fillHex: string;
  className?: string | undefined;
  title?: string | undefined;
}

/** Shared 120x120 SVG garment renderer with luminance-aware contrast layers (status framing lives outside SVG). */
export function GarmentIllustration({
  garmentType,
  fillHex,
  className,
  title,
}: GarmentIllustrationProps) {
  const geometry = GARMENT_GEOMETRY[garmentType];
  const resolvedTitle = title ?? GARMENT_LABEL_BY_TYPE[garmentType];
  const detailStroke = isDarkHex(fillHex)
    ? DARK_DETAIL_STROKE
    : LIGHT_DETAIL_STROKE;

  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      className={cn("block h-full w-full", className)}
    >
      <title>{resolvedTitle}</title>
      {geometry.renderFill({ fill: fillHex, fillOpacity: 1 })}
      {geometry.renderDetail({ stroke: detailStroke, strokeWidth: 1.35 })}
      {geometry.renderOutline({
        stroke: OUTLINE_HEX,
        strokeWidth: 1.85,
      })}
    </svg>
  );
}
