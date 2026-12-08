import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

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

const SUNGLASSES_FRONT_PATH =
  "M 16 49 Q 16 47 20 47 L 52 47 Q 60 46 68 47 L 100 47 Q 104 47 104 49 L 104 54 Q 104 56 102 57 L 100 71 Q 98 78 90 78 L 76 78 Q 68 78 66 68 L 66 59 Q 64 56 64 54.5 A 4 3.2 0 0 0 56 54.5 Q 56 56 54 59 L 54 68 Q 52 78 44 78 L 30 78 Q 22 78 20 71 L 18 57 Q 16 56 16 54 Z";

const SUNGLASSES_LEFT_TEMPLE_PATH =
  "M 19 47 L 29 36 Q 31.5 33.5 34.5 35 L 36.5 36.5 Q 37.5 37.5 35.5 39 L 32 37.5 L 23.5 47";

const SUNGLASSES_RIGHT_TEMPLE_PATH =
  "M 101 47 L 91 36 Q 88.5 33.5 85.5 35 L 83.5 36.5 Q 82.5 37.5 84.5 39 L 88 37.5 L 96.5 47";

const SUNGLASSES_UNIFIED_FILL_PATH =
  "M 16 49 Q 16 47 19 47 L 29 36 Q 31.5 33.5 34.5 35 L 36.5 36.5 Q 37.5 37.5 35.5 39 L 32 37.5 L 23.5 47 L 52 47 Q 60 46 68 47 L 96.5 47 L 88 37.5 L 84.5 39 Q 82.5 37.5 83.5 36.5 L 85.5 35 Q 88.5 33.5 91 36 L 101 47 Q 104 47 104 49 L 104 54 Q 104 56 102 57 L 100 71 Q 98 78 90 78 L 76 78 Q 68 78 66 68 L 66 59 Q 64 56 64 54.5 A 4 3.2 0 0 0 56 54.5 Q 56 56 54 59 L 54 68 Q 52 78 44 78 L 30 78 Q 22 78 20 71 L 18 57 Q 16 56 16 54 Z";

const BAG_BODY_PATH =
  "M 26 42 L 94 42 Q 97 42 97.3 45 L 100 92 Q 100 98 94 98 L 26 98 Q 20 98 20 92 L 22.7 45 Q 23 42 26 42 Z";

const BAG_HANDLE_BAND_PATH =
  "M 39 42 C 39 17 81 17 81 42 L 76 42 C 76 23 44 23 44 42 Z";

const TIE_SILHOUETTE_PATH =
  "M 52 17 Q 52.5 15 55 15 L 65 15 Q 67.5 15 68 17 C 67.2 21.5 65.5 25.5 64 29 C 66 47 69 72 71 91 L 60 106 L 49 91 C 51 72 54 47 56 29 C 54.5 25.5 52.8 21.5 52 17 Z";

const POCKET_SQUARE_SILHOUETTE_PATH =
  "M 26 92 L 26 58 L 42.5 27.5 L 58 45.5 L 74.5 31 L 94 58 L 94 92 Q 94 94 92 94 L 28 94 Q 26 94 26 92 Z";

export const ACCESSORIES_GEOMETRY: Record<
  "belt" | "watch" | "sunglasses" | "bag" | "tie" | "pocket-square",
  GarmentGeometry
> = {
  belt: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={BELT_STRAP_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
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
      return (
        <>
          <rect x="18" y="53" width="9" height="14" rx="1.5" {...detail} />
          <path d="M 28 60 L 16 60" {...detail} />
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
      <path
        d={WATCH_SILHOUETTE_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
    ),
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={WATCH_SILHOUETTE_PATH} {...getOutlineProps(props)} />
    ),
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 50 40.4 A 22 22 0 0 1 70 40.4" {...detail} />
          <path d="M 70 79.6 A 22 22 0 0 1 50 79.6" {...detail} />
          <circle cx="60" cy="60" r="17.5" {...detail} />
          <path
            d="M 60 44.5 L 60 47.5 M 75.5 60 L 72.5 60 M 60 75.5 L 60 72.5 M 44.5 60 L 47.5 60"
            {...detail}
          />
          <circle cx="60" cy="60" r="1.4" {...detail} />
          <path
            d="M 58.9 59.1 L 52.5 53.8 M 61.1 59.1 L 69.5 51.5"
            {...detail}
          />
          <path d="M 50 23 L 70 23 M 50 27 L 70 27" {...detail} />
          <circle cx="60" cy="92" r="1.1" {...detail} />
          <circle cx="60" cy="98" r="1.1" {...detail} />
        </>
      );
    },
  },
  sunglasses: {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={SUNGLASSES_UNIFIED_FILL_PATH}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke="none"
      />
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
          <path
            d="M 21 53 Q 21 50.5 24 50.5 L 48 50.5 Q 51 50.5 51 53.5 L 50 67 Q 49 74 42 74 L 30 74 Q 24 74 22.5 67 Z"
            {...detail}
          />
          <path
            d="M 99 53 Q 99 50.5 96 50.5 L 72 50.5 Q 69 50.5 69 53.5 L 70 67 Q 71 74 78 74 L 90 74 Q 96 74 97.5 67 Z"
            {...detail}
          />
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
          <path d="M 39 42 C 39 17 81 17 81 42" {...outline} />
          <path d="M 44 42 C 44 23 76 23 76 42" {...outline} />
        </>
      );
    },
    renderDetail: (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 23.5 49 L 96.5 49" {...detail} />
          <path
            d="M 39 42 L 39 54 L 44 54 L 44 42 M 76 42 L 76 54 L 81 54 L 81 42"
            {...detail}
          />
          <rect x="36" y="59" width="48" height="25" rx="3" {...detail} />
          <rect x="57" y="56.5" width="6" height="5" rx="1" {...detail} />
          <path
            d="M 22.3 50 L 18.5 50 Q 17 50 17 52 L 17 54 Q 17 56 18.5 56 L 22 56"
            {...detail}
          />
          <path
            d="M 97.7 50 L 101.5 50 Q 103 50 103 52 L 103 54 Q 103 56 101.5 56 L 98 56"
            {...detail}
          />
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
