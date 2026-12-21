import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

/**
 * Socks render entirely in the user's assigned color — no hardware metal,
 * unlike the watch case/crown and belt buckle. Each sock group is one
 * homogeneous stack of pairs (issue #109), so the five silhouettes
 * differentiate by shaft height and knit weight at 64px card size.
 */
export type SocksGarmentType =
  | "dress-socks"
  | "casual-dress-socks"
  | "crew-socks"
  | "boot-socks"
  | "no-show-socks";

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

function createSockGeometry(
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
    renderOutline: (props: GarmentOutlineProps) => (
      <path d={silhouettePath} {...getOutlineProps(props)} />
    ),
    renderDetail,
  };
}

/**
 * Fine-gauge over-the-calf dress sock: tallest, sleekest shaft at a
 * relaxed obtuse ankle angle.
 */
const DRESS_SOCKS_SILHOUETTE =
  "M 26.6 23.3 Q 26 20.7 28.6 20.2 L 44.8 17.1 Q 47.4 16.6 47.9 19.2 L 56.3 67.7 C 58.1 76.8 62 75.6 69.1 77.8 L 83.9 82.3 C 91.7 84.7 95.3 90.6 92.7 95.9 C 91.9 101.6 85.7 104.5 77.9 102.2 L 45.1 92.2 C 42.6 91.4 38.4 90.1 37.4 81.6 C 38.5 85.7 37.7 87.6 37.1 72.4 Z";

/**
 * Mid-calf casual dress sock (issue #125 rename): the slim, classic
 * ribbed-cuff shaft that reads as the thin-weave, trouser-matched stack
 * at 64px card size.
 */
const CASUAL_DRESS_SOCKS_SILHOUETTE =
  "M 23.5 27.3 Q 23.1 24.4 25.9 23.9 L 47.3 20.1 Q 50.2 19.6 50.7 22.6 L 55.8 58.3 C 57.6 68.4 62.5 67.7 70.1 70 L 86.1 75 C 94.8 77.6 98.5 84.5 95.5 91 C 94.4 98.2 87.4 101.8 78.6 99.1 L 41.3 87.6 C 38.6 86.8 33.2 85.1 32 75 C 33 79.4 31.4 80.6 31.1 63.8 Z";

/** Mid-heavy wool boot sock: chunkier shaft with thick double-banded wool cuff. */
const BOOT_SOCKS_SILHOUETTE =
  "M 23.1 24.3 Q 22.6 21.5 25.4 21 L 48 17.1 Q 50.7 16.5 51.3 19.4 L 57.3 61.5 C 59 71 63.9 70.8 71.2 73 L 87.2 78 C 95.4 80.5 98.8 87.4 95.9 93.9 C 94.6 100.9 88 104.8 79.8 102.2 L 42.5 90.9 C 39.9 90.1 34.2 88.4 33 78 C 34 82.2 32.2 82.9 32 67 Z";

/** Below-ankle no-show sock: deep scooped elastic rim with knit ribbing ticks and relaxed tilt. */
const NO_SHOW_SOCKS_SILHOUETTE =
  "M 29.6 39.4 C 30.7 35.2 34.4 33.9 38.3 36 C 45.1 39.9 46.7 51.5 62.4 55.3 C 76 58.8 85.8 55.7 93.7 64.3 C 99 70.1 99.4 76.9 95 81.3 C 90.5 85.7 81.7 85.7 72.1 83.5 L 35.5 74.3 C 25 71.7 20.2 63.8 22.6 54.4 C 24.1 48.1 27.6 43.3 29.6 39.4 Z";

/**
 * Cushioned crew sock (issue #125 rename): a shorter, chunkier shaft
 * with a clean body, soft double-band cuff, and vertical calf ribs so
 * it reads as cozy everyday housewear at 64px card size.
 */
const CREW_SOCKS_SILHOUETTE =
  "M 23.2 33.4 Q 22.6 30.4 25.6 29.8 L 49.2 25.6 Q 52.2 25.1 52.8 28.1 L 57.6 58.6 C 59.4 67.6 64 67.4 71.2 69.8 L 86.8 74.8 C 95.2 77.5 98.4 84.4 95.3 90.9 C 93.8 97.6 86.8 101.2 78.2 98.5 L 41.8 87.2 C 38.8 86.3 33.4 84.6 32.2 74.8 C 33.2 79 31.6 79.8 31.2 64.2 Z";

export const SOCKS_GEOMETRY: Record<SocksGarmentType, GarmentGeometry> = {
  "dress-socks": createSockGeometry(
    DRESS_SOCKS_SILHOUETTE,
    (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 27.6 28.8 L 48.9 24.7" {...detail} />
          <path d="M 32.8 22.2 L 33.4 25.4" {...detail} />
          <path d="M 34.8 32.2 L 42.1 68.3" {...detail} />
          <path d="M 37.2 21.2 L 37.9 24.5" {...detail} />
          <path d="M 39.2 31.4 L 46.3 67.4" {...detail} />
          <path d="M 41.7 20.4 L 42.3 23.6" {...detail} />
          <path d="M 43.7 30.5 L 50.3 66.6" {...detail} />
          <path d="M 38.3 74.8 Q 61.1 84.5 53.2 94.1" {...detail} />
          <path d="M 80.7 82 Q 72.4 89.6 75.1 100.6" {...detail} />
        </>
      );
    },
  ),
  "casual-dress-socks": createSockGeometry(
    CASUAL_DRESS_SOCKS_SILHOUETTE,
    (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 25.1 36.3 L 52.2 31.4" {...detail} />
          <path d="M 30.6 26.3 L 31.7 32.4" {...detail} />
          <path d="M 37.2 25.1 L 38.2 31.2" {...detail} />
          <path d="M 43.7 24 L 44.8 29.9" {...detail} />
          <path d="M 32.4 66.5 Q 59.2 78.2 50.3 89.8" {...detail} />
          <path d="M 82.7 74.5 Q 73 84.2 75.5 97.5" {...detail} />
        </>
      );
    },
  ),
  "crew-socks": createSockGeometry(
    CREW_SOCKS_SILHOUETTE,
    (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          {/* Soft double-band cuff */}
          <path d="M 24.8 39.2 L 53.6 34.2" {...detail} />
          <path d="M 26.2 45.4 L 54.6 40.4" {...detail} />
          {/* Three evenly spaced vertical calf ribs parallel to the shaft */}
          <path d="M 33.4 48.2 L 36.1 65.2" {...detail} />
          <path d="M 40.4 47.0 L 43.1 64.0" {...detail} />
          <path d="M 47.4 45.8 L 50.1 62.8" {...detail} />
          {/* Heel and toe caps anchored inside the silhouette */}
          <path d="M 32.6 67.2 Q 58.6 78.4 49.8 89.6" {...detail} />
          <path d="M 83.2 74.1 Q 73.6 83.8 76 97.2" {...detail} />
        </>
      );
    },
  ),
  "boot-socks": createSockGeometry(
    BOOT_SOCKS_SILHOUETTE,
    (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path d="M 25.2 35.9 L 53.3 30.9" {...detail} />
          <path d="M 23.9 28.8 L 52 23.8" {...detail} />
          <path d="M 30.2 23 L 30.5 25.4" {...detail} />
          <path d="M 37.2 21.8 L 37.5 24.1" {...detail} />
          <path d="M 44.2 20.5 L 44.6 22.9" {...detail} />
          <path d="M 33.4 39.9 L 37 60.1" {...detail} />
          <path d="M 40.1 38.7 L 43.7 58.9" {...detail} />
          <path d="M 46.8 37.5 L 50.4 57.7" {...detail} />
          <path d="M 33.1 69.6 Q 59.6 81.1 50.9 92.9" {...detail} />
          <path d="M 83.9 77.5 Q 74.6 87.5 76.9 100.7" {...detail} />
        </>
      );
    },
  ),
  "no-show-socks": createSockGeometry(
    NO_SHOW_SOCKS_SILHOUETTE,
    (props: GarmentDetailProps) => {
      const detail = getDetailProps(props);
      return (
        <>
          <path
            d="M 29.6 41.1 C 36.2 40.6 39 54.3 61.3 59.8 C 74 62.9 84.2 60.5 92.2 68.3"
            {...detail}
          />
          <path d="M 38.3 38.3 L 36.1 42.4" {...detail} />
          <path d="M 42.6 43.2 L 39.6 46.8" {...detail} />
          <path d="M 47.3 49.4 L 44.5 52.5" {...detail} />
          <path
            d="M 23.8 53 C 32.9 55.2 38 62.1 35.9 69.9 C 35.6 71.7 34.5 72.8 33.4 73.1"
            {...detail}
          />
          <path d="M 80.8 63.2 C 77.6 68.3 75.7 76.3 77.9 84" {...detail} />
        </>
      );
    },
  ),
};
