import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

type ShoeType = "sneakers" | "boots" | "loafers" | "dress-shoes" | "oxfords";

function createShoeGeometry(
  silhouettePath: string,
  renderDetail: GarmentGeometry["renderDetail"],
): GarmentGeometry {
  return {
    renderFill: ({ fill, fillOpacity }: GarmentFillProps) => (
      <path
        d={silhouettePath}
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
        d={silhouettePath}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={strokeDasharray}
      />
    ),
    renderDetail,
  };
}

const SNEAKERS_SILHOUETTE =
  "M 21 44 C 18 52 18 66 20 75 Q 21 78 25 78 L 96 78 Q 102 78 102 71 C 102 63 94 59 82 57 L 55 46 Q 51 44 48 47 C 42 54 30 53 24 45 Q 22 43 21 44 Z";

const BOOTS_SILHOUETTE =
  "M 49 31 L 26 30 L 24 25 Q 22 24 21 26 L 22 32 C 21 48 19 64 20 77 L 20 86 L 41 86 L 43 83 L 53 83 L 55 86 L 94 86 Q 100 86 100 78 C 100 70 91 65 76 63 C 60 60 53 52 51 34 Q 51 31 49 31 Z";

const LOAFERS_SILHOUETTE =
  "M 22 47 C 19 56 19 66 20 75 L 20 78 L 39 78 L 41 74 L 56 74 L 58 76 L 93 76 Q 100 76 100 70 C 100 63 91 59 77 57 C 66 55 58 49 51 47 Q 48 46 45 49 C 39 56 29 55 24 47 Q 23 46 22 47 Z";

const DRESS_SHOES_SILHOUETTE =
  "M 21 46 C 18 55 18 66 19 75 L 19 78 L 37 78 L 39 73 C 46 73 52 74 58 75 L 95 75 Q 102 75 102 70 C 102 64 91 60 75 58 L 52 46 Q 49 45 47 48 C 40 55 29 55 23 46 Q 22 45 21 46 Z";

const OXFORDS_SILHOUETTE =
  "M 22 47 C 19 56 19 65 20 74 L 20 77 L 38 77 L 39.5 73.5 C 46 73.5 52 74 58 74.5 L 96 74.5 Q 102 74.5 102 70.5 C 102 66 93 61.5 78 58.5 L 53 46.5 Q 50 45.5 48 48 C 41 55 30 55 24 47.5 Q 23 46 22 47 Z";

export const SHOES_GEOMETRY: Record<ShoeType, GarmentGeometry> = {
  sneakers: createShoeGeometry(
    SNEAKERS_SILHOUETTE,
    ({ stroke, strokeWidth }: GarmentDetailProps) => (
      <>
        <path
          d="M 19 71 L 101 71"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 82 57 C 81 63 83 68 86 71"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 23 48 C 30 56 42 56 48 50"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="56"
          y1="50"
          x2="59"
          y2="47.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="62"
          y1="52.5"
          x2="65"
          y2="50"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="68"
          y1="55"
          x2="71"
          y2="52.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  ),
  boots: createShoeGeometry(
    BOOTS_SILHOUETTE,
    ({ stroke, strokeWidth }: GarmentDetailProps) => (
      <>
        <path
          d="M 22 31 L 26 30"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 31 31 L 31 53 C 31 60 42 60 42 53 L 42 31"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 20 78 L 99 78"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="42"
          y1="78"
          x2="42"
          y2="84"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="64"
          y1="83"
          x2="64"
          y2="86"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="74"
          y1="83"
          x2="74"
          y2="86"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="84"
          y1="83"
          x2="84"
          y2="86"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  ),
  loafers: createShoeGeometry(
    LOAFERS_SILHOUETTE,
    ({ stroke, strokeWidth }: GarmentDetailProps) => (
      <>
        <path
          d="M 20 72 L 99 72"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="40"
          y1="72"
          x2="40"
          y2="77"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 59 55 C 69 57 81 60 88 64 C 91 66 90 68 86 68"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 48 49 C 51 54 52 59 53 63 L 59 63 C 58 59 57 54 54 49"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="54"
          y1="54"
          x2="56"
          y2="57"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  ),
  "dress-shoes": createShoeGeometry(
    DRESS_SHOES_SILHOUETTE,
    ({ stroke, strokeWidth }: GarmentDetailProps) => (
      <>
        <path
          d="M 19 71 L 101 71"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="38"
          y1="71"
          x2="38"
          y2="77"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 51 50 C 52 58 49 65 44 71"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="54"
          y1="50"
          x2="57"
          y2="48"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="59"
          y1="52.5"
          x2="62"
          y2="50.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="64"
          y1="55"
          x2="67"
          y2="53"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  ),
  oxfords: createShoeGeometry(
    OXFORDS_SILHOUETTE,
    ({ stroke, strokeWidth }: GarmentDetailProps) => (
      <>
        <path
          d="M 20 71.5 L 101 71.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="38"
          y1="71.5"
          x2="38"
          y2="76.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 23.5 50 C 30 57 41.5 57 48.5 50.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 48.5 50.5 L 69.5 59.3 Q 71.5 59.5 72.5 55.8"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 66.5 58 C 61 63 56.5 67.5 52 71.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="54.5"
          y1="49"
          x2="58.5"
          y2="49"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="59.5"
          y1="51.5"
          x2="63.5"
          y2="51.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="64.5"
          y1="54"
          x2="68.5"
          y2="54"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="84.5"
          y1="60.3"
          x2="85.5"
          y2="71.5"
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ),
  ),
};
