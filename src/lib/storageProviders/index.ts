import { createGoogleDriveProvider } from "@/lib/storageProviders/googleDrive";
import type { StorageProvider, StorageProviderId } from "@/types/storage";

/**
 * Registry of opt-in BYO remote storage providers. Providers are reachable
 * only through this module and the `useStorageSync` seam — never imported
 * directly by views or other lib modules (enforced in tests/invariants.repo.test.ts).
 */
export const STORAGE_PROVIDERS: readonly StorageProvider[] = [
  createGoogleDriveProvider(),
];

export function getStorageProvider(
  id: StorageProviderId,
): StorageProvider | null {
  return STORAGE_PROVIDERS.find((provider) => provider.id === id) ?? null;
}
