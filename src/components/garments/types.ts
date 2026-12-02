import type { ReactNode } from "react";

/**
 * Props passed to the silhouette's solid fill layer.
 * Geometry should use `fill={fill}` and `fillOpacity={fillOpacity}` with `stroke="none"`.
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
 */
export interface GarmentDetailProps {
  stroke: string;
  strokeWidth: number;
}

/**
 * 3-layer SVG geometry contract for all 29 silhouettes.
 * - Rendered inside a shared `<svg viewBox="0 0 120 120">` wrapper.
 * - All geometry must stay within the safe art frame `x: 12..108`, `y: 12..108`.
 * - Must NOT render `<text>` badges inside SVG geometry (status badges live in HTML).
 */
export interface GarmentGeometry {
  renderFill: (props: GarmentFillProps) => ReactNode;
  renderOutline: (props: GarmentOutlineProps) => ReactNode;
  renderDetail: (props: GarmentDetailProps) => ReactNode;
}
