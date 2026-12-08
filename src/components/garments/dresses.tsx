import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

type DressGarmentType = "day-dress" | "work-dress" | "formal-dress";

function createDressGeometry(
  outlinePath: string,
  detailPath: string,
): GarmentGeometry {
  return {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={outlinePath}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: ({
      stroke,
      strokeWidth,
      strokeDasharray,
    }: GarmentOutlineProps) => (
      <path
        d={outlinePath}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={strokeDasharray}
      />
    ),
    renderDetail: ({ stroke, strokeWidth }: GarmentDetailProps) => (
      <path
        d={detailPath}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
  };
}

/** Minimalist 120x120 SVG geometry definitions for Dresses & One-Pieces silhouettes. */
export const DRESSES_GEOMETRY: Record<DressGarmentType, GarmentGeometry> = {
  "day-dress": createDressGeometry(
    "M 49 16 Q 60 23 71 16 L 82 20 L 97 36 L 90 44 L 80 38 Q 77 45 77 49 Q 85 72 90 99 Q 60 105 30 99 Q 35 72 43 49 Q 43 45 40 38 L 30 44 L 23 36 L 38 20 Z",
    [
      "M 47.5 17 Q 60 27 72.5 17",
      "M 25 38 L 31 43",
      "M 95 38 L 89 43",
      "M 43 49 Q 60 52 77 49",
      "M 49 54 Q 45 74 41 94",
      "M 60 54.5 L 60 96",
      "M 71 54 Q 75 74 79 94",
      "M 30.6 95.5 Q 60 101.5 89.4 95.5",
    ].join(" "),
  ),

  "work-dress": createDressGeometry(
    "M 47 16 Q 53 23 60 29 Q 67 23 73 16 L 83 20 Q 79 31 79 40 Q 77 47 76 51 Q 81 62 78 98 L 42 98 Q 39 62 44 51 Q 43 47 41 40 Q 41 31 37 20 Z",
    [
      "M 60 29 L 67 49",
      "M 45 20 Q 48 34 49 49",
      "M 75 20 Q 72 34 71 49",
      "M 43.5 49 L 76.5 49",
      "M 43.4 53 L 76.6 53",
      "M 67 53 L 67 98",
    ].join(" "),
  ),

  "formal-dress": createDressGeometry(
    "M 46 14 L 50 14 Q 51 25 60 28 Q 69 25 70 14 L 74 14 Q 75 26 78 36 Q 74 44 73 48 Q 78 72 86 105 Q 60 107.5 34 105 Q 42 72 47 48 Q 46 44 42 36 Q 45 26 46 14 Z",
    [
      "M 47 16 Q 52 27.5 60 30.5 Q 68 27.5 73 16",
      "M 51 25 Q 52 36 52 47.5",
      "M 69 25 Q 68 36 68 47.5",
      "M 47 47 Q 60 49.5 73 47",
      "M 53 52 Q 50 76 47 101",
      "M 61 52.5 Q 61.5 77 62 102",
      "M 68 52 Q 72 76 76 101",
    ].join(" "),
  ),
};
