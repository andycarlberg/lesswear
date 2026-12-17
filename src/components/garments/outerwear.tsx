import type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";

export type OuterwearGarmentType =
  | "hoodie"
  | "sweatshirt"
  | "sweater"
  | "quarter-zip"
  | "cardigan"
  | "overshirt"
  | "blazer"
  | "suit"
  | "jacket"
  | "coat"
  | "trench-coat";

const HOODIE_OUTLINE =
  "M 46 22 Q 44 13.5 60 12.5 Q 76 13.5 74 22 L 84 26 L 104 82 L 93 85.5 L 82 47 L 82 90 L 81 97 L 39 97 L 38 90 L 38 47 L 27 85.5 L 16 82 L 36 26 Z";

const KNIT_TORSO_OUTLINE =
  "M 48 21 Q 60 23.5 72 21 L 84 26 L 104 82 L 93 85.5 L 82 47 L 82 90 L 81 97 L 39 97 L 38 90 L 38 47 L 27 85.5 L 16 82 L 36 26 Z";

const QUARTER_ZIP_OUTLINE =
  "M 49 16.5 Q 60 18 71 16.5 L 73 22 L 84 26 L 104 82 L 93 85.5 L 82 47 L 82 90 L 81 97 L 39 97 L 38 90 L 38 47 L 27 85.5 L 16 82 L 36 26 L 47 22 Z";

const OVERSHIRT_OUTLINE =
  "M 48 18 Q 60 20 72 18 L 85 24 L 104 81 L 93 84.5 L 83 46 L 83 97 L 37 97 L 37 46 L 27 84.5 L 16 81 L 35 24 Z";

const BLAZER_OUTLINE =
  "M 49 17 Q 60 19 71 17 L 86 23 L 103 82 L 92.5 85 L 83 45 Q 81 60 82 70 L 83.5 98 Q 73 100 63 99.5 Q 60.5 98.5 60 92 Q 59.5 98.5 57 99.5 Q 47 100 36.5 98 L 38 70 Q 39 60 37 45 L 27.5 85 L 17 82 L 34 23 Z";

const SUIT_OUTLINE =
  "M 53 13 Q 60 15 67 13 L 79 18 L 88 56 L 80.5 57.5 L 75.5 32 Q 74.5 44 76.5 59 L 74 59.5 L 72 107 L 62 107 L 61.2 65.5 Q 60 64 58.8 65.5 L 58 107 L 48 107 L 46 59.5 L 43.5 59 Q 45.5 44 44.5 32 L 39.5 57.5 L 32 56 L 41 18 Z";

const JACKET_OUTLINE =
  "M 48 18 Q 60 20 72 18 L 85 24 L 104 81 L 92.5 84.5 L 83 46 L 83 89 L 81 97 L 39 97 L 37 89 L 37 46 L 27.5 84.5 L 16 81 L 35 24 Z";

const COAT_OUTLINE =
  "M 49 14 Q 60 16.5 71 14 L 85 20 L 103 74 L 92.5 77 L 83 42 L 86 106 L 34 106 L 37 42 L 27.5 77 L 17 74 L 35 20 Z";

const TRENCH_COAT_OUTLINE =
  "M 49 13 Q 60 15.5 71 13 L 85 19 L 103 71 L 92.5 74 L 82.5 39 L 80.5 54 L 89 107 L 31 107 L 39.5 54 L 37.5 39 L 27.5 74 L 17 71 L 35 19 Z";

function detailStrokeProps({ stroke, strokeWidth }: GarmentDetailProps) {
  return {
    fill: "none" as const,
    stroke,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
}

function createGarmentGeometry(
  outlinePath: string,
  renderDetail: GarmentGeometry["renderDetail"],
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
    renderDetail,
  };
}

function renderArmholes(
  topX: number,
  topY: number,
  midX: number,
  midY: number,
  bottomX: number,
  bottomY: number,
  detail: GarmentDetailProps,
) {
  const attrs = detailStrokeProps(detail);
  const rightTopX = 120 - topX;
  const rightMidX = 120 - midX;
  const rightBottomX = 120 - bottomX;

  return (
    <>
      <path
        d={`M ${topX} ${topY} Q ${midX} ${midY} ${bottomX} ${bottomY}`}
        {...attrs}
      />
      <path
        d={`M ${rightTopX} ${topY} Q ${rightMidX} ${midY} ${rightBottomX} ${bottomY}`}
        {...attrs}
      />
    </>
  );
}

function renderButtons(
  ys: readonly number[],
  radius: number,
  detail: GarmentDetailProps,
) {
  const attrs = detailStrokeProps(detail);
  return ys.map((cy) => (
    <circle key={cy} cx={60} cy={cy} r={radius} {...attrs} />
  ));
}

function renderVerticalTicks(
  xs: readonly number[],
  y1: number,
  y2: number,
  detail: GarmentDetailProps,
) {
  const attrs = detailStrokeProps(detail);
  return xs.map((x) => (
    <line key={x} x1={x} y1={y1} x2={x} y2={y2} {...attrs} />
  ));
}

function renderSegmentedCenterLine(
  startY: number,
  endY: number,
  buttonYs: readonly number[],
  buttonRadius: number,
  detail: GarmentDetailProps,
) {
  const attrs = detailStrokeProps(detail);
  const segments: Array<{ y1: number; y2: number }> = [];
  let cursor = startY;

  for (const cy of buttonYs) {
    const gapStart = cy - buttonRadius;
    if (gapStart > cursor) {
      segments.push({ y1: cursor, y2: gapStart });
    }
    cursor = cy + buttonRadius;
  }

  if (endY > cursor) {
    segments.push({ y1: cursor, y2: endY });
  }

  return segments.map(({ y1, y2 }) => (
    <line key={y1} x1={60} y1={y1} x2={60} y2={y2} {...attrs} />
  ));
}

function renderKnitRibbedCuffs(detail: GarmentDetailProps) {
  const attrs = detailStrokeProps(detail);
  return (
    <>
      <path d="M 18.2 75.5 L 28.9 78.9" {...attrs} />
      <path d="M 21.6 76.6 L 20.1 81.8" {...attrs} />
      <path d="M 25.4 77.8 L 23.9 83" {...attrs} />
      <path d="M 101.8 75.5 L 91.1 78.9" {...attrs} />
      <path d="M 98.4 76.6 L 99.9 81.8" {...attrs} />
      <path d="M 94.6 77.8 L 96.1 83" {...attrs} />
    </>
  );
}

const HOODIE_GEOMETRY = createGarmentGeometry(HOODIE_OUTLINE, (detail) => {
  const attrs = detailStrokeProps(detail);
  return (
    <>
      <path d="M 46 22 Q 60 33 74 22" {...attrs} />
      <path d="M 49 16 Q 60 14.5 71 16" {...attrs} />
      <path d="M 49 16 Q 48 22 60 27.5 Q 72 22 71 16" {...attrs} />
      <line x1={56.5} y1={28.5} x2={56.5} y2={42} {...attrs} />
      <line x1={63.5} y1={28.5} x2={63.5} y2={40} {...attrs} />
      <path
        d="M 45 69 L 75 69 L 79 84 Q 79 86 77 86 L 43 86 Q 41 86 41 84 Z"
        {...attrs}
      />
      {renderArmholes(36, 26, 39, 36, 38, 47, detail)}
      {renderKnitRibbedCuffs(detail)}
      <path d="M 38.5 90 L 81.5 90" {...attrs} />
      {renderVerticalTicks([45, 50, 55, 60, 65, 70, 75], 91.5, 95.5, detail)}
    </>
  );
});

const SWEATSHIRT_GEOMETRY = createGarmentGeometry(
  KNIT_TORSO_OUTLINE,
  (detail) => {
    const attrs = detailStrokeProps(detail);
    return (
      <>
        <path d="M 46.5 22 Q 60 34 73.5 22" {...attrs} />
        <path d="M 49.5 21.5 Q 60 27.5 70.5 21.5" {...attrs} />
        <path d="M 55.5 27.5 L 60 34.5 L 64.5 27.5" {...attrs} />
        {renderArmholes(36, 26, 39, 36, 38, 47, detail)}
        {renderKnitRibbedCuffs(detail)}
        <path d="M 38.5 90 L 81.5 90" {...attrs} />
        {renderVerticalTicks([45, 50, 55, 60, 65, 70, 75], 91.5, 95.5, detail)}
      </>
    );
  },
);

const SWEATER_GEOMETRY = createGarmentGeometry(KNIT_TORSO_OUTLINE, (detail) => {
  const attrs = detailStrokeProps(detail);
  return (
    <>
      <path d="M 46.5 22 Q 60 36 73.5 22" {...attrs} />
      <path d="M 49.5 21.5 Q 60 28 70.5 21.5" {...attrs} />
      <path d="M 54 24.4 L 53.5 26.4" {...attrs} />
      <path d="M 60 25.5 L 60 28.2" {...attrs} />
      <path d="M 66 24.4 L 66.5 26.4" {...attrs} />
      {renderArmholes(36, 26, 39, 36, 38, 47, detail)}
      {renderKnitRibbedCuffs(detail)}
      <path d="M 38.5 90 L 81.5 90" {...attrs} />
      {renderVerticalTicks([45, 50, 55, 60, 65, 70, 75], 91.5, 95.5, detail)}
    </>
  );
});

const QUARTER_ZIP_GEOMETRY = createGarmentGeometry(
  QUARTER_ZIP_OUTLINE,
  (detail) => {
    const attrs = detailStrokeProps(detail);
    return (
      <>
        <path d="M 47 22 Q 60 25.5 73 22" {...attrs} />
        <line x1={60} y1={17.5} x2={60} y2={24.5} {...attrs} />
        <rect x={58.6} y={24.5} width={2.8} height={4.5} rx={0.9} {...attrs} />
        <line x1={60} y1={29} x2={60} y2={44.5} {...attrs} />
        <line x1={58.5} y1={44.5} x2={61.5} y2={44.5} {...attrs} />
        {renderArmholes(36, 26, 39, 36, 38, 47, detail)}
        {renderKnitRibbedCuffs(detail)}
        <path d="M 38.5 90 L 81.5 90" {...attrs} />
        {renderVerticalTicks([45, 50, 55, 60, 65, 70, 75], 91.5, 95.5, detail)}
      </>
    );
  },
);

const CARDIGAN_GEOMETRY = createGarmentGeometry(
  KNIT_TORSO_OUTLINE,
  (detail) => {
    const attrs = detailStrokeProps(detail);
    return (
      <>
        <path d="M 49 21 L 60 43 L 71 21" {...attrs} />
        <path d="M 45 22.5 L 57.5 45 L 57.5 97" {...attrs} />
        <path d="M 75 22.5 L 62.5 45 L 62.5 97" {...attrs} />
        {renderButtons([49, 60, 71, 82, 93], 1.3, detail)}
        <path
          d="M 42 70 L 53 70 L 53 82 Q 53 84 51 84 L 44 84 Q 42 84 42 82 Z"
          {...attrs}
        />
        <path
          d="M 67 70 L 78 70 L 78 82 Q 78 84 76 84 L 69 84 Q 67 84 67 82 Z"
          {...attrs}
        />
        {renderArmholes(36, 26, 39, 36, 38, 47, detail)}
        {renderKnitRibbedCuffs(detail)}
        <path d="M 38.5 90 L 57.5 90" {...attrs} />
        <path d="M 62.5 90 L 81.5 90" {...attrs} />
        {renderVerticalTicks([43, 48, 53, 67, 72, 77], 91.5, 95.5, detail)}
      </>
    );
  },
);

const OVERSHIRT_GEOMETRY = createGarmentGeometry(
  OVERSHIRT_OUTLINE,
  (detail) => {
    const attrs = detailStrokeProps(detail);
    return (
      <>
        <path d="M 48 18 Q 60 23 72 18" {...attrs} />
        <path d="M 48 18 L 43 26 L 56 29 L 60 23" {...attrs} />
        <path d="M 72 18 L 77 26 L 64 29 L 60 23" {...attrs} />
        <line x1={58.2} y1={25.7} x2={58.2} y2={97} {...attrs} />
        <line x1={61.8} y1={25.7} x2={61.8} y2={97} {...attrs} />
        {renderButtons([34, 48, 62, 76, 90], 1.25, detail)}
        <path
          d="M 41 37 L 53 37 L 53 50 Q 53 52 51 52 L 43 52 Q 41 52 41 50 Z"
          {...attrs}
        />
        <path d="M 41 42 L 47 43.5 L 53 42" {...attrs} />
        <path
          d="M 67 37 L 79 37 L 79 50 Q 79 52 77 52 L 69 52 Q 67 52 67 50 Z"
          {...attrs}
        />
        <path d="M 67 42 L 73 43.5 L 79 42" {...attrs} />
        <path d="M 18.2 74.5 L 28.9 78" {...attrs} />
        <path d="M 101.8 74.5 L 91.1 78" {...attrs} />
        {renderArmholes(35, 24, 38, 35, 37, 46, detail)}
      </>
    );
  },
);

const BLAZER_GEOMETRY = createGarmentGeometry(BLAZER_OUTLINE, (detail) => {
  const attrs = detailStrokeProps(detail);
  const buttonYs = [58, 71] as const;

  return (
    <>
      <path d="M 49 17 L 44 22.5 L 47.5 25.5 L 44 28 L 60 54" {...attrs} />
      <path d="M 71 17 L 76 22.5 L 72.5 25.5 L 76 28 L 60 54" {...attrs} />
      <path d="M 49 17 Q 53 34 60 54" {...attrs} />
      <path d="M 71 17 Q 67 34 60 54" {...attrs} />
      {renderSegmentedCenterLine(54, 92, buttonYs, 1.5, detail)}
      {renderButtons(buttonYs, 1.5, detail)}
      <path d="M 69.5 44 L 78.5 42.5 L 78.8 44.7 L 69.8 46.2 Z" {...attrs} />
      <path d="M 41 74 L 53 74 L 53 77.5 L 41 77.5 Z" {...attrs} />
      <path d="M 67 74 L 79 74 L 79 77.5 L 67 77.5 Z" {...attrs} />
      {renderArmholes(34, 23, 38, 34, 37, 45, detail)}
    </>
  );
});

const SUIT_GEOMETRY = createGarmentGeometry(SUIT_OUTLINE, (detail) => {
  const attrs = detailStrokeProps(detail);
  const buttonYs = [41.5, 49.5] as const;

  return (
    <>
      <path d="M 53 13 L 49.5 17.5 L 52 19.5 L 49.5 22 L 60 36.5" {...attrs} />
      <path d="M 67 13 L 70.5 17.5 L 68 19.5 L 70.5 22 L 60 36.5" {...attrs} />
      <path d="M 53 13 Q 56 24.5 60 36.5" {...attrs} />
      <path d="M 67 13 Q 64 24.5 60 36.5" {...attrs} />
      {renderSegmentedCenterLine(36.5, 56.5, buttonYs, 1.15, detail)}
      {renderButtons(buttonYs, 1.15, detail)}
      <path d="M 66.5 28.5 L 73 27.5" {...attrs} />
      <path
        d="M 43.5 59 Q 51 60 57.5 59.5 Q 59.5 59 60 56.5 Q 60.5 59 62.5 59.5 Q 69 60 76.5 59"
        {...attrs}
      />
      {renderArmholes(41, 18, 44.5, 25, 44.5, 32, detail)}
      <line x1={52.8} y1={63} x2={53} y2={103} {...attrs} />
      <line x1={67.2} y1={63} x2={67} y2={103} {...attrs} />
    </>
  );
});

const JACKET_GEOMETRY = createGarmentGeometry(JACKET_OUTLINE, (detail) => {
  const attrs = detailStrokeProps(detail);
  return (
    <>
      <path d="M 48 18 Q 60 22 72 18" {...attrs} />
      <path d="M 48 18 L 43 24.5 L 55.5 26.5 L 60 22" {...attrs} />
      <path d="M 72 18 L 77 24.5 L 64.5 26.5 L 60 22" {...attrs} />
      <line x1={60} y1={22} x2={60} y2={23.5} {...attrs} />
      <rect x={58.6} y={23.5} width={2.8} height={4.5} rx={0.9} {...attrs} />
      <line x1={60} y1={28} x2={60} y2={97} {...attrs} />
      <path d="M 42 78 L 47 65 L 49.5 66 L 44.5 79 Z" {...attrs} />
      <path d="M 78 78 L 73 65 L 70.5 66 L 75.5 79 Z" {...attrs} />
      <path d="M 37.5 89 L 58.8 89" {...attrs} />
      <path d="M 61.2 89 L 82.5 89" {...attrs} />
      {renderVerticalTicks([43, 49, 55, 65, 71, 77], 91, 95, detail)}
      <path d="M 18.2 74.5 L 29.3 78" {...attrs} />
      <path d="M 21.9 75.6 L 20.3 80.8" {...attrs} />
      <path d="M 25.6 76.8 L 24 82" {...attrs} />
      <path d="M 101.8 74.5 L 90.7 78" {...attrs} />
      <path d="M 98.1 75.6 L 99.7 80.8" {...attrs} />
      <path d="M 94.4 76.8 L 96 82" {...attrs} />
      {renderArmholes(35, 24, 38, 35, 37, 46, detail)}
    </>
  );
});

const COAT_GEOMETRY = createGarmentGeometry(COAT_OUTLINE, (detail) => {
  const attrs = detailStrokeProps(detail);
  const buttonYs = [56, 70, 84] as const;

  return (
    <>
      <path d="M 49 14 L 42 20.5 L 46.5 23.5 L 40.5 27.5 L 60 52" {...attrs} />
      <path d="M 71 14 L 78 20.5 L 73.5 23.5 L 79.5 27.5 L 60 52" {...attrs} />
      <path d="M 49 14 Q 53 32 60 52" {...attrs} />
      <path d="M 71 14 Q 67 32 60 52" {...attrs} />
      {renderSegmentedCenterLine(52, 106, buttonYs, 1.5, detail)}
      {renderButtons(buttonYs, 1.5, detail)}
      <path d="M 41 83 L 46.5 70 L 49 71 L 43.5 84 Z" {...attrs} />
      <path d="M 79 83 L 73.5 70 L 71 71 L 76.5 84 Z" {...attrs} />
      <path d="M 19 68 L 29.2 71" {...attrs} />
      <path d="M 101 68 L 90.8 71" {...attrs} />
      {renderArmholes(35, 20, 38, 31, 37, 42, detail)}
    </>
  );
});

const TRENCH_COAT_GEOMETRY = createGarmentGeometry(
  TRENCH_COAT_OUTLINE,
  (detail) => {
    const attrs = detailStrokeProps(detail);
    const buttonYs = [45.5, 65, 76.5] as const;

    return (
      <>
        <path d="M 49 13 L 42 19 L 46 22 L 41 25.5 L 60 40.5" {...attrs} />
        <path d="M 71 13 L 78 19 L 74 22 L 79 25.5 L 60 40.5" {...attrs} />
        <path d="M 49 13 Q 53 26 60 40.5" {...attrs} />
        <path d="M 71 13 Q 67 26 60 40.5" {...attrs} />
        <path d="M 36.5 19.5 L 43 22" {...attrs} />
        <path d="M 83.5 19.5 L 77 22" {...attrs} />
        <path d="M 77.5 25 L 82.5 36.5 Q 74.5 39.5 67.5 34.5" {...attrs} />
        <path d="M 60 40.5 L 67 43.5 L 67 52" {...attrs} />
        <path d="M 67 57 L 67 107" {...attrs} />
        {buttonYs.map((cy) => (
          <circle key={`l-${cy}`} cx={55.5} cy={cy} r={1.3} {...attrs} />
        ))}
        {buttonYs.map((cy) => (
          <circle key={`r-${cy}`} cx={64.5} cy={cy} r={1.3} {...attrs} />
        ))}
        <path d="M 39.2 52 L 80.8 52" {...attrs} />
        <path d="M 39 57 L 81 57" {...attrs} />
        <rect x={57} y={51.5} width={6} height={6} rx={1} {...attrs} />
        <line x1={60} y1={51.5} x2={60} y2={57.5} {...attrs} />
        <path d="M 47.5 57 L 45.5 67.5 L 49 68.5 L 51 57" {...attrs} />
        <path d="M 39.5 83 L 44.5 71 L 47 72 L 42 84 Z" {...attrs} />
        <path d="M 80.5 83 L 75.5 71 L 73 72 L 78 84 Z" {...attrs} />
        <path d="M 18.8 65 L 29.2 68" {...attrs} />
        <path d="M 101.2 65 L 90.8 68" {...attrs} />
        {renderArmholes(35, 19, 38, 29, 37.5, 39, detail)}
      </>
    );
  },
);

export const OUTERWEAR_GEOMETRY: Record<OuterwearGarmentType, GarmentGeometry> =
  {
    hoodie: HOODIE_GEOMETRY,
    sweatshirt: SWEATSHIRT_GEOMETRY,
    sweater: SWEATER_GEOMETRY,
    "quarter-zip": QUARTER_ZIP_GEOMETRY,
    cardigan: CARDIGAN_GEOMETRY,
    overshirt: OVERSHIRT_GEOMETRY,
    blazer: BLAZER_GEOMETRY,
    suit: SUIT_GEOMETRY,
    jacket: JACKET_GEOMETRY,
    coat: COAT_GEOMETRY,
    "trench-coat": TRENCH_COAT_GEOMETRY,
  };
