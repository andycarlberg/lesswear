import type { ReactNode } from "react";

/**
 * Props passed to the silhouette's solid fill layer.
 * Geometry should use `fill={fill}` and `fillOpacity={fillOpacity}` with `stroke="none"`.
 * Fixed hardware fills (watch case/crown, belt buckle) and frame-derived tints
 * (sunglass lenses) render as plain `fill` WITHOUT the `fill-opacity` attribute,
 * so the user-color contract (every `[fill-opacity]` element carries `fill`)
 * stays enforceable. Hardware constants live in accessories.tsx.
 */
export interface GarmentFillProps {
  fill: string;
  fillOpacity: number;
}

/**
 * Props passed to the silhouette's outer contour layer.
 * Geometry must use `fill="none"`, `stroke={stroke}`, `strokeWidth={strokeWidth}`,
 * `strokeLinecap="round"`, `strokeLinejoin="round"`, and forward `strokeDasharray` when provided.
 */
export interface GarmentOutlineProps {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string | undefined;
}

/**
 * Props passed to interior garment details (collars, seams, pockets, laces).
 * Geometry must use `fill="none"`, `stroke={stroke}`, `strokeWidth={strokeWidth}`,
 * `strokeLinecap="round"`, and `strokeLinejoin="round"`.
 * Details on constant hardware regions (watch dial, belt buckle) may swap in a
 * fixed ink-on-metal stroke instead, since their fill never varies with the
 * assigned color and luminance-aware contrast cannot apply to it.
 */
export interface GarmentDetailProps {
  stroke: string;
  strokeWidth: number;
}

/**
 * 3-layer SVG geometry contract for all 34 silhouettes.
 * - Rendered inside a shared `<svg viewBox="0 0 120 120">` wrapper.
 * - All geometry must stay within the safe art frame `x: 12..108`, `y: 12..108`.
 * - Must NOT render `<text>` badges inside SVG geometry (status badges live in HTML).
 */
export interface GarmentGeometry {
  renderFill: (props: GarmentFillProps) => ReactNode;
  renderOutline: (props: GarmentOutlineProps) => ReactNode;
  renderDetail: (props: GarmentDetailProps) => ReactNode;
}
