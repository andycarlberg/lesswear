declare module "node:fs" {
  export interface StatsLike {
    isDirectory(): boolean;
  }
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function statSync(path: string): StatsLike;
}

declare module "node:path" {
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
}

declare const process: {
  env: Record<string, string | undefined>;
};
