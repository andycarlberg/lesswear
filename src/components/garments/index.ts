import type { GarmentType } from "@/types/wardrobe";
import { ACCESSORIES_GEOMETRY } from "./accessories";
import { BASE_TOPS_GEOMETRY } from "./baseTops";
import { BOTTOMS_GEOMETRY } from "./bottoms";
import { DRESSES_GEOMETRY } from "./dresses";
import { OUTERWEAR_GEOMETRY } from "./outerwear";
import { SHOES_GEOMETRY } from "./shoes";
import { SOCKS_GEOMETRY } from "./socks";
import type { GarmentGeometry } from "./types";

export const GARMENT_GEOMETRY: Record<GarmentType, GarmentGeometry> = {
  ...BOTTOMS_GEOMETRY,
  ...DRESSES_GEOMETRY,
  ...SHOES_GEOMETRY,
  ...BASE_TOPS_GEOMETRY,
  ...OUTERWEAR_GEOMETRY,
  ...ACCESSORIES_GEOMETRY,
  ...SOCKS_GEOMETRY,
};

export type {
  GarmentDetailProps,
  GarmentFillProps,
  GarmentGeometry,
  GarmentOutlineProps,
} from "./types";
