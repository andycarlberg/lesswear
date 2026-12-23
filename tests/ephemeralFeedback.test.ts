import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEphemeralFeedback } from "@/hooks/useEphemeralFeedback";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Bare harness so the hook's timer contract is verified without the
 * unrelated Radix/jsdom timers a full sheet render leaves pending. */
function FeedbackHarness() {
  const { reportSuccess, feedback } = useEphemeralFeedback();
  return createElement(
    "button",
    { type: "button", onClick: () => reportSuccess("Copied.") },
    feedback ? feedback.text : "arm",
  );
}

describe("useEphemeralFeedback revert timer", () => {
  it("fires the revert timer two seconds after a successful report while mounted", async () => {
    vi.useFakeTimers();
    render(createElement(FeedbackHarness));

    fireEvent.click(screen.getByRole("button", { name: "arm" }));
    // Clean environment: the revert timer is the only pending timer, so
    // timer counts here identify THE feedback timer unambiguously.
    expect(vi.getTimerCount()).toBe(1);

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "arm" })).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels the pending revert timer on unmount", () => {
    vi.useFakeTimers();
    const { unmount } = render(createElement(FeedbackHarness));

    fireEvent.click(screen.getByRole("button", { name: "arm" }));
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    // React 18 swallows post-unmount state updates silently, so assert the
    // timer itself is gone — in this timer-only environment a zero count
    // proves the hook's unmount cleanup called clearTimeout.
    expect(vi.getTimerCount()).toBe(0);
  });
});
