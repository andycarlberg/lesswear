import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      pb: [{ "pb-safe": [(value: string) => /^\d+$/.test(value)] }],
      "font-size": [{ text: ["2xs"] }],
      tracking: [{ tracking: ["label", "eyebrow"] }],
    },
  },
});

/** Merge Tailwind CSS classes safely without style conflicts. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
