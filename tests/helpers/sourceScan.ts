import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export function collectSourceFiles(
  dir: string,
  fsOps: {
    readdirSync: typeof readdirSync;
    statSync: typeof statSync;
  } = { readdirSync, statSync },
): string[] {
  const entries = fsOps.readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (fsOps.statSync(fullPath).isDirectory()) {
      files.push(...collectSourceFiles(fullPath, fsOps));
    } else if (/\.(?:[cm]?[jt]sx?)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}
