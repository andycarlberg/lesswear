import { describe, expect, it } from "vitest";
import {
  detectRemoteConflict,
  evaluateSyncStatus,
  type SyncStatus,
} from "@/lib/syncEngine";

interface StatusInput {
  configured: boolean;
  online: boolean;
  connected: boolean;
  hasRemoteFile: boolean;
  localDirty: boolean;
  remoteAhead: boolean;
}

function makeInput(overrides: Partial<StatusInput> = {}): StatusInput {
  return {
    configured: true,
    online: true,
    connected: true,
    hasRemoteFile: true,
    localDirty: false,
    remoteAhead: false,
    ...overrides,
  };
}

const ALL_STATUSES: SyncStatus[] = [
  "not-configured",
  "offline",
  "disconnected",
  "remote-ahead",
  "local-ahead",
  "synced",
];

describe("evaluateSyncStatus precedence", () => {
  it("reports not-configured before every other condition", () => {
    expect(evaluateSyncStatus(makeInput({ configured: false }))).toBe(
      "not-configured",
    );
    expect(
      evaluateSyncStatus(
        makeInput({
          configured: false,
          online: false,
          connected: false,
          hasRemoteFile: false,
          localDirty: true,
          remoteAhead: true,
        }),
      ),
    ).toBe("not-configured");
  });

  it("reports offline over connected states when unconfigured is false", () => {
    expect(evaluateSyncStatus(makeInput({ online: false }))).toBe("offline");
    expect(
      evaluateSyncStatus(
        makeInput({
          online: false,
          connected: true,
          localDirty: true,
          remoteAhead: true,
        }),
      ),
    ).toBe("offline");
  });

  it("reports disconnected over dirty and ahead flags", () => {
    expect(evaluateSyncStatus(makeInput({ connected: false }))).toBe(
      "disconnected",
    );
    expect(
      evaluateSyncStatus(
        makeInput({ connected: false, localDirty: true, remoteAhead: true }),
      ),
    ).toBe("disconnected");
  });

  it("reports remote-ahead over local-ahead when both are true", () => {
    expect(
      evaluateSyncStatus(makeInput({ remoteAhead: true, localDirty: true })),
    ).toBe("remote-ahead");
  });

  it("reports local-ahead when only local is dirty", () => {
    expect(evaluateSyncStatus(makeInput({ localDirty: true }))).toBe(
      "local-ahead",
    );
  });

  it("reports synced when nothing is pending", () => {
    expect(evaluateSyncStatus(makeInput())).toBe("synced");
  });

  it("reports local-ahead when connected but no remote copy exists yet", () => {
    expect(evaluateSyncStatus(makeInput({ hasRemoteFile: false }))).toBe(
      "local-ahead",
    );
  });

  it("never returns a status outside the SyncStatus union", () => {
    const booleans = [true, false];
    for (const configured of booleans) {
      for (const online of booleans) {
        for (const connected of booleans) {
          for (const hasRemoteFile of booleans) {
            for (const localDirty of booleans) {
              for (const remoteAhead of booleans) {
                const status = evaluateSyncStatus({
                  configured,
                  online,
                  connected,
                  hasRemoteFile,
                  localDirty,
                  remoteAhead,
                });
                expect(ALL_STATUSES).toContain(status);
              }
            }
          }
        }
      }
    }
  });
});

describe("detectRemoteConflict", () => {
  it("returns false when never synced (null)", () => {
    expect(detectRemoteConflict(null, "2026-12-07T10:00:00.000Z")).toBe(false);
  });

  it("returns false when the stamps match exactly", () => {
    const stamp = "2026-12-07T10:00:00.000Z";
    expect(detectRemoteConflict(stamp, stamp)).toBe(false);
  });

  it("returns true when the stamps differ", () => {
    expect(
      detectRemoteConflict(
        "2026-12-07T10:00:00.000Z",
        "2026-12-07T10:00:01.000Z",
      ),
    ).toBe(true);
  });
});
