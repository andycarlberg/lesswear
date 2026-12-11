import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import axe from "axe-core";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PwaInstallSection } from "../src/components/PwaInstallSection";
import { ReferenceView } from "../src/components/ReferenceView";
import { usePwaInstall } from "../src/hooks/usePwaInstall";
import { createDefaultState } from "../src/lib/storage";
import type { AppState } from "../src/types/wardrobe";

type PromptOutcome = { outcome: "accepted" | "dismissed" };
type PromptMock = ReturnType<typeof vi.fn<() => Promise<PromptOutcome>>>;

const STANDALONE_QUERY = "(display-mode: standalone)";
const IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPADOS_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
// Embedded WKWebView: iPhone UA without the Safari browser token.
const WKWEBVIEW_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
// Third-party iOS browser (Chrome on WebKit) inside a Safari-token UA.
const CHROME_IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
// iPad Chrome requesting desktop sites: Mac-like Chromium UA (bare "Chrome/"
// token next to the compat "Safari/" token), no CriOS.
const IPAD_CHROME_DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function expectNoA11yViolations(root: Element): Promise<void> {
  const results = await axe.run(root, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
    },
    rules: {
      "color-contrast": { enabled: false },
    },
  });

  const message = results.violations
    .map(
      (violation) =>
        `${violation.id}: ${violation.help} [${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}]`,
    )
    .join("\n");

  expect(results.violations, message).toEqual([]);
}

const restoreFns: Array<() => void> = [];

function registerRestore(restore: () => void): void {
  restoreFns.push(restore);
}

function stubMatchMedia(matchesStandalone: boolean): void {
  const original = window.matchMedia;
  registerRestore(() => {
    Object.defineProperty(window, "matchMedia", {
      value: original,
      configurable: true,
      writable: true,
    });
  });

  const mediaQueryList = (query: string) => ({
    matches: query === STANDALONE_QUERY && matchesStandalone,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });

  Object.defineProperty(window, "matchMedia", {
    value: vi.fn(mediaQueryList),
    configurable: true,
    writable: true,
  });
}

function stubUserAgent(userAgent: string): void {
  const original = window.navigator.userAgent;
  Object.defineProperty(window.navigator, "userAgent", {
    value: userAgent,
    configurable: true,
  });
  registerRestore(() => {
    Object.defineProperty(window.navigator, "userAgent", {
      value: original,
      configurable: true,
    });
  });
}

function stubNavigatorProperty(
  name: "platform" | "maxTouchPoints",
  value: unknown,
): void {
  const original = Object.getOwnPropertyDescriptor(window.navigator, name);
  Object.defineProperty(window.navigator, name, {
    value,
    configurable: true,
  });
  registerRestore(() => {
    if (original) {
      Object.defineProperty(window.navigator, name, original);
    } else {
      Reflect.deleteProperty(window.navigator, name);
    }
  });
}

function stubNavigatorStandalone(): void {
  Object.defineProperty(window.navigator, "standalone", {
    value: true,
    configurable: true,
  });
  registerRestore(() => {
    Reflect.deleteProperty(window.navigator, "standalone");
  });
}

function dispatchBeforeInstallPrompt(prompt?: PromptMock): PromptMock {
  const mockPrompt: PromptMock =
    prompt ?? vi.fn(() => Promise.resolve({ outcome: "accepted" as const }));
  const event = new Event("beforeinstallprompt");
  Object.assign(event, { prompt: mockPrompt });
  act(() => {
    window.dispatchEvent(event);
  });
  return mockPrompt;
}

beforeEach(() => {
  // Reset the application-lifetime module store between tests: dispatching
  // appinstalled clears the retained beforeinstallprompt event (the listener
  // is attached at module load).
  act(() => {
    window.dispatchEvent(new Event("appinstalled"));
  });
});

afterEach(() => {
  cleanup();
  while (restoreFns.length > 0) {
    restoreFns.pop()?.();
  }
  vi.restoreAllMocks();
});

describe("usePwaInstall hook", () => {
  it("returns platform null in plain jsdom without throwing", () => {
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBeNull();
    expect(() => result.current.promptInstall()).not.toThrow();
  });

  it("captures beforeinstallprompt and reports platform prompt", () => {
    const { result } = renderHook(() => usePwaInstall());
    dispatchBeforeInstallPrompt();
    expect(result.current.platform).toBe("prompt");
  });

  it("captures beforeinstallprompt fired before the hook ever mounts", () => {
    // App starts on Wardrobe; the browser can fire the event before Profile
    // (the only hook consumer) mounts. The module-scope store must retain it.
    dispatchBeforeInstallPrompt();

    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBe("prompt");
  });

  it("retains the captured event across hook unmount and remount", async () => {
    const mockPrompt = vi.fn(() =>
      Promise.resolve({ outcome: "accepted" as const }),
    );
    const first = renderHook(() => usePwaInstall());
    dispatchBeforeInstallPrompt(mockPrompt);
    expect(first.result.current.platform).toBe("prompt");
    first.unmount();

    const second = renderHook(() => usePwaInstall());
    expect(second.result.current.platform).toBe("prompt");

    // The retained event is still usable for the later install action.
    await act(async () => {
      second.result.current.promptInstall();
    });
    expect(mockPrompt).toHaveBeenCalledTimes(1);
    expect(second.result.current.platform).toBeNull();
  });

  it("clears to null after an accepted native prompt", async () => {
    const { result } = renderHook(() => usePwaInstall());
    const mockPrompt = dispatchBeforeInstallPrompt();
    expect(result.current.platform).toBe("prompt");

    await act(async () => {
      result.current.promptInstall();
    });

    expect(mockPrompt).toHaveBeenCalledTimes(1);
    expect(result.current.platform).toBeNull();
  });

  it("clears to null after a dismissed prompt and never re-prompts (no-nag)", async () => {
    const { result } = renderHook(() => usePwaInstall());
    const mockPrompt = dispatchBeforeInstallPrompt(
      vi.fn(() => Promise.resolve({ outcome: "dismissed" as const })),
    );
    expect(result.current.platform).toBe("prompt");

    await act(async () => {
      result.current.promptInstall();
    });
    expect(result.current.platform).toBeNull();

    await act(async () => {
      result.current.promptInstall();
    });
    expect(mockPrompt).toHaveBeenCalledTimes(1);
  });

  it("clears to null on the appinstalled event while captured", () => {
    const { result } = renderHook(() => usePwaInstall());
    dispatchBeforeInstallPrompt();
    expect(result.current.platform).toBe("prompt");

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(result.current.platform).toBeNull();
  });

  it("stays null when the standalone display mode already matches", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => usePwaInstall());
    dispatchBeforeInstallPrompt();
    expect(result.current.platform).toBeNull();
  });

  it("stays null when navigator.standalone is true (iOS installed)", () => {
    stubNavigatorStandalone();
    const { result } = renderHook(() => usePwaInstall());
    dispatchBeforeInstallPrompt();
    expect(result.current.platform).toBeNull();
  });

  it("reports ios for iOS Safari UA and no-ops promptInstall there", () => {
    stubUserAgent(IOS_UA);
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBe("ios");
    expect(() => result.current.promptInstall()).not.toThrow();
  });

  it("reports ios for iPadOS desktop-mode UA (MacIntel + multi-touch)", () => {
    stubUserAgent(IPADOS_UA);
    stubNavigatorProperty("platform", "MacIntel");
    stubNavigatorProperty("maxTouchPoints", 2);
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBe("ios");
  });

  it("hides the ios flow for an embedded WKWebView user agent (no Safari token)", () => {
    stubUserAgent(WKWEBVIEW_UA);
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBeNull();
  });

  it("hides the ios flow for third-party iOS browsers (Chrome on WebKit)", () => {
    stubUserAgent(CHROME_IOS_UA);
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBeNull();
  });

  it("hides the ios flow for desktop-mode Chromium on iPad (bare Chrome/ token)", () => {
    stubUserAgent(IPAD_CHROME_DESKTOP_UA);
    stubNavigatorProperty("platform", "MacIntel");
    stubNavigatorProperty("maxTouchPoints", 2);
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBeNull();
  });

  it("survives a missing window.matchMedia entirely", () => {
    const original = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    registerRestore(() => {
      Object.defineProperty(window, "matchMedia", {
        value: original,
        configurable: true,
        writable: true,
      });
    });

    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.platform).toBeNull();
  });

  it("stays null when beforeinstallprompt lacks a prompt function", () => {
    const { result } = renderHook(() => usePwaInstall());
    const event = new Event("beforeinstallprompt");
    act(() => {
      window.dispatchEvent(event);
    });
    expect(result.current.platform).toBeNull();
  });
});

describe("PwaInstallSection component", () => {
  it("renders nothing in plain jsdom", () => {
    const { container } = render(createElement(PwaInstallSection));
    expect(container.firstChild).toBeNull();
  });

  it("shows the Install app button on Chromium and clears after acceptance", async () => {
    const { container } = render(createElement(PwaInstallSection));
    const mockPrompt = dispatchBeforeInstallPrompt();

    const button = screen.getByRole("button", { name: "Install app" });
    expect(button.classList.contains("min-h-11")).toBe(true);
    expect(screen.getByText("Install on this device")).toBeTruthy();

    await act(async () => {
      fireEvent.click(button);
    });

    expect(mockPrompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Install on this device")).toBeNull();
    expect(container.firstChild).toBeNull();
  });

  it("shows the iOS flow with an accessible 2-step dialog", async () => {
    stubUserAgent(IOS_UA);
    const { container } = render(createElement(PwaInstallSection));
    await expectNoA11yViolations(container);

    const button = screen.getByRole("button", { name: "Add to Home Screen" });
    expect(button.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(button);

    const dialog = screen.getByRole("dialog", {
      name: "Add Lesswear to your Home Screen",
    });
    const listItems = Array.from(dialog.querySelectorAll("ol > li"));
    expect(listItems).toHaveLength(2);
    expect(listItems[0]?.textContent).toBe(
      "Tap the Share button in the toolbar.",
    );
    expect(listItems[1]?.textContent).toBe(
      "Scroll down, then tap Add to Home Screen.",
    );

    await expectNoA11yViolations(document.body);
  });

  it("returns focus to the opener button when the iOS dialog closes", async () => {
    stubUserAgent(IOS_UA);
    render(createElement(PwaInstallSection));

    const button = screen.getByRole("button", { name: "Add to Home Screen" });
    // iOS Safari never focuses buttons on tap, so activeElement stays body
    // when the dialog opens — Radix's previouslyFocusedElement fallback is
    // useless there and the explicit onCloseAutoFocus must carry it.
    fireEvent.click(button);
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Radix FocusScope dispatches onCloseAutoFocus inside setTimeout(…, 0).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe("ReferenceView integration", () => {
  it("stays hidden in plain jsdom and appears on beforeinstallprompt", async () => {
    const defaultState = createDefaultState("mid-cool");
    const state: AppState = { ...defaultState, seeded: true };
    const onUpdateProfile = vi.fn();

    const { container } = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile,
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    expect(screen.queryByText("Install on this device")).toBeNull();
    await expectNoA11yViolations(container);

    const mockPrompt = dispatchBeforeInstallPrompt();
    const button = screen.getByRole("button", { name: "Install app" });
    expect(button.classList.contains("min-h-11")).toBe(true);
    expect(screen.getByText("Install on this device")).toBeTruthy();
    await expectNoA11yViolations(container);

    await act(async () => {
      fireEvent.click(button);
    });
    expect(mockPrompt).toHaveBeenCalledTimes(1);
    expect(onUpdateProfile).not.toHaveBeenCalled();
  });
});
