import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin, ViteDevServer } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { configDefaults, defineConfig } from "vitest/config";

const DEV_STATIC_PAGE_REWRITES: Record<string, string> = {
  "/about": resolve("public/about.html"),
  "/about.html": resolve("public/about.html"),
  "/privacy": resolve("legal/privacy.html"),
  "/privacy.html": resolve("legal/privacy.html"),
};

function attachStaticPageMiddleware(
  middlewares: ViteDevServer["middlewares"],
  pagesByPath: Record<string, string>,
) {
  middlewares.use((req, res, next) => {
    const rawUrl = (req as { url?: string }).url ?? "/";
    const pathname = rawUrl.split("?")[0] ?? "/";
    const filePath = pagesByPath[pathname];
    if (!filePath || !existsSync(filePath)) {
      next();
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(readFileSync(filePath, "utf8"));
  });
}

function staticPagesRewritePlugin(): Plugin {
  return {
    name: "lesswear-static-pages-rewrite",
    configureServer(server) {
      attachStaticPageMiddleware(server.middlewares, DEV_STATIC_PAGE_REWRITES);
    },
    configurePreviewServer(server) {
      const outDir = resolve(server.config.build.outDir);
      attachStaticPageMiddleware(server.middlewares, {
        "/about": resolve(outDir, "about.html"),
        "/about.html": resolve(outDir, "about.html"),
        "/privacy": resolve(outDir, "privacy.html"),
        "/privacy.html": resolve(outDir, "privacy.html"),
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [
    staticPagesRewritePlugin(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "Lesswear",
        short_name: "Lesswear",
        description: "Visual capsule wardrobe roadmap",
        theme_color: "#F7F6F3",
        background_color: "#F7F6F3",
        display: "standalone",
        start_url: "./",
        scope: "./",
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        globIgnores: ["404.html", "about.html", "og-image.png"],
        // The privacy policy is copied into dist after the service worker is
        // generated (production-only, via build:site). The navigation
        // fallback must apply only to the app root: any other path — the
        // policy page included — must hit the network so unknown routes 404
        // instead of blindly returning the SPA.
        navigateFallbackAllowlist: [/^\/$/],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
    },
  },
  test: {
    environment: "jsdom",
    // Merge with defaults — `exclude` replaces Vitest's built-in list. The
    // .workflow exclusion keeps leaked orchestrator worktrees from re-running
    // their stale test copies (with a dual module graph that breaks provider
    // spies) against the root gate (.workflow/brain.md Gate Diagnostics).
    exclude: [...configDefaults.exclude, ".workflow/**"],
  },
});
