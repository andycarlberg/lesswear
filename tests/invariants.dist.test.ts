import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { OnboardingView } from "../src/components/OnboardingView";
import { ReferenceView } from "../src/components/ReferenceView";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  markOnboardingDraftReset,
  ONBOARDING_DRAFT_KEY,
  ONBOARDING_DRAFT_RESET_KEY,
  saveOnboardingDraft,
} from "../src/lib/onboardingDraft";
import { buildStarterCapsule } from "../src/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
  saveAppState,
} from "../src/lib/storage";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

const ROOT_DIR = resolve(".");
const DIST_DIR = join(ROOT_DIR, "dist");
const LEGAL_DIR = join(ROOT_DIR, "legal");
describe("static build portability", () => {
  it("uses relative paths in dist/index.html and manifest when built", () => {
    const distIndex = join(DIST_DIR, "index.html");
    if (!existsSync(distIndex)) {
      return;
    }

    const html = readFileSync(distIndex, "utf8");
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/);

    const manifestPath = join(DIST_DIR, "manifest.webmanifest");
    if (existsSync(manifestPath)) {
      const manifestRaw = readFileSync(manifestPath, "utf8");
      const manifest = JSON.parse(manifestRaw) as {
        start_url?: string;
        scope?: string;
        icons?: Array<{ src?: string }>;
      };
      if (manifest.start_url) {
        expect(manifest.start_url.startsWith("/")).toBe(false);
      }
      if (manifest.scope) {
        expect(manifest.scope.startsWith("/")).toBe(false);
      }
      for (const icon of manifest.icons ?? []) {
        if (icon.src) {
          expect(icon.src.startsWith("/")).toBe(false);
        }
      }
    }
  });

  it("precaches index.html, manifest, and built asset bundles in dist/sw.js when built", () => {
    const distIndex = join(DIST_DIR, "index.html");
    if (!existsSync(distIndex)) {
      return;
    }

    const swPath = join(DIST_DIR, "sw.js");
    expect(existsSync(swPath)).toBe(true);

    const swContent = readFileSync(swPath, "utf8");
    const precachedUrls = new Set(
      Array.from(
        swContent.matchAll(/url:["']([^"']+)["']/g),
        (match) => match[1],
      ),
    );
    expect(precachedUrls.has("index.html")).toBe(true);
    expect(precachedUrls.has("manifest.webmanifest")).toBe(true);

    const assetsDir = join(DIST_DIR, "assets");
    expect(existsSync(assetsDir)).toBe(true);
    const assetFiles = readdirSync(assetsDir).filter((file) =>
      /\.(?:js|css)$/.test(file),
    );
    expect(assetFiles.some((file) => file.endsWith(".js"))).toBe(true);
    expect(assetFiles.some((file) => file.endsWith(".css"))).toBe(true);

    for (const file of assetFiles) {
      expect(precachedUrls.has(`assets/${file}`)).toBe(true);
    }
  });
});

describe("legal pages", () => {
  it("scopes the privacy policy to the official instance and carries CC BY 4.0 attribution without embedded resources", () => {
    const content = readFileSync(join(LEGAL_DIR, "privacy.html"), "utf8");
    expect(
      content,
      "privacy.html must scope itself to the official instance",
    ).toContain("official Lesswear instance");
    expect(content, "privacy.html must carry CC BY 4.0 attribution").toContain(
      "CC BY 4.0",
    );
    expect(
      content,
      "privacy.html must not embed resources via src attributes",
    ).not.toMatch(/\ssrc\s*=/i);
    expect(
      content,
      "privacy.html must not use root-relative resource hrefs",
    ).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/i);
  });

  it("matches the build mode: privacy.html excluded from default builds, shipped by build:site", () => {
    if (!existsSync(join(DIST_DIR, "index.html"))) {
      return;
    }
    // build:site writes a build-mode marker so a production artifact is never
    // mistaken for a default one; the default build leaves no marker behind.
    const markerPath = join(DIST_DIR, ".build-mode");
    const markerExists = existsSync(markerPath);
    const marker = markerExists
      ? readFileSync(markerPath, "utf8").trim()
      : null;
    // CI passes the expected mode so a build:site regression that drops the
    // marker cannot pass the site check by masquerading as a default
    // artifact; local runs without the env stay mode-agnostic.
    const expectedBuildMode = (
      process.env.LESSWEAR_EXPECTED_BUILD_MODE ?? ""
    ).trim();
    if (expectedBuildMode === "site") {
      expect(marker, "site builds must write the .build-mode marker").toBe(
        "site",
      );
      expect(
        existsSync(join(DIST_DIR, "privacy.html")),
        "site builds must ship privacy.html",
      ).toBe(true);
    } else if (expectedBuildMode === "default") {
      expect(
        markerExists,
        "default builds must leave no .build-mode marker behind",
      ).toBe(false);
      expect(
        existsSync(join(DIST_DIR, "privacy.html")),
        "default builds must not ship privacy.html",
      ).toBe(false);
    } else {
      const buildMode = marker ?? "default";
      const expectsLegal = buildMode === "site";
      expect(
        existsSync(join(DIST_DIR, "privacy.html")),
        `privacy.html must ${expectsLegal ? "ship" : "not ship"} in a ${buildMode} build`,
      ).toBe(expectsLegal);
    }
    // The SPA's navigation fallback must be root-only: any other path — the
    // privacy policy page included — must hit the network so unknown routes
    // 404 instead of blindly returning the app.
    const swPath = join(DIST_DIR, "sw.js");
    if (existsSync(swPath)) {
      expect(
        readFileSync(swPath, "utf8"),
        "navigation fallback must be restricted to the app root",
      ).toMatch(/allowlist:\[\/\^\\\/\$\/\]/);
    }
  });
});

interface VercelHeaderEntry {
  readonly key: string;
  readonly value: string;
}

interface VercelHeaderRule {
  readonly source: string;
  readonly headers: readonly VercelHeaderEntry[];
}

interface VercelRedirectRule {
  readonly source: string;
  readonly destination: string;
  readonly permanent: boolean;
}

interface VercelRewriteRule {
  readonly source: string;
  readonly destination: string;
}

interface VercelConfig {
  readonly headers?: readonly VercelHeaderRule[];
  readonly redirects?: readonly VercelRedirectRule[];
  readonly rewrites?: readonly VercelRewriteRule[];
}

function readDistPrecachedUrls(): Set<string> | null {
  const swPath = join(DIST_DIR, "sw.js");
  if (!existsSync(swPath)) {
    return null;
  }
  const swContent = readFileSync(swPath, "utf8");
  const urls = new Set<string>();
  for (const match of swContent.matchAll(/url:["']([^"']+)["']/g)) {
    if (match[1]) {
      urls.add(match[1]);
    }
  }
  return urls;
}

describe("deployment config invariants", () => {
  it("configures security headers and preserves PWA/asset cache headers in vercel.json", () => {
    const config = JSON.parse(
      readFileSync(join(ROOT_DIR, "vercel.json"), "utf8"),
    ) as VercelConfig;
    const rules = config.headers ?? [];

    const globalRule = rules.find((rule) => rule.source === "/(.*)");
    expect(globalRule).toBeDefined();
    const globalHeaders = new Map(
      (globalRule?.headers ?? []).map((header) => [header.key, header.value]),
    );

    expect(globalHeaders.get("X-Content-Type-Options")).toBe("nosniff");
    expect(globalHeaders.get("X-Frame-Options")).toBe("DENY");
    expect(globalHeaders.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(globalHeaders.get("Permissions-Policy")).toContain("camera=()");
    expect(globalHeaders.get("Strict-Transport-Security")).toContain(
      "max-age=63072000",
    );

    const csp = globalHeaders.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("https://accounts.google.com");
    expect(csp).toContain("https://www.googleapis.com");
    expect(csp).toContain("frame-ancestors 'none'");

    for (const noCacheSource of [
      "/sw.js",
      "/registerSW.js",
      "/manifest.webmanifest",
    ]) {
      const rule = rules.find((entry) => entry.source === noCacheSource);
      expect(rule, `${noCacheSource} cache rule must exist`).toBeDefined();
      const cacheControl = rule?.headers.find(
        (header) => header.key === "Cache-Control",
      )?.value;
      expect(cacheControl).toBe("public, max-age=0, must-revalidate");
    }

    const assetRule = rules.find((entry) => entry.source === "/assets/(.*)");
    expect(assetRule).toBeDefined();
    expect(
      assetRule?.headers.find((header) => header.key === "Cache-Control")
        ?.value,
    ).toBe("public, max-age=31536000, immutable");
  });

  it("ships a non-empty public/robots.txt", () => {
    const robotsPath = join(ROOT_DIR, "public", "robots.txt");
    expect(existsSync(robotsPath)).toBe(true);
    expect(readFileSync(robotsPath, "utf8").trim().length).toBeGreaterThan(0);
  });

  it("ships a self-contained public/404.html excluded from Workbox precaching", () => {
    const notFoundPath = join(ROOT_DIR, "public", "404.html");
    expect(existsSync(notFoundPath)).toBe(true);
    const content = readFileSync(notFoundPath, "utf8");
    expect(content).toContain('href="/"');
    expect(content).not.toMatch(/\ssrc\s*=/i);

    if (!existsSync(join(DIST_DIR, "index.html"))) {
      return;
    }
    expect(existsSync(join(DIST_DIR, "404.html"))).toBe(true);
    const precachedUrls = readDistPrecachedUrls();
    if (precachedUrls) {
      expect(precachedUrls.has("404.html")).toBe(false);
    }
  });
});

describe("public positioning and deployment invariants", () => {
  it("declares complete Open Graph and Twitter metadata and relative resource paths in index.html", () => {
    const html = readFileSync(join(ROOT_DIR, "index.html"), "utf8");
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/);

    const doc = new DOMParser().parseFromString(html, "text/html");
    const getMetaContent = (attr: "property" | "name", key: string) =>
      doc.head
        .querySelector(`meta[${attr}="${key}"]`)
        ?.getAttribute("content")
        ?.trim() ?? "";

    expect(getMetaContent("property", "og:type")).toBe("website");
    expect(getMetaContent("property", "og:site_name")).toBe("Lesswear");
    expect(getMetaContent("property", "og:title").length).toBeGreaterThan(0);
    expect(getMetaContent("property", "og:description").length).toBeGreaterThan(
      0,
    );
    expect(getMetaContent("property", "og:url")).toBe("https://lesswear.app/");
    expect(getMetaContent("property", "og:image")).toBe(
      "https://lesswear.app/og-image.png",
    );
    expect(getMetaContent("property", "og:image:width")).toBe("1200");
    expect(getMetaContent("property", "og:image:height")).toBe("630");

    expect(getMetaContent("name", "twitter:card")).toBe("summary_large_image");
    expect(getMetaContent("name", "twitter:title").length).toBeGreaterThan(0);
    expect(
      getMetaContent("name", "twitter:description").length,
    ).toBeGreaterThan(0);
    expect(getMetaContent("name", "twitter:image")).toBe(
      "https://lesswear.app/og-image.png",
    );
  });

  it("ships public/og-image.png with valid PNG signature and 1200x630 IHDR dimensions", () => {
    const ogImagePath = join(ROOT_DIR, "public", "og-image.png");
    expect(existsSync(ogImagePath)).toBe(true);

    const base64 = readFileSync(ogImagePath, "base64" as unknown as "utf8");
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    expect(bytes.byteLength).toBeGreaterThanOrEqual(24);
    expect(Array.from(bytes.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const ihdrType = String.fromCharCode(
      bytes[12] ?? 0,
      bytes[13] ?? 0,
      bytes[14] ?? 0,
      bytes[15] ?? 0,
    );
    expect(ihdrType).toBe("IHDR");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(16, false)).toBe(1200);
    expect(view.getUint32(20, false)).toBe(630);
  });

  it("ships a portable public/about.html without src attrs, root-relative hrefs, hex codes, dev jargon, or fixed piece counts", () => {
    const aboutPath = join(ROOT_DIR, "public", "about.html");
    expect(existsSync(aboutPath)).toBe(true);
    const html = readFileSync(aboutPath, "utf8");

    expect(html).not.toMatch(/\ssrc\s*=/i);
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/i);

    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const el of doc.body.querySelectorAll("style, script")) {
      el.remove();
    }
    const visibleBodyText = doc.body.textContent ?? "";

    expect(visibleBodyText).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(visibleBodyText).not.toMatch(/\bpnpm\b/i);
    expect(visibleBodyText).not.toMatch(/\bnpm\s/i);
    expect(visibleBodyText).not.toMatch(/\bvite\s/i);
    expect(visibleBodyText).not.toMatch(/\b30\s+pieces\b/i);

    const hrefs = new Set(
      Array.from(doc.querySelectorAll("a[href]"), (anchor) =>
        anchor.getAttribute("href"),
      ),
    );
    expect(hrefs.has("./")).toBe(true);
    expect(hrefs.has("./privacy")).toBe(true);
    expect(hrefs.has("https://github.com/andycarlberg/lesswear")).toBe(true);
    expect(hrefs.has("https://ko-fi.com/andycarlberg")).toBe(true);
  });

  it("configures /about.html permanent redirect and /about rewrite in vercel.json", () => {
    const config = JSON.parse(
      readFileSync(join(ROOT_DIR, "vercel.json"), "utf8"),
    ) as VercelConfig;

    expect(config.redirects ?? []).toContainEqual({
      source: "/about.html",
      destination: "/about",
      permanent: true,
    });
    expect(config.rewrites ?? []).toContainEqual({
      source: "/about",
      destination: "/about.html",
    });
  });

  it("ships dist/about.html and dist/og-image.png when built without precaching them in dist/sw.js", () => {
    if (!existsSync(join(DIST_DIR, "index.html"))) {
      return;
    }

    expect(existsSync(join(DIST_DIR, "about.html"))).toBe(true);
    expect(existsSync(join(DIST_DIR, "og-image.png"))).toBe(true);

    const precachedUrls = readDistPrecachedUrls();
    if (precachedUrls) {
      expect(precachedUrls.has("about.html")).toBe(false);
      expect(precachedUrls.has("og-image.png")).toBe(false);
    }
  });

  it("unifies sticky brand header, design tokens, and canonical 4-link Site footer across OnboardingView, App, public/about.html, and legal/privacy.html", () => {
    const assertCanonicalFooter = (
      footer: Element,
      expectedCurrentLabel: "About" | "Privacy" | null,
    ) => {
      const nav = footer.querySelector('nav[aria-label="Site"]');
      expect(nav).not.toBeNull();
      const items = Array.from(nav?.querySelectorAll("a, span") ?? []);
      expect(items.map((el) => el.textContent?.trim())).toEqual([
        "About",
        "Privacy",
        "GitHub",
        "Tip jar",
      ]);

      const currentItems = items.filter(
        (el) => el.getAttribute("aria-current") === "page",
      );
      if (expectedCurrentLabel === null) {
        expect(currentItems).toHaveLength(0);
      } else {
        expect(currentItems).toHaveLength(1);
        expect(currentItems[0]?.textContent?.trim()).toBe(expectedCurrentLabel);
      }
      expect(footer.textContent ?? "").toContain(
        "© 2026 the lesswear.app team · GPL-3.0-or-later",
      );
      if (expectedCurrentLabel !== "About") {
        const aboutLink = footer.querySelector('a[href="./about"]');
        expect(aboutLink).not.toBeNull();
        expect(aboutLink?.getAttribute("target")).toBeNull();
      }
      if (expectedCurrentLabel !== "Privacy") {
        const privacyLink = footer.querySelector('a[href="./privacy"]');
        expect(privacyLink).not.toBeNull();
        expect(privacyLink?.getAttribute("target")).toBeNull();
      }
      expect(
        footer
          .querySelector('a[href="https://github.com/andycarlberg/lesswear"]')
          ?.getAttribute("target"),
      ).toBe("_blank");
      const supportLink = footer.querySelector(
        'a[href="https://ko-fi.com/andycarlberg"]',
      );
      expect(supportLink?.getAttribute("target")).toBe("_blank");
      const supportRel = supportLink?.getAttribute("rel") ?? "";
      expect(supportRel).toContain("noopener");
      expect(supportRel).toContain("noreferrer");
    };

    const { container: onboardingContainer, unmount: unmountOnboarding } =
      render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );
    try {
      expect(
        onboardingContainer.querySelector('header img[src="./favicon.svg"]'),
      ).not.toBeNull();
      expect(
        onboardingContainer.querySelector(
          'header nav[aria-label="Primary navigation"] a[href="./about"]',
        ),
      ).not.toBeNull();
      assertCanonicalFooter(screen.getByRole("contentinfo"), null);
    } finally {
      unmountOnboarding();
    }

    const seededState = createDefaultState("mid-cool");
    saveAppState({
      ...seededState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    });
    const { container: appContainer, unmount: unmountApp } = render(
      createElement(App),
    );
    try {
      expect(
        appContainer.querySelector('header img[src="./favicon.svg"]'),
      ).not.toBeNull();
      expect(
        appContainer.querySelector(
          'header nav[aria-label="Primary navigation"] a[href="./about"]',
        ),
      ).toBeNull();
      assertCanonicalFooter(screen.getByRole("contentinfo"), null);
    } finally {
      unmountApp();
      clearSavedAppState();
    }

    for (const [filePath, currentLabel, expectCcNote] of [
      [join(ROOT_DIR, "public", "about.html"), "About", false],
      [join(LEGAL_DIR, "privacy.html"), "Privacy", true],
    ] as const) {
      const html = readFileSync(filePath, "utf8");
      for (const token of [
        "#f7f6f3",
        "#ffffff",
        "#1f2428",
        "#596066",
        "#e2dfd7",
        "max-width: 56rem",
      ]) {
        expect(html, `${filePath} missing design token ${token}`).toContain(
          token,
        );
      }

      const doc = new DOMParser().parseFromString(html, "text/html");
      const headerBrandLink = doc.querySelector('header a[href="./"]');
      expect(
        headerBrandLink,
        `${filePath} missing header brand link`,
      ).not.toBeNull();
      expect(
        headerBrandLink?.querySelector("svg"),
        `${filePath} missing inline SVG logo in header brand link`,
      ).not.toBeNull();
      expect(
        doc.querySelector(
          'header nav[aria-label="Primary navigation"] a[href="./"]',
        ),
        `${filePath} missing Open Lesswear link in header`,
      ).not.toBeNull();
      const footer = doc.querySelector("footer");
      expect(footer, `${filePath} missing footer`).not.toBeNull();
      if (footer) {
        assertCanonicalFooter(footer, currentLabel);
        const note = footer.querySelector(".footer-note");
        if (expectCcNote) {
          expect(note?.textContent ?? "").toContain("CC BY 4.0");
        } else {
          expect(note).toBeNull();
        }
      }
    }
  });

  it("renders a quiet Support Lesswear card in ReferenceView with a 44px+ Ko-fi link", () => {
    const state = createDefaultState("mid-cool");
    render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Support Lesswear" }),
    ).toBeTruthy();
    const supportLink = screen.getByRole("link", { name: /Buy me a coffee/i });
    expect(supportLink.getAttribute("href")).toBe(
      "https://ko-fi.com/andycarlberg",
    );
    expect(supportLink.getAttribute("target")).toBe("_blank");
    const rel = supportLink.getAttribute("rel") ?? "";
    expect(rel).toContain("noopener");
    expect(rel).toContain("noreferrer");
    expect(supportLink.classList.contains("min-h-11")).toBe(true);
  });

  it("persists OnboardingView draft to sessionStorage across remounts and clears it on completion or hard reset", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const first = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );

      fireEvent.click(
        within(
          screen.getByRole("group", { name: "Starting wardrobe" }),
        ).getByRole("button", { name: /^Womenswear/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();

      const saved = loadOnboardingDraft();
      expect(saved?.step).toBe("routine");
      expect(saved?.selectedTrack).toBe("womenswear");

      first.unmount();

      const onLoadStarterCapsule = vi.fn();
      render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule,
          onStartEmpty: () => {},
        }),
      );
      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();

      fireEvent.click(
        screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
      );
      expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
      // The restored track must survive the remount into the submitted
      // seed options — a completion that silently reset to the default
      // menswear track would still clear the draft and pass the checks
      // above.
      expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
      // 7th positional arg is wardrobeTrack (palette, routine, appetite,
      // guide answers, vibrancy, harmony, track).
      expect(onLoadStarterCapsule.mock.calls[0]?.[6]).toBe("womenswear");

      saveAppState(createDefaultState("mid-cool"));
      window.sessionStorage.setItem(
        ONBOARDING_DRAFT_KEY,
        JSON.stringify(saved),
      );
      clearSavedAppState();
      expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();

      // Cross-tab reset: a draft saved in another tab before reset must be
      // rejected even if that tab's sessionStorage was never directly cleared,
      // while a draft saved after the reset must restore normally.
      if (saved) {
        saveOnboardingDraft(saved);
        markOnboardingDraftReset();
        expect(loadOnboardingDraft()).toBeNull();

        saveOnboardingDraft(saved);
        expect(loadOnboardingDraft()).toEqual(saved);
      }
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});
