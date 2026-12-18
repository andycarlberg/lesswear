import { getSmokedLensHex } from "@/lib/color";
import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

/**
 * Fixed hardware material for non-wearable accessory parts (watch case/crown,
 * belt buckle): a brushed warm-neutral metal between Profile's "Brushed Silver"
 * and "Soft Gold" guidance. Hardware fills omit `fill-opacity` so the
 * user-color fill contract (every `[fill-opacity]` element carries `fill`)
 * stays enforceable.
 */
export const HARDWARE_METAL_HEX = "#D8D5CC";

/** Fixed ink detail stroke for constant metal regions (watch dial, belt buckle). */
const HARDWARE_DETAIL_STROKE = "rgba(31,36,40,0.42)";

function getOutlineProps({
  stroke,
  strokeWidth,
  strokeDasharray,
}: GarmentOutlineProps) {
  return {
    fill: "none" as const,
    stroke,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...(strokeDasharray !== undefined ? { strokeDasharray } : {}),
  };
}

function getDetailProps({ stroke, strokeWidth }: GarmentDetailProps) {
  return {
    fill: "none" as const,
    stroke,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
}

const BELT_STRAP_PATH =
  "M 30 53 Q 65 44 100 53 C 104 54 106 57 106 60 C 106 63 104 66 100 67 Q 65 58 30 67 Z";

const WATCH_SILHOUETTE_PATH =
  "M 50 16 Q 50 13 53 13 L 67 13 Q 70 13 70 16 L 70 40.4 A 22 22 0 0 1 81.72 56.5 L 85 56.5 Q 86.5 56.5 86.5 58 L 86.5 62 Q 86.5 63.5 85 63.5 L 81.72 63.5 A 22 22 0 0 1 70 79.6 L 70 104 Q 70 107 67 107 L 53 107 Q 50 107 50 104 L 50 79.6 A 22 22 0 0 1 50 40.4 Z";

/** Metal crown shape, inset from the silhouette so the ink outline frames it. */
const WATCH_CROWN_HARDWARE_PATH =
  "M 80 56.5 L 84.9 56.5 Q 86.4 56.5 86.4 58 L 86.4 62 Q 86.4 63.5 84.9 63.5 L 80 63.5 Z";

const SUNGLASSES_FRONT_PATH =
  "M 16 49 Q 16 47 20 47 L 52 47 Q 60 46 68 47 L 100 47 Q 104 47 104 49 L 104 54 Q 104 56 102 57 L 100 71 Q 98 78 90 78 L 76 78 Q 68 78 66 68 L 66 59 Q 64 56 64 54.5 A 4 3.2 0 0 0 56 54.5 Q 56 56 54 59 L 54 68 Q 52 78 44 78 L 30 78 Q 22 78 20 71 L 18 57 Q 16 56 16 54 Z";

const SUNGLASSES_LEFT_TEMPLE_PATH =
  "M 19 47 L 29 36 Q 31.5 33.5 34.5 35 L 36.5 36.5 Q 37.5 37.5 35.5 39 L 32 37.5 L 23.5 47";

const SUNGLASSES_RIGHT_TEMPLE_PATH =
  "M 101 47 L 91 36 Q 88.5 33.5 85.5 35 L 83.5 36.5 Q 82.5 37.5 84.5 39 L 88 37.5 L 96.5 47";

const SUNGLASSES_UNIFIED_FILL_PATH =
  "M 16 49 Q 16 47 19 47 L 29 36 Q 31.5 33.5 34.5 35 L 36.5 36.5 Q 37.5 37.5 35.5 39 L 32 37.5 L 23.5 47 L 52 47 Q 60 46 68 47 L 96.5 47 L 88 37.5 L 84.5 39 Q 82.5 37.5 83.5 36.5 L 85.5 35 Q 88.5 33.5 91 36 L 101 47 Q 104 47 104 49 L 104 54 Q 104 56 102 57 L 100 71 Q 98 78 90 78 L 76 78 Q 68 78 66 68 L 66 59 Q 64 56 64 54.5 A 4 3.2 0 0 0 56 54.5 Q 56 56 54 59 L 54 68 Q 52 78 44 78 L 30 78 Q 22 78 20 71 L 18 57 Q 16 56 16 54 Z";

const SUNGLASSES_LEFT_LENS_PATH =
  "M 21 53 Q 21 50.5 24 50.5 L 48 50.5 Q 51 50.5 51 53.5 L 50 67 Q 49 74 42 74 L 30 74 Q 24 74 22.5 67 Z";

const SUNGLASSES_RIGHT_LENS_PATH =
  "M 99 53 Q 99 50.5 96 50.5 L 72 50.5 Q 69 50.5 69 53.5 L 70 67 Q 71 74 78 74 L 90 74 Q 96 74 97.5 67 Z";

const BAG_BODY_PATH =
  "M 21 44 L 99 44 Q 103 44 103 48 L 103 90 Q 103 95 98 95 L 22 95 Q 17 95 17 90 L 17 48 Q 17 44 21 44 Z";

const BAG_HANDLE_BAND_PATH =
  "M 44 44 C 44 29 76 29 76 44 L 71 44 C 71 34 49 34 49 44 Z";

const SLING_BODY_PATH =
  "M 38 40 Q 60 38.5 82 40 Q 90 40 90 49 L 88 72 Q 87.5 80 79 80 L 41 80 Q 32.5 80 32 72 L 30 49 Q 30 40 38 40 Z";

const SLING_LEFT_STRAP_PATH =
  "M 30 47 L 15 47 Q 13 47 13 49 L 13 55 Q 13 57 15 57 L 30.5 57 Z";

const SLING_RIGHT_STRAP_PATH =
  "M 90 47 L 105 47 Q 107 47 107 49 L 107 55 Q 107 57 105 57 L 89.5 57 Z";

const TOTE_BODY_PATH =
  "M 30 43 L 90 43 Q 92.5 43 92.2 46 L 85.5 101 Q 85 105 81 105 L 39 105 Q 35 105 34.5 101 L 27.8 46 Q 27.5 43 30 43 Z";

const TOTE_HANDLE_BAND_PATH =
  "M 43 43 C 43 15 77 15 77 43 L 72.5 43 C 72.5 20.5 47.5 20.5 47.5 43 Z";

const CROSSBODY_BODY_PATH =
  "M 34 60 L 86 60 Q 88 60 88 62 L 88 94 Q 88 100 82 100 L 38 100 Q 32 100 32 94 L 32 62 Q 32 60 34 60 Z";

const CROSSBODY_STRAP_BAND_PATH =
  "M 32 60 C 32 14 88 14 88 60 L 84.5 60 C 84.5 18.5 35.5 18.5 35.5 60 Z";

const CLUTCH_SILHOUETTE_PATH =
  "M 19 41 L 101 41 Q 104 41 104 44 L 104 77 Q 104 80 101 80 L 19 80 Q 16 80 16 77 L 16 44 Q 16 41 19 41 Z";

const SCARF_SILHOUETTE_PATH =
  "M 42 18 Q 60 15 78 18 C 85 20 86 31 80 41 L 80 92 L 62 92 L 62 102 L 40 102 L 40 41 C 34 31 35 20 42 18 Z";

const TIE_SILHOUETTE_PATH =
  "M 52 17 Q 52.5 15 55 15 L 65 15 Q 67.5 15 68 17 C 67.2 21.5 65.5 25.5 64 29 C 66 47 69 72 71 91 L 60 106 L 49 91 C 51 72 54 47 56 29 C 54.5 25.5 52.8 21.5 52 17 Z";

const POCKET_SQUARE_SILHOUETTE_PATH =
  "M 26 92 L 26 58 L 42.5 27.5 L 58 45.5 L 74.5 31 L 94 58 L 94 92 Q 94 94 92 94 L 28 94 Q 26 94 26 92 Z";

/**
 * Socks render entirely in the user's assigned color — no hardware metal,
 * unlike the watch case/crown and belt buckle. The four sock silhouettes
 * live in their own self-contained module (`./socks`), mirroring the
 * per-category file convention.
 */
type AccessoryType =
  | "belt"
  | "watch"
  | "sunglasses"
  | "bag"
  | "tote"
  | "crossbody"
  | "sling"
  | "clutch"
  | "scarf"
  | "tie"
  | "pocket-square";

export const ACCESSORIES_GEOMETRY: Record<AccessoryType, GarmentGeometry> = {
  belt: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <>
        <path
          d={BELT_STRAP_PATH}
          fill={fill}
          fillOpacity={fillOpacity}
          stroke="none"
        />
        <rect
          x="14.5"
          y="49.5"
          width="15"
          height="21"
          rx="2.5"
          fill={HARDWARE_METAL_HEX}
          stroke="none"
        />
      </>
    ),
    renderOutline: (props: GarmentOutlineProps) => {
      const outline = getOutlineProps(props);
      return (
        <>
          <rect x="14" y="49" width="16" height="22" rx="3" {...outline} />
          <path d={BELT_STRAP_PATH} {...outline} />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      const hardware = { ...detail, stroke: HARDWARE_DETAIL_STROKE };
      return (
        <>
          {/* buckle hardware: fixed ink on metal */}
          <rect x="18" y="53" width="9" height="14" rx="1.5" {...hardware} />
          <path d="M 28 60 L 16 60" {...hardware} />
          {/* strap leather: luminance-aware detail strokes */}
          <rect x="36" y="49.5" width="6" height="17" rx="1.5" {...detail} />
          <path d="M 33 55 L 33 65" {...detail} />
          <circle cx="80" cy="56.3" r="1.2" {...detail} />
          <circle cx="86" cy="57.1" r="1.2" {...detail} />
          <circle cx="92" cy="58.2" r="1.2" {...detail} />
          <circle cx="98" cy="59.5" r="1.2" {...detail} />
        </>
      );
    },
  },
  watch: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <>
        <path
          d={WATCH_SILHOUETTE_PATH}
          fill={fill}
          fillOpacity={fillOpacity}
          stroke="none"
        />
        {/* metal case + crown over the band; r=21.4 tucks under the 1.85px ink outline */}
        <circle
          cx="60"
          cy="60"
          r="21.4"
          fill={HARDWARE_METAL_HEX}
          stroke="none"
        />
        <path
          d={WATCH_CROWN_HARDWARE_PATH}
          fill={HARDWARE_METAL_HEX}
          stroke="none"
        />
      </>
    ),
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={WATCH_SILHOUETTE_PATH} {...getOutlineProps(props)} />
    ),
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      const hardware = { ...detail, stroke: HARDWARE_DETAIL_STROKE };
      return (
        <>
          {/* case hardware: fixed ink on metal */}
          <path d="M 50 40.4 A 22 22 0 0 1 70 40.4" {...hardware} />
          <path d="M 70 79.6 A 22 22 0 0 1 50 79.6" {...hardware} />
          <circle cx="60" cy="60" r="17.5" {...hardware} />
          <path
            d="M 60 44.5 L 60 47.5 M 75.5 60 L 72.5 60 M 60 75.5 L 60 72.5 M 44.5 60 L 47.5 60"
            {...hardware}
          />
          <circle cx="60" cy="60" r="1.4" {...hardware} />
          <path
            d="M 58.9 59.1 L 52.5 53.8 M 61.1 59.1 L 69.5 51.5"
            {...hardware}
          />
          {/* strap fabric: luminance-aware detail strokes */}
          <path d="M 50 23 L 70 23 M 50 27 L 70 27" {...detail} />
          <circle cx="60" cy="92" r="1.1" {...detail} />
          <circle cx="60" cy="98" r="1.1" {...detail} />
        </>
      );
    },
  },
  sunglasses: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <>
        <path
          d={SUNGLASSES_UNIFIED_FILL_PATH}
          fill={fill}
          fillOpacity={fillOpacity}
          stroke="none"
        />
        {/* lenses are smoked glass tinted toward the frame hue, not more frame plastic */}
        <path
          d={SUNGLASSES_LEFT_LENS_PATH}
          fill={getSmokedLensHex(fill)}
          stroke="none"
        />
        <path
          d={SUNGLASSES_RIGHT_LENS_PATH}
          fill={getSmokedLensHex(fill)}
          stroke="none"
        />
      </>
    ),
    renderOutline: (props: GarmentOutlineProps) => {
      const outline = getOutlineProps(props);
      return (
        <>
          <path d={SUNGLASSES_FRONT_PATH} {...outline} />
          <path d={SUNGLASSES_LEFT_TEMPLE_PATH} {...outline} />
          <path d={SUNGLASSES_RIGHT_TEMPLE_PATH} {...outline} />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d={SUNGLASSES_LEFT_LENS_PATH} {...detail} />
          <path d={SUNGLASSES_RIGHT_LENS_PATH} {...detail} />
          <path d="M 18 51.5 L 20 51.5 M 100 51.5 L 102 51.5" {...detail} />
        </>
      );
    },
  },
  bag: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={`${BAG_BODY_PATH} ${BAG_HANDLE_BAND_PATH}`}
        fill={fill}
        fillOpacity={fillOpacity}
        fillRule="evenodd"
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => {
      const outline = getOutlineProps(props);
      return (
        <>
          <path d={BAG_BODY_PATH} {...outline} />
          <path d="M 44 44 C 44 29 76 29 76 44" {...outline} />
          <path d="M 49 44 C 49 34 71 34 71 44" {...outline} />
          <path
            d="M 17 50 L 14 50 Q 13 50 13 52 L 13 54 Q 13 56 14 56 L 17 56"
            {...outline}
          />
          <path
            d="M 103 50 L 106 50 Q 107 50 107 52 L 107 54 Q 107 56 106 56 L 103 56"
            {...outline}
          />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path
            d="M 17.5 47 L 17.5 68 Q 17.5 73 22.5 73 L 97.5 73 Q 102.5 73 102.5 68 L 102.5 47"
            {...detail}
          />
          <path
            d="M 36.5 44.5 L 36.5 66 M 41.5 44.5 L 41.5 66 M 78.5 44.5 L 78.5 66 M 83.5 44.5 L 83.5 66"
            {...detail}
          />
          <rect x="35.5" y="66" width="7" height="9" rx="1.5" {...detail} />
          <rect x="77.5" y="66" width="7" height="9" rx="1.5" {...detail} />
          <path
            d="M 36.5 75 L 36.5 80 Q 39 81.5 41.5 80 L 41.5 75 M 78.5 75 L 78.5 80 Q 81 81.5 83.5 80 L 83.5 75"
            {...detail}
          />
        </>
      );
    },
  },
  tote: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={`${TOTE_BODY_PATH} ${TOTE_HANDLE_BAND_PATH}`}
        fill={fill}
        fillOpacity={fillOpacity}
        fillRule="evenodd"
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => {
      const outline = getOutlineProps(props);
      return (
        <>
          <path d={TOTE_BODY_PATH} {...outline} />
          <path d="M 43 43 C 43 15 77 15 77 43" {...outline} />
          <path d="M 47.5 43 C 47.5 20.5 72.5 20.5 72.5 43" {...outline} />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 28.6 50 L 91.4 50" {...detail} />
          <path
            d="M 43 43 L 43 56 L 47.5 56 L 47.5 43 M 72.5 43 L 72.5 56 L 77 56 L 77 43"
            {...detail}
          />
          <path d="M 35.5 98 L 84.5 98" {...detail} />
        </>
      );
    },
  },
  crossbody: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={`${CROSSBODY_BODY_PATH} ${CROSSBODY_STRAP_BAND_PATH}`}
        fill={fill}
        fillOpacity={fillOpacity}
        fillRule="evenodd"
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => {
      const outline = getOutlineProps(props);
      return (
        <>
          <path d={CROSSBODY_BODY_PATH} {...outline} />
          <path d="M 32 60 C 32 14 88 14 88 60" {...outline} />
          <path d="M 35.5 60 C 35.5 18.5 84.5 18.5 84.5 60" {...outline} />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path
            d="M 32.5 76 Q 33 81 38 81 L 82 81 Q 87 81 87.5 76"
            {...detail}
          />
          <rect x="57.5" y="78" width="5" height="6" rx="1.2" {...detail} />
          <path
            d="M 32.5 63.5 L 35.5 63.5 M 84.5 63.5 L 87.5 63.5"
            {...detail}
          />
          <path d="M 36.2 38 L 39.5 39.2" {...detail} />
        </>
      );
    },
  },
  sling: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={`${SLING_BODY_PATH} ${SLING_LEFT_STRAP_PATH} ${SLING_RIGHT_STRAP_PATH}`}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => {
      const outline = getOutlineProps(props);
      return (
        <>
          <path d={SLING_BODY_PATH} {...outline} />
          <path d={SLING_LEFT_STRAP_PATH} {...outline} />
          <path d={SLING_RIGHT_STRAP_PATH} {...outline} />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 35 44.5 Q 60 43.2 85 44.5" {...detail} />
          <path d="M 31 54 L 89 54" {...detail} />
          <rect x="78" y="52.5" width="4" height="3.5" rx="0.8" {...detail} />
          <path d="M 80 56 L 80 64" {...detail} />
          <path d="M 38 75.5 L 82 75.5" {...detail} />
          <rect x="18" y="46.5" width="5" height="11" rx="1" {...detail} />
          <rect x="94" y="46" width="9" height="12" rx="1.5" {...detail} />
          <path d="M 98.5 46.5 L 98.5 57.5" {...detail} />
        </>
      );
    },
  },
  clutch: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={CLUTCH_SILHOUETTE_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={CLUTCH_SILHOUETTE_PATH} {...getOutlineProps(props)} />
    ),
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path
            d="M 17 42 L 56.5 63.5 Q 60 65.5 63.5 63.5 L 103 42"
            {...detail}
          />
          <circle cx="60" cy="60" r="1.5" {...detail} />
          <path d="M 20 76 L 100 76" {...detail} />
        </>
      );
    },
  },
  scarf: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={SCARF_SILHOUETTE_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={SCARF_SILHOUETTE_PATH} {...getOutlineProps(props)} />
    ),
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 41 34 Q 60 43 79 34" {...detail} />
          <path d="M 62 39 L 62 92" {...detail} />
          <path d="M 40 95 L 62 95" {...detail} />
          <path d="M 62 85 L 80 85" {...detail} />
        </>
      );
    },
  },
  tie: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={TIE_SILHOUETTE_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={TIE_SILHOUETTE_PATH} {...getOutlineProps(props)} />
    ),
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 53.5 18.5 Q 58.5 22.5 63.5 27" {...detail} />
          <path d="M 56 29 Q 60 30.8 64 29" {...detail} />
          <path d="M 60 30.5 L 60 36" {...detail} />
        </>
      );
    },
  },
  "pocket-square": {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={POCKET_SQUARE_SILHOUETTE_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={POCKET_SQUARE_SILHOUETTE_PATH} {...getOutlineProps(props)} />
    ),
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 26.5 58 L 93.5 58" {...detail} />
          <path d="M 58 45.5 L 68.8 58" {...detail} />
          <path d="M 31.4 55.5 L 43.2 33.6 L 62 55.5" {...detail} />
          <path d="M 62.3 46.4 L 73.9 36.2 L 87.9 55.5" {...detail} />
          <path
            d="M 30 62 L 30 89 Q 30 90 31 90 L 89 90 Q 90 90 90 89 L 90 62"
            {...detail}
          />
        </>
      );
    },
  },
};
