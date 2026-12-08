import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

type BottomsGarmentType =
  | "jeans"
  | "chinos"
  | "trousers"
  | "shorts"
  | "lounge-shorts"
  | "joggers"
  | "leggings"
  | "midi-skirt";

function createGarmentGeometry(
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

/** Minimalist 120x120 SVG geometry definitions for all Bottoms silhouettes. */
export const BOTTOMS_GEOMETRY: Record<BottomsGarmentType, GarmentGeometry> = {
  jeans: createGarmentGeometry(
    "M 35 16 L 85 16 Q 87.5 26 88 36 L 87 103 L 70 103 L 63 46 Q 60 44 57 46 L 50 103 L 33 103 L 32 36 Q 32.5 26 35 16 Z",
    [
      "M 33.5 23 L 86.5 23",
      "M 40 16 L 40 23.5",
      "M 51 16 L 51 23.5",
      "M 69 16 L 69 23.5",
      "M 80 16 L 80 23.5",
      "M 59 19.5 a 1 1 0 1 0 2 0 a 1 1 0 1 0 -2 0",
      "M 45 23 Q 43 32 32.2 33",
      "M 75 23 Q 77 32 87.8 33",
      "M 60 23 L 60 45",
      "M 63.5 23 L 63.5 36 Q 63.5 40.5 60 40.5",
      "M 34.5 99 h 2.5 M 40.5 99 h 2.5 M 46.5 99 h 2.5",
      "M 71 99 h 2.5 M 77 99 h 2.5 M 83 99 h 2.5",
    ].join(" "),
  ),
  chinos: createGarmentGeometry(
    "M 36 16 L 84 16 Q 86 25 86.5 35 L 84.5 103 L 69.5 103 L 63 45 Q 60 43 57 45 L 50.5 103 L 35.5 103 L 33.5 35 Q 34 25 36 16 Z",
    [
      "M 34.8 22 L 85.2 22",
      "M 59 19 a 1 1 0 1 0 2 0 a 1 1 0 1 0 -2 0",
      "M 60 22 L 60 44",
      "M 44 22 L 33.5 35",
      "M 76 22 L 86.5 35",
    ].join(" "),
  ),
  trousers: createGarmentGeometry(
    "M 35 16 L 85 16 Q 87.5 26 88 36 L 87.5 103 L 68.5 103 L 63 45 Q 60 43 57 45 L 51.5 103 L 32.5 103 L 32 36 Q 32.5 26 35 16 Z",
    [
      "M 33.5 23 L 86.5 23",
      "M 64 16 L 64 23",
      "M 59 19.5 a 1 1 0 1 0 2 0 a 1 1 0 1 0 -2 0",
      "M 60 23 L 60 44",
      "M 43 23 L 42 97",
      "M 48 23 L 47.5 31",
      "M 77 23 L 78 97",
      "M 72 23 L 72.5 31",
    ].join(" "),
  ),
  shorts: createGarmentGeometry(
    "M 32 30 L 88 30 Q 90.5 40 91.5 50 L 93 88 L 67 88 L 63 61 Q 60 59 57 61 L 53 88 L 27 88 L 28.5 50 Q 29.5 40 32 30 Z",
    [
      "M 30.6 36 L 89.4 36",
      "M 59 33 a 1 1 0 1 0 2 0 a 1 1 0 1 0 -2 0",
      "M 60 36 L 60 60",
      "M 63 36 L 63 51 Q 63 55 60 55",
      "M 41 36 L 28.5 50",
      "M 79 36 L 91.5 50",
      "M 27.2 84.5 L 53.3 84.5",
      "M 66.7 84.5 L 92.8 84.5",
    ].join(" "),
  ),
  "lounge-shorts": createGarmentGeometry(
    "M 31 26 L 89 26 Q 91.5 37 92.5 48 L 94 84 Q 94 86 92 86 L 67 86 L 63 59 Q 60 57 57 59 L 53 86 L 28 86 Q 26 86 26 84 L 27.5 48 Q 28.5 37 31 26 Z",
    [
      "M 29.8 33 L 90.2 33",
      "M 38 27.5 L 38 31.5 M 46 27.5 L 46 31.5 M 74 27.5 L 74 31.5 M 82 27.5 L 82 31.5",
      "M 58 29.5 L 62 29.5",
      "M 58.5 29.5 Q 55 37 56.5 44",
      "M 61.5 29.5 Q 65 36 63.5 41.5",
      "M 37 33 Q 34.5 40 28.2 46",
      "M 83 33 Q 85.5 40 91.8 46",
      "M 26.2 81.5 L 53.6 81.5",
      "M 66.4 81.5 L 93.8 81.5",
    ].join(" "),
  ),
  joggers: createGarmentGeometry(
    "M 34 16 L 86 16 Q 89 27 90 38 L 83.5 95 L 82.5 103 L 71.5 103 L 70.5 95 L 63 46 Q 60 44 57 46 L 49.5 95 L 48.5 103 L 37.5 103 L 36.5 95 L 30 38 Q 31 27 34 16 Z",
    [
      "M 32.3 23 L 87.7 23",
      "M 40 17.5 L 40 21.5 M 47 17.5 L 47 21.5",
      "M 73 17.5 L 73 21.5 M 80 17.5 L 80 21.5",
      "M 58 19.5 L 62 19.5",
      "M 58.5 19.5 Q 55 27 56.5 34",
      "M 61.5 19.5 Q 65 26 63.5 31.5",
      "M 60 23 L 60 45",
      "M 39 23 Q 36 30 30.2 36",
      "M 81 23 Q 84 30 89.8 36",
      "M 36.5 95 L 49.5 95 M 70.5 95 L 83.5 95",
      "M 41 97 L 41 101 M 45 97 L 45 101",
      "M 75 97 L 75 101 M 79 97 L 79 101",
    ].join(" "),
  ),
  leggings: createGarmentGeometry(
    "M 38 14 Q 60 15.5 82 14 Q 85.5 25 86 35 Q 84 62 79 104 L 69 104 Q 66.5 64 62.5 44 Q 60 42.5 57.5 44 Q 53.5 64 51 104 L 41 104 Q 36 62 34 35 Q 34.5 25 38 14 Z",
    [
      "M 35.7 22.6 Q 60 24.2 84.3 22.6",
      "M 60 24 L 60 43",
      "M 41.3 100.5 L 50.8 100.5",
      "M 69.2 100.5 L 78.7 100.5",
    ].join(" "),
  ),
  "midi-skirt": createGarmentGeometry(
    "M 39 18 Q 60 19.5 81 18 Q 82.5 28 86 42 Q 91 68 95 95 Q 60 102 25 95 Q 29 68 34 42 Q 37.5 28 39 18 Z",
    [
      "M 38.1 23.3 Q 60 25 81.9 23.3",
      "M 46 30 Q 43 58 38 89",
      "M 55 31 Q 54 60 52 92",
      "M 65 31 Q 66 60 68 92",
      "M 74 30 Q 77 58 82 89",
      "M 25.4 92 Q 60 99 94.6 92",
    ].join(" "),
  ),
};
