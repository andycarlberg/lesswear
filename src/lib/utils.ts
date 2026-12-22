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

/**
 * Resolves `window.localStorage`, or `null` when unavailable (SSR,
 * privacy-blocked). Env-free leaf helper shared by storage and sync settings.
 */
export function getStorage(): Storage | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}
