import type { ReactNode } from "react";
import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

type BaseTopType =
  | "crewneck-tee"
  | "long-sleeve-tee"
  | "henley"
  | "ocbd"
  | "dress-shirt"
  | "flannel"
  | "short-sleeve-shirt"
  | "polo";

const SHORT_SLEEVE_TEE_PATH =
  "M 49 20 Q 60 27 71 20 L 84 24 L 104 42 L 96 51 L 84 45 L 84 100 L 36 100 L 36 45 L 24 51 L 16 42 L 36 24 Z";

const LONG_SLEEVE_KNIT_PATH =
  "M 49 20 Q 60 27 71 20 L 83 24 L 104 86 L 95 89 L 83 47 L 83 100 L 37 100 L 37 47 L 25 89 L 16 86 L 37 24 Z";

const LONG_SLEEVE_WOVEN_PATH =
  "M 50 18 Q 60 20 70 18 L 72 21 L 84 25 L 104 86 L 95 89 L 84 47 L 84 98 Q 60 104 36 98 L 36 47 L 25 89 L 16 86 L 36 25 L 48 21 Z";

const SHORT_SLEEVE_COLLARED_PATH =
  "M 50 18 Q 60 20 70 18 L 72 21 L 84 24 L 104 42 L 96 51 L 84 45 L 84 99 L 36 99 L 36 45 L 24 51 L 16 42 L 36 24 L 48 21 Z";

function createTopGeometry(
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

function detailGroup(
  { stroke, strokeWidth }: GarmentDetailProps,
  children: ReactNode,
): ReactNode {
  return (
    <g
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </g>
  );
}

function renderButtons(ys: readonly number[], cx = 60, r = 1): ReactNode {
  return ys.map((cy) => <circle key={cy} cx={cx} cy={cy} r={r} />);
}

function renderShortSleeveHemSeams(): ReactNode {
  return (
    <>
      <path d="M 18 44 L 25 50" />
      <path d="M 102 44 L 95 50" />
    </>
  );
}

function renderLongSleeveCuffs(inset: "knit" | "woven"): ReactNode {
  const path =
    inset === "knit"
      ? "M 18 81 L 26 84 M 102 81 L 94 84"
      : "M 18 80 L 27 83 M 102 80 L 93 83";
  return <path d={path} />;
}

export const BASE_TOPS_GEOMETRY: Record<BaseTopType, GarmentGeometry> = {
  "crewneck-tee": createTopGeometry(SHORT_SLEEVE_TEE_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 47 21 Q 60 32 73 21" />
        {renderShortSleeveHemSeams()}
        <path d="M 36 96 L 84 96" />
      </>,
    ),
  ),

  "long-sleeve-tee": createTopGeometry(LONG_SLEEVE_KNIT_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 47 21 Q 60 31 73 21" />
        {renderLongSleeveCuffs("knit")}
        <path d="M 37 96 L 83 96" />
      </>,
    ),
  ),

  henley: createTopGeometry(LONG_SLEEVE_KNIT_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 47 21 Q 60 31 73 21" />
        <path d="M 58 26 L 58 49 L 62 49 L 62 26" />
        {renderButtons([32, 38, 44], 60, 1)}
        {renderLongSleeveCuffs("knit")}
        <path d="M 37 96 L 83 96" />
      </>,
    ),
  ),

  ocbd: createTopGeometry(LONG_SLEEVE_WOVEN_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 50 19 Q 60 22 70 19" />
        <path d="M 50 19 L 52 31 L 60 24 L 68 31 L 70 19" />
        <circle cx={52.5} cy={28} r={0.75} />
        <circle cx={67.5} cy={28} r={0.75} />
        <path d="M 58.5 25 L 58.5 100 M 61.5 25 L 61.5 100" />
        {renderButtons([34, 48, 62, 76, 90], 60, 1)}
        <path d="M 67 38 L 77 38 L 77 48 L 72 51 L 67 48 Z" />
        <path d="M 67 41 L 77 41" />
        {renderLongSleeveCuffs("woven")}
      </>,
    ),
  ),

  "dress-shirt": createTopGeometry(LONG_SLEEVE_WOVEN_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 50 19 Q 60 22 70 19" />
        <path d="M 50 19 L 44 27 L 60 24 L 76 27 L 70 19" />
        <path d="M 58.5 24 L 58.5 100 M 61.5 24 L 61.5 100" />
        {renderButtons([34, 48, 62, 76, 90], 60, 0.8)}
        <path d="M 18.5 78.5 L 27 81.5 M 101.5 78.5 L 93 81.5" />
        <circle cx={20.5} cy={83.5} r={0.75} />
        <circle cx={99.5} cy={83.5} r={0.75} />
      </>,
    ),
  ),

  flannel: createTopGeometry(LONG_SLEEVE_WOVEN_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 50 19 Q 60 22 70 19" />
        <path d="M 50 19 L 45 28 L 60 24 L 75 28 L 70 19" />
        <path d="M 58.5 24 L 58.5 100 M 61.5 24 L 61.5 100" />
        {renderButtons([33, 48, 63, 78, 92], 60, 1)}
        <path d="M 42 37 L 53 37 L 53 49 L 47.5 51 L 42 49 Z" />
        <path d="M 42 37 L 47.5 43 L 53 37" />
        <circle cx={47.5} cy={40} r={0.85} />
        <path d="M 67 37 L 78 37 L 78 49 L 72.5 51 L 67 49 Z" />
        <path d="M 67 37 L 72.5 43 L 78 37" />
        <circle cx={72.5} cy={40} r={0.85} />
        {renderLongSleeveCuffs("woven")}
      </>,
    ),
  ),

  "short-sleeve-shirt": createTopGeometry(SHORT_SLEEVE_COLLARED_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 50 19 Q 60 23 70 19" />
        <path d="M 50 19 L 45 27 L 54 29 L 60 32 L 66 29 L 75 27 L 70 19" />
        <path d="M 58.5 32 L 58.5 99 M 61.5 32 L 61.5 99" />
        {renderButtons([40, 56, 72, 88], 60, 1)}
        <path d="M 67 40 L 77 40 L 77 51 L 67 51 Z" />
        <path d="M 67 43 L 77 43" />
        {renderShortSleeveHemSeams()}
      </>,
    ),
  ),

  polo: createTopGeometry(SHORT_SLEEVE_COLLARED_PATH, (props) =>
    detailGroup(
      props,
      <>
        <path d="M 50 19 Q 60 22 70 19" />
        <path d="M 50 19 L 47 28 L 58 26 M 70 19 L 73 28 L 62 26" />
        <path d="M 58 26 L 58 46 L 62 46 L 62 26" />
        {renderButtons([32, 40], 60, 1)}
        {renderShortSleeveHemSeams()}
        <path d="M 36 95 L 84 95" />
      </>,
    ),
  ),
};
