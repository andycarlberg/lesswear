import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";

const ROOT_DIR = resolve(".");
const DIST_DIR = join(ROOT_DIR, "dist");
const AXE_PATH = join(ROOT_DIR, "node_modules", "axe-core", "axe.min.js");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function startDistServer() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer((req, res) => {
      try {
        const rawUrl = req.url ?? "/";
        const urlPath = rawUrl.split("?")[0] || "/";
        const relPath =
          urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
        const safePath = normalize(relPath).replace(/^(\.\.[/\\])+/, "");
        let filePath = join(DIST_DIR, safePath);
        if (!existsSync(filePath)) {
          filePath = join(DIST_DIR, "index.html");
        }
        const ext = extname(filePath);
        const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
        const body = readFileSync(filePath);
        res.writeHead(200, { "Content-Type": contentType });
        res.end(body);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to serve file";
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(message);
      }
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not resolve local server address"));
        return;
      }
      resolvePromise({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

async function gotoAndInjectAxe(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.addScriptTag({ path: AXE_PATH });
}

async function assertNoAxeViolations(page, label) {
  const results = await page.evaluate(async () => {
    return window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
  });

  if (results.violations.length > 0) {
    const details = results.violations
      .map(
        (v) =>
          `  - ${v.id} (${v.impact ?? "unknown"}): ${v.help}\n    targets: ${v.nodes
            .map((n) => n.target.join(" "))
            .join(", ")}`,
      )
      .join("\n");
    throw new Error(`Axe violations in "${label}":\n${details}`);
  }
}

async function assertMobileTouchTargets(page, label) {
  const failures = await page.evaluate(() => {
    const selector =
      'button, a[href], select, input:not([type="file"]):not([type="hidden"]), textarea';
    const elements = Array.from(document.querySelectorAll(selector));
    const small = [];

    for (const el of elements) {
      if (el.closest('[aria-hidden="true"]')) {
        continue;
      }
      if (el.classList.contains("sr-only")) {
        continue;
      }

      const target =
        el instanceof HTMLInputElement && el.type === "checkbox"
          ? (el.closest("label") ?? el)
          : el;

      const style = window.getComputedStyle(target);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      ) {
        continue;
      }

      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        continue;
      }

      if (rect.height < 43.5) {
        const name =
          target.getAttribute("aria-label") ||
          target.textContent?.trim().slice(0, 40) ||
          target.tagName.toLowerCase();
        small.push({
          tag: target.tagName.toLowerCase(),
          name,
          height: Math.round(rect.height * 10) / 10,
        });
      }
    }

    return small;
  });

  if (failures.length > 0) {
    const lines = failures
      .map((item) => `  - <${item.tag}> "${item.name}": ${item.height}px`)
      .join("\n");
    throw new Error(`Mobile touch targets < 43.5px in "${label}":\n${lines}`);
  }
}

// Issue #123: the document must never scroll horizontally at narrow viewports;
// Radix scroll-locks make open-modal call sites inert by design, not opt-outs.
async function assertNoHorizontalOverflow(page, label) {
  const audit = await page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.scrollWidth <= doc.clientWidth) {
      return null;
    }
    const viewportWidth = doc.clientWidth;
    const overflowing = [];
    for (const el of document.querySelectorAll("body *")) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        continue;
      }
      const amount = Math.max(rect.right - viewportWidth, -rect.left);
      if (amount <= 0.5) {
        continue;
      }
      overflowing.push({
        tag: el.tagName.toLowerCase(),
        className: typeof el.className === "string" ? el.className : "",
        width: Math.round(rect.width * 10) / 10,
        amount: Math.round(amount * 10) / 10,
      });
    }
    overflowing.sort((a, b) => b.amount - a.amount);
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      offenders: overflowing.slice(0, 5),
    };
  });

  if (audit !== null) {
    const lines = audit.offenders
      .map(
        (item) =>
          `  - <${item.tag}>${
            item.className ? ` class="${item.className}"` : ""
          }: ${item.width}px wide, overflows by ${item.amount}px`,
      )
      .join("\n");
    throw new Error(
      `Horizontal overflow in "${label}": document scrolls to ${audit.scrollWidth}px on a ${audit.clientWidth}px viewport. Widest offenders:\n${lines}`,
    );
  }
}

async function runFlowForViewport(browser, baseUrl, viewport, isMobile) {
  const label = isMobile ? "mobile" : "desktop";
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();

  try {
    // 1. Onboarding Step 1 (Recommend -> Pick directly -> swatch chip)
    await gotoAndInjectAxe(page, baseUrl);
    await page
      .getByRole("heading", { name: "Build a deliberate wardrobe" })
      .waitFor();
    await assertNoAxeViolations(page, `${label}: onboarding step 1 recommend`);
    await assertNoHorizontalOverflow(
      page,
      `${label}: onboarding step 1 recommend`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: onboarding step 1 recommend`,
      );
    }

    // Issue #220: the onboarding preview's conditional CTAs only render
    // while the dialog is open — audit them before continuing, then discard.
    // Issue #220 PLP layout: below `lg:` the settings panel is collapsed
    // behind the "Adjust settings" bar; expand + collapse both states get
    // audited (brain.md #27), desktop keeps the always-visible sidebar.
    await page
      .getByRole("button", { name: /Explore & preview first/i })
      .click();
    const onboardingPreview = page.getByRole("dialog", {
      name: "Wardrobe preview",
    });
    await onboardingPreview.waitFor();
    await onboardingPreview
      .getByRole("button", { name: "Start with this wardrobe" })
      .waitFor();
    await onboardingPreview
      .getByRole("button", { name: "Back to guided setup" })
      .waitFor();
    await assertNoAxeViolations(page, `${label}: onboarding preview dialog`);
    await assertNoHorizontalOverflow(
      page,
      `${label}: onboarding preview dialog`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: onboarding preview dialog`,
      );
      // Issue #220 PLP layout: below `lg:` the settings panel is collapsed
      // behind the "Adjust settings" bar — audit the expanded controls state
      // too (brain.md #27), then collapse back with Done.
      const settingsToggle = onboardingPreview
        .getByRole("button", { name: "Adjust settings" })
        .first();
      await settingsToggle.click();
      await assertNoAxeViolations(
        page,
        `${label}: onboarding preview settings expanded`,
      );
      await assertNoHorizontalOverflow(
        page,
        `${label}: onboarding preview settings expanded`,
      );
      await assertMobileTouchTargets(
        page,
        `${label}: onboarding preview settings expanded`,
      );
      await onboardingPreview.getByRole("button", { name: "Done" }).click();
      await page.waitForFunction(() => {
        const toggle = [
          ...document.querySelectorAll('[role="dialog"] button'),
        ].find((candidate) =>
          (candidate.textContent ?? "").includes("Adjust settings"),
        );
        return toggle?.getAttribute("aria-expanded") === "false";
      });
    }
    await onboardingPreview
      .getByRole("button", { name: "Back to guided setup" })
      .click();
    await onboardingPreview.waitFor({ state: "detached" });

    await page.getByRole("button", { name: /^Pick directly$/i }).click();
    const previewRegion = page.getByRole("region", {
      name: "Palette silhouette preview",
    });
    await previewRegion.getByRole("button").first().click();
    await assertNoAxeViolations(page, `${label}: onboarding step 1 browse`);
    await assertNoHorizontalOverflow(
      page,
      `${label}: onboarding step 1 browse`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: onboarding step 1 browse`,
      );
    }

    // 2. Onboarding Step 2
    await page.getByRole("button", { name: /^Continue$/i }).click();
    await page
      .getByRole("heading", { name: "Size your starting rotation" })
      .waitFor();
    await assertNoAxeViolations(page, `${label}: onboarding step 2`);
    await assertNoHorizontalOverflow(page, `${label}: onboarding step 2`);
    if (isMobile) {
      await assertMobileTouchTargets(page, `${label}: onboarding step 2`);
    }

    // 3. Load Starter Capsule -> Wardrobe view + skip link
    await page
      .getByRole("button", { name: "Load Starter Capsule", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Wardrobe", level: 1, exact: true })
      .waitFor();
    await assertNoAxeViolations(page, `${label}: wardrobe`);
    await assertNoHorizontalOverflow(page, `${label}: wardrobe`);
    if (isMobile) {
      await assertMobileTouchTargets(page, `${label}: wardrobe`);
    }

    // 3a. Skip-link check runs BEFORE any sock-card interaction: clicking a
    // stepper leaves the sequential-focus navigation starting point inside
    // the wardrobe (blur() does not reset it), which would make the first
    // Tab resume from the card instead of the document start.
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await page.keyboard.press("Tab");
    const focusedLinkText = await page.evaluate(
      () => document.activeElement?.textContent?.trim() ?? "",
    );
    if (focusedLinkText !== "Skip to main content") {
      throw new Error(
        `[${label}] Expected first Tab to focus "Skip to main content", got "${focusedLinkText}"`,
      );
    }
    await page.keyboard.press("Enter");
    const mainFocusedId = await page.evaluate(
      () => document.activeElement?.id ?? "",
    );
    if (mainFocusedId !== "main-content") {
      throw new Error(
        `[${label}] Expected Enter on skip link to focus #main-content, got "${mainFocusedId}"`,
      );
    }

    // 3b. Issue #109: the starter capsule now seeds sock pair groups —
    // exercise one sock card stepper before re-auditing so the conditional
    // sock controls render in the audited state (brain.md #27).
    const addPairButton = page.getByRole("button", {
      name: /Add a pair of .+ Socks$/,
    });
    if (await addPairButton.count()) {
      await addPairButton.first().click();
      await page
        .getByRole("button", { name: /Remove a pair of .+ Socks$/ })
        .first()
        .waitFor({ state: "visible" });
      await assertNoAxeViolations(page, `${label}: wardrobe sock stepper`);
      await assertNoHorizontalOverflow(page, `${label}: wardrobe sock stepper`);
      if (isMobile) {
        await assertMobileTouchTargets(page, `${label}: wardrobe sock stepper`);
      }

      // 3c. The SOCK DETAIL sheet carries its own stepper and Target pairs
      // input — audit them too, before the clothing edit flow reuses the
      // sheet for a non-sock item.
      const sockCard = page
        .locator("article", {
          has: page.getByRole("button", { name: /Add a pair of .+ Socks$/ }),
        })
        .first();
      await sockCard.locator("button").first().click();
      const sockTargetField = page.getByRole("textbox", {
        name: "Target pairs",
      });
      await sockTargetField.waitFor({ state: "visible" });
      await assertNoAxeViolations(page, `${label}: sock detail sheet`);
      await assertNoHorizontalOverflow(page, `${label}: sock detail sheet`);
      if (isMobile) {
        await assertMobileTouchTargets(page, `${label}: sock detail sheet`);
      }
      // Close the sock sheet before the clothing edit flow.
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: /Add a pair of .+ Socks$/ })
        .first()
        .waitFor({ state: "visible" });
    } else {
      throw new Error(
        `[${label}] Expected the starter capsule to seed a sock card with an "Add a pair of ..." stepper`,
      );
    }

    // 4. Open first item -> Edit mode (color picker expanded) -> Delete AlertDialog -> Escape twice
    await page.locator("article button").first().click();
    await page
      .getByRole("heading", { name: "Edit Item", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Change", exact: true }).click();
    await assertNoAxeViolations(page, `${label}: item detail edit`);
    await assertNoHorizontalOverflow(page, `${label}: item detail edit`);
    if (isMobile) {
      await assertMobileTouchTargets(page, `${label}: item detail edit`);
    }

    // Issue #228/#27: expand the tier-3 disclosure so the conditional tier-3
    // tiles render before the axe + overflow + touch-target audits run.
    await page
      .getByRole("button", { name: "More colors", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Fewer colors", exact: true })
      .waitFor();
    await assertNoAxeViolations(
      page,
      `${label}: item detail edit tiered picker`,
    );
    await assertNoHorizontalOverflow(
      page,
      `${label}: item detail edit tiered picker`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: item detail edit tiered picker`,
      );
    }

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("alertdialog").waitFor();
    await assertNoAxeViolations(page, `${label}: delete alertdialog`);
    await assertNoHorizontalOverflow(page, `${label}: delete alertdialog`);

    await page.keyboard.press("Escape");
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await page
      .getByRole("heading", { name: "Edit Item", exact: true })
      .waitFor({ state: "detached" });

    // Issue #228/#27: the fallback chip renders only for in-palette common-
    // tier drafts — audit it here on the seeded Slate Blue short-sleeve
    // button-up (Need, common-tier) before the axe/overflow/touch audits.
    const fallbackFixtureCard = page.locator("article", {
      hasText: "Slate Blue Short-Sleeve Button-Up",
    });
    await fallbackFixtureCard.getByRole("button").first().click();
    await page
      .getByRole("heading", { name: "Edit Item", exact: true })
      .waitFor();
    await page
      .getByText(/Easier to find in stores:/)
      .first()
      .waitFor({ state: "visible" });
    await assertNoAxeViolations(
      page,
      `${label}: item detail edit fallback chip`,
    );
    await assertNoHorizontalOverflow(
      page,
      `${label}: item detail edit fallback chip`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: item detail edit fallback chip`,
      );
    }
    await page.keyboard.press("Escape");
    await page
      .getByRole("heading", { name: "Edit Item", exact: true })
      .waitFor({ state: "detached" });

    // 5. Add -> Create mode -> empty submit focuses Title with aria-invalid -> close
    await page.getByRole("button", { name: /^Add$/ }).click();
    await page
      .getByRole("heading", { name: "Add Item", exact: true })
      .waitFor();
    // Issue #208: add drafts open with the seeder's pre-filled default
    // title, so the empty-submit contract is exercised by clearing it.
    await page.getByLabel("Title").fill("");
    await page.getByRole("button", { name: "Add item", exact: true }).click();

    const titleFocusValid = await page.evaluate(() => {
      const el = document.activeElement;
      return (
        el instanceof HTMLInputElement &&
        el.getAttribute("aria-invalid") === "true" &&
        Boolean(el.getAttribute("aria-describedby"))
      );
    });
    if (!titleFocusValid) {
      throw new Error(
        `[${label}] Expected empty Add item submit to focus Title input with aria-invalid="true"`,
      );
    }
    await assertNoAxeViolations(page, `${label}: item detail create invalid`);
    await assertNoHorizontalOverflow(
      page,
      `${label}: item detail create invalid`,
    );
    await page.keyboard.press("Escape");
    await page
      .getByRole("heading", { name: "Add Item", exact: true })
      .waitFor({ state: "detached" });

    // Mark first wardrobe item Owned so Profile Re-seed exercises the protected-item confirmation dialog
    await page.locator("article button").nth(1).click();
    await page.getByText(/^1 of \d+ owned$/).waitFor();

    // 6. Switch to Profile tab -> Palette Guide -> Re-seed AlertDialog -> close
    await page.getByRole("button", { name: "Profile", exact: true }).click();
    await page
      .getByRole("heading", { name: "Profile", level: 1, exact: true })
      .waitFor();
    await assertNoAxeViolations(page, `${label}: profile`);
    await assertNoHorizontalOverflow(page, `${label}: profile`);
    if (isMobile) {
      await assertMobileTouchTargets(page, `${label}: profile`);
    }

    await page
      .getByRole("button", { name: /Not sure\? Find your palette/i })
      .click();
    await page.getByRole("heading", { name: "Palette Guide" }).waitFor();
    await assertNoAxeViolations(page, `${label}: profile palette guide`);
    await assertNoHorizontalOverflow(page, `${label}: profile palette guide`);

    await page
      .getByRole("button", { name: /Re-seed starter capsule/i })
      .click();
    const reseedDialog = page.getByRole("alertdialog");
    await reseedDialog.waitFor();
    await reseedDialog.getByRole("checkbox").waitFor();
    await assertNoAxeViolations(page, `${label}: profile re-seed alertdialog`);
    await assertNoHorizontalOverflow(
      page,
      `${label}: profile re-seed alertdialog`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: profile re-seed alertdialog`,
      );
    }
    await page.keyboard.press("Escape");
    await page.getByRole("alertdialog").waitFor({ state: "detached" });

    // Issue #220: the ephemeral Profile preview dialog — audit axe and touch
    // targets inside the OPEN dialog for both entry flows' gates. The
    // horizontal-overflow assert is inert under Radix scroll-lock per issue
    // #123 (the lock clamps scrollWidth) — axe and touch targets still fire.
    await page
      .getByRole("button", { name: "Preview changes", exact: true })
      .click();
    const previewDialog = page.getByRole("dialog", {
      name: "Wardrobe preview",
    });
    await previewDialog.waitFor();
    await assertNoAxeViolations(page, `${label}: profile preview dialog`);
    await assertNoHorizontalOverflow(page, `${label}: profile preview dialog`);
    if (isMobile) {
      await assertMobileTouchTargets(page, `${label}: profile preview dialog`);
    }

    // Issue #220 PLP layout: the settings panel is collapsed below `lg:`
    // (expand through the bar) and an always-visible sidebar at `lg:`+. A
    // dialog-local palette switch re-seeds the audited capsule in both
    // layouts (brain.md #27); Esc discards, so the page palette is untouched
    // for the Warm Earth switch that follows this audit.
    if (isMobile) {
      await previewDialog
        .getByRole("button", { name: "Adjust settings" })
        .click();
      await assertNoAxeViolations(
        page,
        `${label}: profile preview settings expanded`,
      );
      await assertNoHorizontalOverflow(
        page,
        `${label}: profile preview settings expanded`,
      );
      await assertMobileTouchTargets(
        page,
        `${label}: profile preview settings expanded`,
      );
      await previewDialog.getByRole("button", { name: /^Warm Earth/i }).click();
      await previewDialog.getByRole("button", { name: "Done" }).click();
      await page.waitForFunction(() => {
        const toggle = [
          ...document.querySelectorAll('[role="dialog"] button'),
        ].find((candidate) =>
          (candidate.textContent ?? "").includes("Adjust settings"),
        );
        return toggle?.getAttribute("aria-expanded") === "false";
      });
    } else {
      await previewDialog.getByRole("button", { name: /^Warm Earth/i }).click();
    }

    await previewDialog
      .getByRole("tab", { name: "Impact on My Closet" })
      .click();
    await assertNoAxeViolations(page, `${label}: profile preview impact tab`);
    await assertNoHorizontalOverflow(
      page,
      `${label}: profile preview impact tab`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: profile preview impact tab`,
      );
    }
    await page.keyboard.press("Escape");
    await previewDialog.waitFor({ state: "detached" });

    // Switch to Warm Earth so off-palette disclosure (including 1 Owned + Need items) renders
    await page.getByRole("button", { name: /^Warm Earth/i }).click();
    const offPaletteToggle = page.getByRole("button", {
      name: /items? outside Warm Earth/i,
    });
    await offPaletteToggle.waitFor();
    await offPaletteToggle.click();
    await assertNoAxeViolations(
      page,
      `${label}: profile off-palette disclosure`,
    );
    await assertNoHorizontalOverflow(
      page,
      `${label}: profile off-palette disclosure`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: profile off-palette disclosure`,
      );
    }

    // Open and audit bulk Need re-color AlertDialog
    await page
      .getByRole("button", { name: /Update \d+ unbought Need/i })
      .click();
    await page.getByRole("alertdialog").waitFor();
    await assertNoAxeViolations(
      page,
      `${label}: profile bulk need recolor alertdialog`,
    );
    await assertNoHorizontalOverflow(
      page,
      `${label}: profile bulk need recolor alertdialog`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: profile bulk need recolor alertdialog`,
      );
    }
    await page.keyboard.press("Escape");
    await page.getByRole("alertdialog").waitFor({ state: "detached" });

    // Open and audit ItemDetailSheet in Profile triage mode (Save & next)
    await page
      .getByRole("button", { name: /Review|Hide/i })
      .locator("..")
      .getByRole("list")
      .getByRole("button")
      .first()
      .click();
    await page
      .getByRole("button", { name: "Save & next", exact: true })
      .waitFor();
    // Issue #228/#27: the off-palette suggestion chip owns the advisory slot
    // here, so the fallback chip provably cannot render in this state.
    await page
      .getByText(/Outside .* — intentional exception\./)
      .first()
      .waitFor();
    await assertNoAxeViolations(
      page,
      `${label}: profile off-palette triage sheet`,
    );
    await assertNoHorizontalOverflow(
      page,
      `${label}: profile off-palette triage sheet`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: profile off-palette triage sheet`,
      );
    }
    await page.keyboard.press("Escape");
    await page
      .getByRole("heading", { name: "Edit Item", exact: true })
      .waitFor({ state: "detached" });

    // Open and audit hard-reset AlertDialog
    await page
      .getByRole("button", { name: "Reset all data", exact: true })
      .click();
    const resetDialog = page.getByRole("alertdialog");
    await resetDialog.waitFor();
    await resetDialog.getByRole("checkbox").waitFor();
    await assertNoAxeViolations(
      page,
      `${label}: profile hard reset alertdialog`,
    );
    await assertNoHorizontalOverflow(
      page,
      `${label}: profile hard reset alertdialog`,
    );
    if (isMobile) {
      await assertMobileTouchTargets(
        page,
        `${label}: profile hard reset alertdialog`,
      );
    }
    await page.keyboard.press("Escape");
    await page.getByRole("alertdialog").waitFor({ state: "detached" });

    // 7. Garment contact sheet
    await gotoAndInjectAxe(page, `${baseUrl}/?preview=garments`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await assertNoAxeViolations(page, `${label}: garment contact sheet`);
    await assertNoHorizontalOverflow(page, `${label}: garment contact sheet`);
  } finally {
    await context.close();
  }
}

async function main() {
  if (!existsSync(join(DIST_DIR, "index.html"))) {
    throw new Error(
      "Missing dist/index.html. Run `pnpm build` before running `pnpm a11y:browser`.",
    );
  }
  if (!existsSync(AXE_PATH)) {
    throw new Error(
      "Missing node_modules/axe-core/axe.min.js. Run `pnpm install`.",
    );
  }

  const { server, baseUrl } = await startDistServer();
  let browser;
  try {
    browser = await chromium.launch();
    await Promise.all([
      runFlowForViewport(browser, baseUrl, { width: 1280, height: 800 }, false),
      runFlowForViewport(browser, baseUrl, { width: 390, height: 844 }, true),
      runFlowForViewport(browser, baseUrl, { width: 320, height: 700 }, true),
    ]);
    process.stdout.write(
      "Browser accessibility audit passed (desktop 1280x800 + mobile 390x844 + 320x700).\n",
    );
  } finally {
    if (browser) {
      await browser.close();
    }
    await new Promise((resolveClose) => {
      server.close(() => resolveClose());
    });
  }
}

main().catch((error) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
