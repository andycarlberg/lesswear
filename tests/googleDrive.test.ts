import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGoogleDriveProvider,
  DRIVE_SCOPE,
  FILE_MIME_TYPE,
  GIS_SCRIPT_URL,
  type GoogleCodeResponse,
  type GoogleTokenResponse,
  LIST_PAGE_SIZE,
  parseBrokerPath,
} from "@/lib/storageProviders/googleDrive";
import {
  DEFAULT_FILE_NAME,
  getStorageProvider,
  STORAGE_PROVIDERS,
} from "@/lib/storageProviders/index";
import type {
  RemoteFileRef,
  StorageProvider,
  StorageResult,
} from "@/types/storage";

import {
  GOOGLE_TOKEN_ENDPOINT,
  type GoogleAuthBrokerEnv,
  handleGoogleAuthRequest,
  REFRESH_COOKIE_NAME,
} from "../server/googleAuthBroker";

const BROKER_ENV: GoogleAuthBrokerEnv = {
  googleClientId: "test-client-id.apps.googleusercontent.com",
  googleClientSecret: "test-client-secret",
  allowedOrigin: "https://lesswear.example",
};

function installMockWebLocks(): { restore: () => void } {
  const queuesByName = new Map<string, Promise<unknown>>();
  const originalLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: <T>(name: string, callback: () => Promise<T>): Promise<T> => {
        const previous = queuesByName.get(name) ?? Promise.resolve();
        const run = previous.then(callback, callback);
        const settled = run.then(
          () => undefined,
          () => undefined,
        );
        queuesByName.set(name, settled);
        void settled.then(() => {
          if (queuesByName.get(name) === settled) {
            queuesByName.delete(name);
          }
        });
        return run;
      },
    },
  });
  return {
    restore: () => {
      if (originalLocks !== undefined) {
        Object.defineProperty(navigator, "locks", originalLocks);
      } else {
        delete (navigator as { locks?: unknown }).locks;
      }
    },
  };
}

interface RecordedRequest {
  url: string;
  init: RequestInit;
}

interface FakeTokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: GoogleTokenResponse) => void;
  error_callback?: (error: { type?: string }) => void;
}

const CLIENT_ID = "test-client-id.apps.googleusercontent.com";
const SAMPLE_REF: RemoteFileRef = {
  id: "file-123",
  name: DEFAULT_FILE_NAME,
  modifiedTime: "2026-12-01T00:00:00.000Z",
};

function fakeResponse(status: number, body: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => JSON.parse(body) as unknown,
  } as unknown as Response;
}

function makeFetch(responder: (url: string, init: RequestInit) => Response): {
  calls: RecordedRequest[];
  fetchImpl: typeof fetch;
} {
  const calls: RecordedRequest[] = [];
  const fetchImpl = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const resolvedInit = init ?? {};
      calls.push({ url, init: resolvedInit });
      return responder(url, resolvedInit);
    },
  );
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
}

/**
 * Installs a fake `google.accounts.oauth2` global. The fake token client
 * fires the captured config's `callback` / `error_callback` synchronously
 * from `requestAccessToken()`, mirroring real GIS resolution so tests need
 * no microtask flushing.
 */
type GisBehavior =
  { kind: "ok"; token: GoogleTokenResponse } | { kind: "error" };

function installFakeGis(behavior: GisBehavior): {
  configs: FakeTokenClientConfig[];
} {
  const configs: FakeTokenClientConfig[] = [];
  const fakeGoogle = {
    accounts: {
      oauth2: {
        initTokenClient: (config: FakeTokenClientConfig) => ({
          requestAccessToken: () => {
            configs.push(config);
            if (behavior.kind === "ok") {
              config.callback(behavior.token);
            } else {
              config.error_callback?.({ type: "popup_closed" });
            }
          },
        }),
        hasGrantedAllScopes: (
          response: GoogleTokenResponse,
          ...scopes: readonly string[]
        ): boolean =>
          scopes.every((scope) =>
            (response.scope ?? "").split(/\s+/).includes(scope),
          ),
      },
    },
  };
  Object.defineProperty(globalThis, "google", {
    configurable: true,
    value: fakeGoogle,
  });
  return { configs };
}

function loadGisScriptFake(): () => Promise<void> {
  return () => Promise.resolve();
}

/**
 * Installs a fake `google.accounts.oauth2` whose token client never fires
 * its callback on its own — tests capture the config and trigger the
 * callback manually to simulate late/aborted consent flows.
 */
function installManualGis(): { configs: FakeTokenClientConfig[] } {
  const configs: FakeTokenClientConfig[] = [];
  const fakeGoogle = {
    accounts: {
      oauth2: {
        initTokenClient: (config: FakeTokenClientConfig) => {
          configs.push(config);
          return { requestAccessToken: () => {} };
        },
        hasGrantedAllScopes: (
          response: GoogleTokenResponse,
          ...scopes: readonly string[]
        ): boolean =>
          scopes.every((scope) =>
            (response.scope ?? "").split(/\s+/).includes(scope),
          ),
      },
    },
  };
  Object.defineProperty(globalThis, "google", {
    configurable: true,
    value: fakeGoogle,
  });
  return { configs };
}

function expectCall(calls: RecordedRequest[], index: number): RecordedRequest {
  const call = calls[index];
  if (!call) {
    throw new Error(`Expected a recorded request at index ${index}`);
  }
  return call;
}

function expectAuthHeaders(
  init: RequestInit,
  expectedExtra: Record<string, string> = {},
): void {
  const headers = init.headers as Record<string, string>;
  expect(headers.Authorization).toBe("Bearer test-token");
  for (const [key, value] of Object.entries(expectedExtra)) {
    expect(headers[key]).toBe(value);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  const googleHolder = globalThis as { google?: unknown };
  delete googleHolder.google;
});

describe("provider registry", () => {
  it("exposes exactly the Google Drive provider and resolves it by id", () => {
    expect(STORAGE_PROVIDERS).toHaveLength(1);
    expect(STORAGE_PROVIDERS[0]?.id).toBe("google-drive");
    expect(STORAGE_PROVIDERS[0]?.label).toBe("Google Drive");
    expect(getStorageProvider("google-drive")?.id).toBe("google-drive");
    expect(
      getStorageProvider(
        "nope" as unknown as Parameters<typeof getStorageProvider>[0],
      ),
    ).toBeNull();
  });
});

describe("GIS constants", () => {
  it("uses the accounts.google.com script and drive.file scope", () => {
    expect(GIS_SCRIPT_URL).toBe("https://accounts.google.com/gsi/client");
    expect(DRIVE_SCOPE).toBe("https://www.googleapis.com/auth/drive.file");
  });
});

describe("configuration gating", () => {
  it("reports isConfigured false and connect() -> not-configured when the env var is unset", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", "");
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    expect(provider.isConfigured).toBe(false);
    const result = await provider.connect();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("not-configured");
    }
  });

  it("reports isConfigured true when the env var is set", () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    const provider = createGoogleDriveProvider();
    expect(provider.isConfigured).toBe(true);
  });
});

describe("connect()", () => {
  it("lazily loads GIS and initializes the token client with client id + drive scope", async () => {
    const loadGisScript = vi.fn(loadGisScriptFake());
    const provider = await connectedProvider(
      makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript,
    );
    expect(provider.id).toBe("google-drive");
    expect(loadGisScript).toHaveBeenCalledTimes(1);
  });

  it("resolves an auth error when the GIS error callback fires (popup dismissed)", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    installFakeGis({ kind: "error" });
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const result = await provider.connect();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
    }
  });

  it("resolves an auth error when the GIS callback carries an OAuth error response", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    installFakeGis({
      kind: "ok",
      token: { error: "access_denied", expires_in: 0 },
    });
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const result = await provider.connect();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
    }
    // No token was stored, so later calls still require connecting first.
    const list = await provider.listFiles();
    expect(list.ok).toBe(false);
    if (!list.ok) {
      expect(list.error.kind).toBe("auth");
    }
  });

  it("rejects sign-ins that did not grant the drive.file scope", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    installFakeGis({
      kind: "ok",
      token: {
        access_token: "limited-token",
        expires_in: 3600,
        scope: "email profile",
      },
    });
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const result = await provider.connect();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
      expect(result.error.message).toMatch(/Drive/);
    }
    const list = await provider.listFiles();
    expect(list.ok).toBe(false);
    if (!list.ok) {
      expect(list.error.kind).toBe("auth");
    }
  });

  it("cancels a connect whose sign-in script was still loading when disconnect ran", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    installFakeGis({
      kind: "ok",
      token: {
        access_token: "late-token",
        expires_in: 3600,
        scope: DRIVE_SCOPE,
      },
    });
    let releaseLoader: () => void = () => {};
    const loader = new Promise<void>((resolve) => {
      releaseLoader = resolve;
    });
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: () => loader,
    });

    const connectPromise = provider.connect();
    provider.disconnect();
    releaseLoader();

    const result = await connectPromise;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
      expect(result.error.message).toMatch(/cancelled/i);
    }
    // No token may be stored after an explicit disconnect.
    const list = await provider.listFiles();
    expect(list.ok).toBe(false);
    if (!list.ok) {
      expect(list.error.kind).toBe("auth");
    }
  });

  it("maps a rejected loadGisScript to a provider error instead of throwing", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: () => Promise.reject(new Error("offline")),
    });

    const result = await provider.connect();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("provider");
    }
  });
});

describe("token expiry", () => {
  it("returns an auth error for subsequent calls once the token has expired", async () => {
    const { provider, calls } = await connectWithToken({
      access_token: "test-token",
      expires_in: 0,
      scope: DRIVE_SCOPE,
    });

    const load = await provider.loadFile(SAMPLE_REF);
    expect(load.ok).toBe(false);
    if (!load.ok) {
      expect(load.error.kind).toBe("auth");
    }
    expect(calls).toHaveLength(0);

    expect((await provider.listFiles()).ok).toBe(false);
    expect((await provider.createFile("n", "{}")).ok).toBe(false);
    expect((await provider.saveFile(SAMPLE_REF, "{}")).ok).toBe(false);
  });
});

describe("driveFetch error mapping", () => {
  it.each([
    {
      label: "createFile",
      call: async (provider: StorageProvider) => provider.createFile("x", "{}"),
    },
    {
      label: "saveFile",
      call: async (provider: StorageProvider) =>
        provider.saveFile(SAMPLE_REF, "{}"),
    },
    {
      label: "loadFile",
      call: async (provider: StorageProvider) => provider.loadFile(SAMPLE_REF),
    },
    {
      label: "listFiles",
      call: async (provider: StorageProvider) => provider.listFiles(),
    },
  ])("$label maps TypeError to a network error", async ({ call }) => {
    const provider = await connectedProvider(
      makeFetch(() => {
        throw new TypeError("Failed to fetch");
      }).fetchImpl,
    );
    const result = await call(provider);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("network");
    }
  });

  it("maps 401 to an auth error prompting a reconnect", async () => {
    const provider = await connectedProvider(
      makeFetch(() => fakeResponse(401, "{}")).fetchImpl,
    );
    const result = await provider.listFiles();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
    }
  });

  it("maps 403 to an http error carrying the status instead of a reconnect prompt", async () => {
    for (const body of [
      JSON.stringify({
        error: { errors: [{ reason: "userRateLimitExceeded" }] },
      }),
      "not json",
    ]) {
      const provider = await connectedProvider(
        makeFetch(() => fakeResponse(403, body)).fetchImpl,
      );
      const result = await provider.listFiles();
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).not.toBe("auth");
        expect(result.error.kind).toBe("http");
        if (result.error.kind === "http") {
          expect(result.error.status).toBe(403);
        }
      }
    }
  });

  it("surfaces the Drive 403 error reason in the message when the body has one", async () => {
    const provider = await connectedProvider(
      makeFetch(() =>
        fakeResponse(
          403,
          JSON.stringify({
            error: { errors: [{ reason: "userRateLimitExceeded" }] },
          }),
        ),
      ).fetchImpl,
    );
    const result = await provider.listFiles();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toContain("userRateLimitExceeded");
    }
  });

  it("maps a 500 to an http error carrying the status", async () => {
    const provider = await connectedProvider(
      makeFetch(() => fakeResponse(500, "server error")).fetchImpl,
    );
    const result = await provider.listFiles();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("http");
      if (result.error.kind === "http") {
        expect(result.error.status).toBe(500);
      }
    }
  });

  it("maps a non-JSON response body to an invalid-file error", async () => {
    const provider = await connectedProvider(
      makeFetch(() => fakeResponse(200, "not json at all")).fetchImpl,
    );
    const result = await provider.saveFile(SAMPLE_REF, "{}");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-file");
    }
  });
});

describe("Drive v3 request shapes", () => {
  it("creates a file via multipart upload with lesswear appProperties metadata", async () => {
    const { provider, calls } = await connectedProviderWithCalls(() =>
      fakeResponse(200, JSON.stringify({ ...SAMPLE_REF })),
    );
    const payload = JSON.stringify({ schemaVersion: 1 });
    const result = await provider.createFile(DEFAULT_FILE_NAME, payload);

    expect(result.ok).toBe(true);
    const call = expectCall(calls, 0);
    expect(call.init.method).toBe("POST");
    expectAuthHeaders(call.init, {
      "Content-Type": "multipart/related; boundary=lesswear_upload_boundary",
    });
    expect(call.url).toBe(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime",
    );
    const body = String(call.init.body);
    expect(body).toContain(
      JSON.stringify({
        name: DEFAULT_FILE_NAME,
        mimeType: FILE_MIME_TYPE,
        appProperties: { app: "lesswear" },
      }),
    );
    expect(body).toContain(payload);
  });

  it("saves a file via uploadType=media PATCH and returns the updated modifiedTime", async () => {
    const nextModifiedTime = "2026-12-07T10:00:00.000Z";
    const { provider, calls } = await connectedProviderWithCalls(() =>
      fakeResponse(200, JSON.stringify({ modifiedTime: nextModifiedTime })),
    );
    const result = await provider.saveFile(SAMPLE_REF, '{"schemaVersion":1}');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        id: SAMPLE_REF.id,
        name: SAMPLE_REF.name,
        modifiedTime: nextModifiedTime,
      });
    }
    const call = expectCall(calls, 0);
    expect(call.init.method).toBe("PATCH");
    expect(call.url).toBe(
      `https://www.googleapis.com/upload/drive/v3/files/${SAMPLE_REF.id}?uploadType=media&fields=modifiedTime`,
    );
    expectAuthHeaders(call.init, { "Content-Type": FILE_MIME_TYPE });
    expect(call.init.body).toBe('{"schemaVersion":1}');
  });

  it("loads a file via GET ?alt=media and returns the raw text", async () => {
    const raw = '{"schemaVersion":1,"items":[]}';
    const { provider, calls } = await connectedProviderWithCalls(() =>
      fakeResponse(200, raw),
    );
    const result = await provider.loadFile(SAMPLE_REF);

    expect(result).toEqual({ ok: true, value: raw });
    const call = expectCall(calls, 0);
    expect(call.init.method).toBe("GET");
    expect(call.url).toBe(
      `https://www.googleapis.com/drive/v3/files/${SAMPLE_REF.id}?alt=media`,
    );
    expectAuthHeaders(call.init);
  });

  it("percent-encodes the file id in the saveFile and loadFile request paths", async () => {
    // A crafted id from lesswear:sync must never alter the request path.
    const craftedRef: RemoteFileRef = {
      id: "x/../../about?",
      name: DEFAULT_FILE_NAME,
      modifiedTime: "2026-12-01T00:00:00.000Z",
    };
    const { provider, calls } = await connectedProviderWithCalls(() =>
      fakeResponse(
        200,
        JSON.stringify({ modifiedTime: "2026-12-07T10:00:00.000Z" }),
      ),
    );

    await provider.saveFile(craftedRef, "{}");
    await provider.loadFile(craftedRef);

    expect(calls).toHaveLength(2);
    const encodedId = encodeURIComponent(craftedRef.id);
    expect(encodedId).toBe("x%2F..%2F..%2Fabout%3F");
    expect(expectCall(calls, 0).url).toBe(
      `https://www.googleapis.com/upload/drive/v3/files/${encodedId}?uploadType=media&fields=modifiedTime`,
    );
    expect(expectCall(calls, 1).url).toBe(
      `https://www.googleapis.com/drive/v3/files/${encodedId}?alt=media`,
    );
  });

  it("lists files with appProperties q filter, modifiedTime desc ordering, and page size", async () => {
    const remoteFiles = [
      {
        id: "a",
        name: DEFAULT_FILE_NAME,
        modifiedTime: "2026-12-07T09:00:00.000Z",
      },
      {
        id: "b",
        name: DEFAULT_FILE_NAME,
        modifiedTime: "2026-12-06T09:00:00.000Z",
      },
    ];
    const { provider, calls } = await connectedProviderWithCalls(() =>
      fakeResponse(200, JSON.stringify({ files: remoteFiles })),
    );
    const result = await provider.listFiles();

    expect(result).toEqual({ ok: true, value: remoteFiles });
    const call = expectCall(calls, 0);
    expect(call.init.method).toBe("GET");
    const url = new URL(call.url);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://www.googleapis.com/drive/v3/files",
    );
    expect(url.searchParams.get("q")).toBe(
      "appProperties has { key = 'app' and value = 'lesswear' } and trashed = false",
    );
    expect(url.searchParams.get("fields")).toBe(
      "files(id,name,modifiedTime),nextPageToken",
    );
    expect(url.searchParams.get("orderBy")).toBe("modifiedTime desc");
    expect(url.searchParams.get("pageSize")).toBe(String(LIST_PAGE_SIZE));
    expectAuthHeaders(call.init);
  });

  it("follows pagination and merges every page of files", async () => {
    const pageOne = {
      files: [
        {
          id: "page-one-file",
          name: DEFAULT_FILE_NAME,
          modifiedTime: "2026-12-05T00:00:00.000Z",
        },
      ],
      nextPageToken: "page-two-token",
    };
    const pageTwo = {
      files: [
        {
          id: "page-two-file",
          name: DEFAULT_FILE_NAME,
          modifiedTime: "2026-12-01T00:00:00.000Z",
        },
      ],
    };
    const pages = [
      fakeResponse(200, JSON.stringify(pageOne)),
      fakeResponse(200, JSON.stringify(pageTwo)),
    ];
    const { provider, calls } = await connectedProviderWithCalls(
      () => pages.shift() ?? fakeResponse(200, JSON.stringify({ files: [] })),
    );

    const result = await provider.listFiles();

    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: "page-one-file",
          name: DEFAULT_FILE_NAME,
          modifiedTime: "2026-12-05T00:00:00.000Z",
        },
        {
          id: "page-two-file",
          name: DEFAULT_FILE_NAME,
          modifiedTime: "2026-12-01T00:00:00.000Z",
        },
      ],
    });
    expect(calls).toHaveLength(2);
    const secondCall = expectCall(calls, 1);
    expect(new URL(secondCall.url).searchParams.get("pageToken")).toBe(
      "page-two-token",
    );
    expectAuthHeaders(secondCall.init);
  });

  it("rejects a malformed list response instead of returning loose shapes", async () => {
    const provider = await connectedProvider(
      makeFetch(() =>
        fakeResponse(200, JSON.stringify({ files: [{ id: "x" }] })),
      ).fetchImpl,
    );
    const result = await provider.listFiles();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("provider");
    }
  });

  it("sends Bearer auth on every drive call", async () => {
    const { provider, calls } = await connectedProviderWithCalls(() =>
      fakeResponse(200, JSON.stringify({ files: [] })),
    );
    await provider.listFiles();
    await provider.loadFile(SAMPLE_REF);
    for (const call of calls) {
      expectAuthHeaders(call.init);
    }
  });
});

describe("disconnect()", () => {
  it("clears the in-memory token so later calls require reconnect", async () => {
    const provider = await connectedProvider(
      makeFetch(() => fakeResponse(200, JSON.stringify({ files: [] })))
        .fetchImpl,
    );
    provider.disconnect();
    const result = await provider.listFiles();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
    }
  });

  it("settles a pending connect() as a cancelled auth failure", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    const { configs } = installManualGis();
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const connectPromise = provider.connect();
    // Wait until the sign-in request is actually pending before bailing out.
    await vi.waitFor(() => {
      if (configs.length === 0) {
        throw new Error("token client not initialized");
      }
    });
    provider.disconnect();
    const result = await connectPromise;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
    }
  });

  it("ignores a token response that arrives after disconnect", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    const { configs } = installManualGis();
    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const connectPromise = provider.connect();
    // The popup has not resolved yet: wait until the token client is ready.
    await vi.waitFor(() => {
      if (configs.length === 0) {
        throw new Error("token client not initialized");
      }
    });
    provider.disconnect();
    const settled = await connectPromise;
    expect(settled.ok).toBe(false);
    if (!settled.ok) {
      expect(settled.error.kind).toBe("auth");
    }

    // The popup finishes consent afterwards: the late token must be dropped.
    configs[0]?.callback({
      access_token: "late-token",
      expires_in: 3600,
      scope: DRIVE_SCOPE,
    });
    const list: StorageResult<readonly RemoteFileRef[]> =
      await provider.listFiles();
    expect(list.ok).toBe(false);
    if (!list.ok) {
      expect(list.error.kind).toBe("auth");
    }
  });
});

async function connectedProvider(
  fetchImpl: typeof fetch,
  loadGisScript?: () => Promise<void>,
): Promise<StorageProvider> {
  const provider = await connectProvider(fetchImpl, loadGisScript);
  if (!provider.ok) {
    throw new Error("Expected connect() to succeed");
  }
  return provider.value;
}

async function connectedProviderWithCalls(
  responder: () => Response,
): Promise<{ provider: StorageProvider; calls: RecordedRequest[] }> {
  const { calls, fetchImpl } = makeFetch(responder);
  const provider = await connectedProvider(fetchImpl);
  return { provider, calls };
}

/**
 * Connects a fresh provider through the fake GIS flow, asserting the captured
 * token-client config (a 0 `expires_in` token simulates an already-expired
 * token).
 */
async function connectProvider(
  fetchImpl: typeof fetch,
  loadGisScript?: () => Promise<void>,
): Promise<{ ok: true; value: StorageProvider } | { ok: false }> {
  vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
  const { configs } = installFakeGis({
    kind: "ok",
    token: {
      access_token: "test-token",
      expires_in: 3600,
      scope: DRIVE_SCOPE,
    },
  });
  const provider = createGoogleDriveProvider({
    fetchImpl,
    loadGisScript: loadGisScript ?? loadGisScriptFake(),
  });

  const result = await provider.connect();
  const config = configs[0];
  if (!config) {
    throw new Error("Expected initTokenClient to be called");
  }
  expect(config.client_id).toBe(CLIENT_ID);
  expect(config.scope).toBe(DRIVE_SCOPE);
  return result.ok ? { ok: true, value: provider } : { ok: false };
}

async function connectWithToken(
  token: GoogleTokenResponse,
): Promise<{ provider: StorageProvider; calls: RecordedRequest[] }> {
  vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
  installFakeGis({ kind: "ok", token: { ...token, scope: DRIVE_SCOPE } });
  const { calls, fetchImpl } = makeFetch(() => fakeResponse(200, "{}"));
  const provider = createGoogleDriveProvider({
    fetchImpl,
    loadGisScript: loadGisScriptFake(),
  });

  const result = await provider.connect();
  if (!result.ok) {
    throw new Error("Expected connect() to succeed even with an expired token");
  }
  return { provider, calls };
}

interface FakeCodeClientConfig {
  client_id: string;
  scope: string;
  ux_mode: "popup";
  callback: (response: GoogleCodeResponse) => void;
  error_callback?: (error: { type?: string }) => void;
}

type GisCodeBehavior =
  | { kind: "ok"; code: GoogleCodeResponse }
  | { kind: "error" }
  | { kind: "manual" };

function installFakeCodeGis(behavior: GisCodeBehavior): {
  codeConfigs: FakeCodeClientConfig[];
  initTokenClientSpy: ReturnType<typeof vi.fn>;
} {
  const codeConfigs: FakeCodeClientConfig[] = [];
  const initTokenClientSpy = vi.fn();
  const fakeGoogle = {
    accounts: {
      oauth2: {
        initTokenClient: initTokenClientSpy,
        initCodeClient: (config: FakeCodeClientConfig) => ({
          requestCode: () => {
            codeConfigs.push(config);
            if (behavior.kind === "ok") {
              config.callback(behavior.code);
            } else if (behavior.kind === "error") {
              config.error_callback?.({ type: "popup_closed" });
            }
          },
        }),
        hasGrantedAllScopes: (
          response: GoogleTokenResponse | GoogleCodeResponse,
          ...scopes: readonly string[]
        ): boolean =>
          scopes.every((scope) =>
            (response.scope ?? "").split(/\s+/).includes(scope),
          ),
      },
    },
  };
  Object.defineProperty(globalThis, "google", {
    configurable: true,
    value: fakeGoogle,
  });
  return { codeConfigs, initTokenClientSpy };
}

const BROKER_PATH = "/api/auth/google";

describe("parseBrokerPath", () => {
  it("returns configured: false for undefined or blank strings", () => {
    expect(parseBrokerPath(undefined)).toEqual({ configured: false });
    expect(parseBrokerPath("")).toEqual({ configured: false });
    expect(parseBrokerPath("   ")).toEqual({ configured: false });
  });

  it("accepts same-origin paths, trims whitespace, and strips trailing slashes", () => {
    expect(parseBrokerPath("/api/auth/google")).toEqual({
      configured: true,
      ok: true,
      basePath: "/api/auth/google",
    });
    expect(parseBrokerPath("  /api/auth/google/  ")).toEqual({
      configured: true,
      ok: true,
      basePath: "/api/auth/google",
    });
    expect(parseBrokerPath("/api/auth/google///")).toEqual({
      configured: true,
      ok: true,
      basePath: "/api/auth/google",
    });
  });

  it("rejects protocol-relative, cross-origin, backslash, query/fragment, root, and relative paths", () => {
    for (const invalid of [
      "//evil.example/auth",
      "///evil.example/auth",
      String.raw`/\evil.example`,
      "/\t/evil.example",
      "/..//evil.example",
      "/api/auth/google?x=1",
      "/api/auth/google#frag",
      "/custom/google",
      "/",
      "https://evil.example/api/auth/google",
      "http://evil.example/api/auth/google",
      "api/auth/google",
    ]) {
      const parsed = parseBrokerPath(invalid);
      expect(parsed.configured, invalid).toBe(true);
      if (parsed.configured) {
        expect(parsed.ok, invalid).toBe(false);
      }
    }
  });
});

describe("broker mode configuration and fallback", () => {
  it("rejects invalid cross-origin broker paths in connect() and restoreSession() without calling fetch", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    for (const invalid of [
      "//evil.example/auth",
      "https://evil.example/auth",
    ]) {
      vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", invalid);
      const { calls, fetchImpl } = makeFetch(() => fakeResponse(200, "{}"));
      const loadGisScript = vi.fn(loadGisScriptFake());
      const provider = createGoogleDriveProvider({ fetchImpl, loadGisScript });

      expect(provider.isConfigured, invalid).toBe(false);

      const connectResult = await provider.connect();
      expect(connectResult.ok).toBe(false);
      if (!connectResult.ok) {
        expect(connectResult.error.kind).toBe("not-configured");
      }

      const restoreResult = await provider.restoreSession?.();
      expect(restoreResult?.ok).toBe(false);
      if (restoreResult && !restoreResult.ok) {
        expect(restoreResult.error.kind).toBe("not-configured");
      }

      provider.disconnect();
      expect(loadGisScript).not.toHaveBeenCalled();
      expect(calls).toHaveLength(0);
    }
  });

  it("preserves static GIS initTokenClient flow and returns not-configured from restoreSession when broker path is unset", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", "");
    const { calls, fetchImpl } = makeFetch(() => fakeResponse(200, "{}"));
    const provider = await connectedProvider(fetchImpl);

    const restoreResult = await provider.restoreSession?.();
    expect(restoreResult?.ok).toBe(false);
    if (restoreResult && !restoreResult.ok) {
      expect(restoreResult.error.kind).toBe("not-configured");
    }

    provider.disconnect();
    expect(calls).toHaveLength(0);
  });
});

describe("broker mode connect() via initCodeClient + /exchange", () => {
  it("uses initCodeClient with ux_mode popup, posts code to /exchange, and uses the returned token for Drive calls", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", `${BROKER_PATH}/`);
    const { codeConfigs, initTokenClientSpy } = installFakeCodeGis({
      kind: "ok",
      code: { code: "auth-code-123", scope: DRIVE_SCOPE },
    });
    const { calls, fetchImpl } = makeFetch((url) => {
      if (url === `${BROKER_PATH}/exchange`) {
        return fakeResponse(
          200,
          JSON.stringify({ access_token: "broker-token", expires_in: 3600 }),
        );
      }
      return fakeResponse(200, JSON.stringify({ files: [SAMPLE_REF] }));
    });
    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    expect(provider.isConfigured).toBe(true);
    const connected = await provider.connect();
    expect(connected).toEqual({ ok: true, value: null });
    expect(initTokenClientSpy).not.toHaveBeenCalled();
    expect(codeConfigs).toHaveLength(1);
    expect(codeConfigs[0]?.client_id).toBe(CLIENT_ID);
    expect(codeConfigs[0]?.scope).toBe(DRIVE_SCOPE);
    expect(codeConfigs[0]?.ux_mode).toBe("popup");

    const exchangeCall = expectCall(calls, 0);
    expect(exchangeCall.url).toBe(`${BROKER_PATH}/exchange`);
    expect(exchangeCall.init.method).toBe("POST");
    expect(exchangeCall.init.credentials).toBe("same-origin");
    expect(
      (exchangeCall.init.headers as Record<string, string>)["Content-Type"],
    ).toBe("application/json");
    const exchangeBody = JSON.parse(String(exchangeCall.init.body)) as {
      code?: unknown;
      session_id?: unknown;
    };
    expect(exchangeBody.code).toBe("auth-code-123");
    expect(typeof exchangeBody.session_id).toBe("string");
    expect((exchangeBody.session_id as string).length).toBeGreaterThan(0);

    const listResult = await provider.listFiles();
    expect(listResult).toEqual({ ok: true, value: [SAMPLE_REF] });
    const driveCall = expectCall(calls, 1);
    expect(
      (driveCall.init.headers as Record<string, string>).Authorization,
    ).toBe("Bearer broker-token");
  });

  it("proceeds to /exchange when code response omits scope, and rejects when granted scope excludes drive.file", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({ kind: "ok", code: { code: "no-scope-code" } });
    const okFetch = makeFetch(() =>
      fakeResponse(
        200,
        JSON.stringify({ access_token: "broker-token", expires_in: 3600 }),
      ),
    );
    const okProvider = createGoogleDriveProvider({
      fetchImpl: okFetch.fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });
    expect(await okProvider.connect()).toEqual({ ok: true, value: null });
    expect(okFetch.calls).toHaveLength(1);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "limited-code", scope: "email profile" },
    });
    const deniedFetch = makeFetch(() => fakeResponse(200, "{}"));
    const deniedProvider = createGoogleDriveProvider({
      fetchImpl: deniedFetch.fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });
    const denied = await deniedProvider.connect();
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error.kind).toBe("auth");
    }
    expect(deniedFetch.calls).toHaveLength(0);
  });

  it("drops an in-flight /exchange token if disconnect() is called before /exchange resolves", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);
    installFakeCodeGis({
      kind: "ok",
      code: { code: "auth-code-race", scope: DRIVE_SCOPE },
    });

    let resolveExchange: (res: Response) => void = () => {};
    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/exchange`) {
        return new Promise<Response>((resolve) => {
          resolveExchange = resolve;
        });
      }
      return Promise.resolve(
        fakeResponse(200, JSON.stringify({ revoked: true })),
      );
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const connectPromise = provider.connect();
    await vi.waitFor(() => {
      expect(fetchImpl).toHaveBeenCalledWith(
        `${BROKER_PATH}/exchange`,
        expect.objectContaining({ method: "POST" }),
      );
    });

    provider.disconnect();
    resolveExchange(
      fakeResponse(
        200,
        JSON.stringify({
          access_token: "late-exchange-token",
          expires_in: 3600,
        }),
      ),
    );

    const connectResult = await connectPromise;
    expect(connectResult.ok).toBe(false);
    if (!connectResult.ok) {
      expect(connectResult.error.kind).toBe("auth");
    }
  });
});

describe("broker mode restoreSession() and proactive refresh", () => {
  it("coalesces concurrent restoreSession() calls into one POST /refresh and allows subsequent refreshes", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    let resolveRefresh: (res: Response) => void = () => {};
    let refreshCount = 0;
    const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/refresh`) {
        refreshCount += 1;
        expect(init?.method).toBe("POST");
        expect(init?.credentials).toBe("same-origin");
        if (refreshCount === 1) {
          return new Promise<Response>((resolve) => {
            resolveRefresh = resolve;
          });
        }
        return Promise.resolve(
          fakeResponse(
            200,
            JSON.stringify({ access_token: "refreshed-2", expires_in: 3600 }),
          ),
        );
      }
      return Promise.resolve(fakeResponse(200, JSON.stringify({ files: [] })));
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const p1 = provider.restoreSession?.();
    const p2 = provider.restoreSession?.();
    expect(p1).toBe(p2);
    expect(refreshCount).toBe(1);

    resolveRefresh(
      fakeResponse(
        200,
        JSON.stringify({ access_token: "refreshed-1", expires_in: 3600 }),
      ),
    );
    expect(await p1).toEqual({ ok: true, value: null });
    expect(await p2).toEqual({ ok: true, value: null });

    // A later restoreSession starts a new /refresh request.
    expect(await provider.restoreSession?.()).toEqual({
      ok: true,
      value: null,
    });
    expect(refreshCount).toBe(2);
  });

  it("maps /refresh errors to auth, network, and provider kinds", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    for (const scenario of [
      {
        label: "401 unauthorized",
        responder: () =>
          fakeResponse(
            401,
            JSON.stringify({ error: "Missing refresh session." }),
          ),
        expectedKind: "auth",
      },
      {
        label: "502 upstream error",
        responder: () =>
          fakeResponse(502, JSON.stringify({ error: "Token refresh failed." })),
        expectedKind: "provider",
      },
      {
        label: "malformed payload",
        responder: () => fakeResponse(200, JSON.stringify({ nope: true })),
        expectedKind: "provider",
      },
      {
        label: "network error",
        responder: () => {
          throw new TypeError("Failed to fetch");
        },
        expectedKind: "network",
      },
    ] as const) {
      const { fetchImpl } = makeFetch(scenario.responder);
      const provider = createGoogleDriveProvider({ fetchImpl });
      const result = await provider.restoreSession?.();
      expect(result?.ok, scenario.label).toBe(false);
      if (result && !result.ok) {
        expect(result.error.kind, scenario.label).toBe(scenario.expectedKind);
      }
    }
  });

  it("proactively refreshes before createFile, saveFile, loadFile, and listFiles when missing or within 60s of expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    let tokenSeq = 0;
    const { calls, fetchImpl } = makeFetch((url) => {
      if (url === `${BROKER_PATH}/refresh`) {
        tokenSeq += 1;
        return fakeResponse(
          200,
          JSON.stringify({
            access_token: `token-${tokenSeq}`,
            expires_in: 120,
          }),
        );
      }
      if (url.includes("uploadType=multipart")) {
        return fakeResponse(200, JSON.stringify(SAMPLE_REF));
      }
      if (url.includes("uploadType=media")) {
        return fakeResponse(
          200,
          JSON.stringify({ modifiedTime: SAMPLE_REF.modifiedTime }),
        );
      }
      if (url.includes("alt=media")) {
        return fakeResponse(200, "{}");
      }
      return fakeResponse(200, JSON.stringify({ files: [SAMPLE_REF] }));
    });

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    // Missing token -> triggers /refresh then listFiles.
    expect((await provider.listFiles()).ok).toBe(true);
    expect(expectCall(calls, 0).url).toBe(`${BROKER_PATH}/refresh`);
    expect(
      (expectCall(calls, 1).init.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer token-1");

    // 59s elapsed (61s left, outside 60s window) -> reuses token-1 without /refresh.
    vi.advanceTimersByTime(59_000);
    expect((await provider.loadFile(SAMPLE_REF)).ok).toBe(true);
    expect(calls).toHaveLength(3);
    expect(
      (expectCall(calls, 2).init.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer token-1");

    // 1 more second (60s elapsed, 60s left -> within 60s buffer) -> refreshes to token-2.
    vi.advanceTimersByTime(1_000);
    expect((await provider.createFile(DEFAULT_FILE_NAME, "{}")).ok).toBe(true);
    expect(expectCall(calls, 3).url).toBe(`${BROKER_PATH}/refresh`);
    expect(
      (expectCall(calls, 4).init.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer token-2");

    // Advance 61s again -> saveFile triggers /refresh to token-3.
    vi.advanceTimersByTime(61_000);
    expect((await provider.saveFile(SAMPLE_REF, "{}")).ok).toBe(true);
    expect(expectCall(calls, 5).url).toBe(`${BROKER_PATH}/refresh`);
    expect(
      (expectCall(calls, 6).init.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer token-3");
  });

  it("aborts Drive calls and returns the restoreSession error when proactive refresh fails", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    const { calls, fetchImpl } = makeFetch(() =>
      fakeResponse(401, JSON.stringify({ error: "Session expired." })),
    );
    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    for (const op of [
      provider.listFiles(),
      provider.createFile(DEFAULT_FILE_NAME, "{}"),
      provider.saveFile(SAMPLE_REF, "{}"),
      provider.loadFile(SAMPLE_REF),
    ]) {
      const res = await op;
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.kind).toBe("auth");
      }
    }
    expect(calls.every((c) => c.url === `${BROKER_PATH}/refresh`)).toBe(true);
  });

  it("fires best-effort POST /revoke on disconnect() without throwing on rejection", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    const revokeCalls: RecordedRequest[] = [];
    const rejectingFetch = vi.fn(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : String(input);
        revokeCalls.push({ url, init: init ?? {} });
        return Promise.reject(new Error("network down"));
      },
    ) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({ fetchImpl: rejectingFetch });
    expect(() => provider.disconnect()).not.toThrow();
    expect(revokeCalls).toHaveLength(1);
    expect(revokeCalls[0]?.url).toBe(`${BROKER_PATH}/revoke`);
    expect(revokeCalls[0]?.init.method).toBe("POST");
    expect(revokeCalls[0]?.init.credentials).toBe("same-origin");

    // Flush microtasks to verify no unhandled rejection occurs.
    await Promise.resolve();
  });

  it("drops a late /refresh token when disconnect() runs while restoreSession() is in flight", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    let resolveRefresh: (res: Response) => void = () => {};
    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/refresh`) {
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      return Promise.resolve(
        fakeResponse(200, JSON.stringify({ revoked: true })),
      );
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({ fetchImpl });
    const restorePromise = provider.restoreSession?.();
    provider.disconnect();
    resolveRefresh(
      fakeResponse(
        200,
        JSON.stringify({
          access_token: "stale-refresh-token",
          expires_in: 3600,
        }),
      ),
    );

    const restoreResult = await restorePromise;
    expect(restoreResult?.ok).toBe(false);
    if (restoreResult && !restoreResult.ok) {
      expect(restoreResult.error.kind).toBe("auth");
    }
  });

  it("invalidates an earlier in-flight restoreSession() when explicit connect() starts", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "account-b-code", scope: DRIVE_SCOPE },
    });

    let resolveRefresh: (res: Response) => void = () => {};
    const authHeadersSeen: string[] = [];
    const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/refresh`) {
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      if (url === `${BROKER_PATH}/exchange`) {
        return Promise.resolve(
          fakeResponse(
            200,
            JSON.stringify({
              access_token: "account-b-token",
              expires_in: 3600,
            }),
          ),
        );
      }
      const headers = init?.headers as Record<string, string> | undefined;
      if (headers?.Authorization) {
        authHeadersSeen.push(headers.Authorization);
      }
      return Promise.resolve(fakeResponse(200, JSON.stringify({ files: [] })));
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const restorePromise = provider.restoreSession?.();
    await vi.waitFor(() => {
      expect(fetchImpl).toHaveBeenCalledWith(
        `${BROKER_PATH}/refresh`,
        expect.anything(),
      );
    });

    // Explicit sign-in starts for account B while account A's /refresh is pending.
    const connectPromise = provider.connect();

    // Delayed account A /refresh resolves first; it must not install A's token.
    resolveRefresh(
      fakeResponse(
        200,
        JSON.stringify({ access_token: "account-a-token", expires_in: 3600 }),
      ),
    );
    const restoreResult = await restorePromise;
    expect(restoreResult?.ok).toBe(false);
    expect(await connectPromise).toEqual({ ok: true, value: null });

    expect((await provider.listFiles()).ok).toBe(true);
    expect(authHeadersSeen).toEqual(["Bearer account-b-token"]);
  });

  it("serializes /revoke after an in-flight /exchange and orders a later /exchange after /revoke", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "auth-code-serial", scope: DRIVE_SCOPE },
    });

    const events: string[] = [];
    let resolveExchange1: (res: Response) => void = () => {};
    let resolveRevoke: (res: Response) => void = () => {};
    let exchangeCount = 0;

    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/exchange`) {
        exchangeCount += 1;
        const idx = exchangeCount;
        events.push(`exchange-${idx}:start`);
        if (idx === 1) {
          return new Promise<Response>((resolve) => {
            resolveExchange1 = (res) => {
              events.push(`exchange-${idx}:end`);
              resolve(res);
            };
          });
        }
        events.push(`exchange-${idx}:end`);
        return Promise.resolve(
          fakeResponse(
            200,
            JSON.stringify({ access_token: "token-2", expires_in: 3600 }),
          ),
        );
      }
      if (url === `${BROKER_PATH}/revoke`) {
        events.push("revoke:start");
        return new Promise<Response>((resolve) => {
          resolveRevoke = (res) => {
            events.push("revoke:end");
            resolve(res);
          };
        });
      }
      return Promise.resolve(fakeResponse(200, JSON.stringify({ files: [] })));
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    // 1. Start connect() so exchange-1 is in flight, then disconnect() synchronously.
    const connect1 = provider.connect();
    await vi.waitFor(() => {
      expect(events).toEqual(["exchange-1:start"]);
    });

    provider.disconnect();
    // /revoke must wait behind in-flight /exchange-1.
    expect(events).toEqual(["exchange-1:start"]);

    resolveExchange1(
      fakeResponse(
        200,
        JSON.stringify({ access_token: "token-1", expires_in: 3600 }),
      ),
    );
    expect((await connect1).ok).toBe(false);

    // /revoke starts only after /exchange-1 settled.
    await vi.waitFor(() => {
      expect(events).toEqual([
        "exchange-1:start",
        "exchange-1:end",
        "revoke:start",
      ]);
    });

    // 2. Start a second connect() while /revoke is still in flight; exchange-2 waits.
    const connect2 = provider.connect();
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual([
      "exchange-1:start",
      "exchange-1:end",
      "revoke:start",
    ]);

    resolveRevoke(fakeResponse(200, JSON.stringify({ revoked: true })));
    expect(await connect2).toEqual({ ok: true, value: null });
    expect(events).toEqual([
      "exchange-1:start",
      "exchange-1:end",
      "revoke:start",
      "revoke:end",
      "exchange-2:start",
      "exchange-2:end",
    ]);
  });

  it("ignores stale GIS code-client callbacks from a disconnected flow A after flow B starts", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);
    const { codeConfigs } = installFakeCodeGis({ kind: "manual" });

    const exchangeBodies: string[] = [];
    const { fetchImpl } = makeFetch((url, init) => {
      if (url === `${BROKER_PATH}/exchange`) {
        exchangeBodies.push(String(init.body));
        return fakeResponse(
          200,
          JSON.stringify({
            access_token: "token-b",
            expires_in: 3600,
            session_id: "sid-b",
          }),
        );
      }
      return fakeResponse(200, JSON.stringify({ revoked: true }));
    });

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const connectA = provider.connect();
    await vi.waitFor(() => {
      expect(codeConfigs).toHaveLength(1);
    });

    provider.disconnect();
    expect((await connectA).ok).toBe(false);

    let settledB = false;
    const connectB = provider.connect().then((res) => {
      settledB = true;
      return res;
    });
    await vi.waitFor(() => {
      expect(codeConfigs).toHaveLength(2);
    });

    // Late completion or error from flow A's popup must never resolve or reject flow B.
    codeConfigs[0]?.callback({ code: "code-a", scope: DRIVE_SCOPE });
    codeConfigs[0]?.error_callback?.({ type: "popup_closed" });
    await Promise.resolve();
    await Promise.resolve();
    expect(settledB).toBe(false);
    expect(exchangeBodies).toEqual([]);

    // Completing flow B resolves cleanly with B's code.
    codeConfigs[1]?.callback({ code: "code-b", scope: DRIVE_SCOPE });
    expect(await connectB).toEqual({ ok: true, value: null });
    expect(exchangeBodies).toHaveLength(1);
    const parsedExchangeBody = JSON.parse(exchangeBodies[0] ?? "{}") as {
      code?: unknown;
      session_id?: unknown;
    };
    expect(parsedExchangeBody.code).toBe("code-b");
    expect(typeof parsedExchangeBody.session_id).toBe("string");
    expect((parsedExchangeBody.session_id as string).length).toBeGreaterThan(0);
  });

  it("ignores stale GIS token-client callbacks from a disconnected flow A after flow B starts", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    const { configs } = installManualGis();
    const { calls, fetchImpl } = makeFetch(() =>
      fakeResponse(200, JSON.stringify({ files: [] })),
    );
    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const connectA = provider.connect();
    await vi.waitFor(() => {
      expect(configs).toHaveLength(1);
    });
    provider.disconnect();
    expect((await connectA).ok).toBe(false);

    let settledB = false;
    const connectB = provider.connect().then((res) => {
      settledB = true;
      return res;
    });
    await vi.waitFor(() => {
      expect(configs).toHaveLength(2);
    });

    configs[0]?.callback({
      access_token: "token-a",
      expires_in: 3600,
      scope: DRIVE_SCOPE,
    });
    configs[0]?.error_callback?.({ type: "popup_closed" });
    await Promise.resolve();
    expect(settledB).toBe(false);

    configs[1]?.callback({
      access_token: "token-b",
      expires_in: 3600,
      scope: DRIVE_SCOPE,
    });
    expect(await connectB).toEqual({ ok: true, value: null });
    expect((await provider.listFiles()).ok).toBe(true);
    expect(
      (expectCall(calls, 0).init.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer token-b");
  });

  it("keeps silent refresh bound to the connected session identity and rejects cross-account refresh", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "code-a", scope: DRIVE_SCOPE },
    });

    let refreshSessionToReturn = "sid-a";
    let refreshTokenToReturn = "token-a-refreshed";
    const refreshBodies: string[] = [];
    const driveCalls: RecordedRequest[] = [];

    const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/exchange`) {
        return Promise.resolve(
          fakeResponse(
            200,
            JSON.stringify({
              access_token: "token-a",
              expires_in: 120,
              session_id: "sid-a",
            }),
          ),
        );
      }
      if (url === `${BROKER_PATH}/refresh`) {
        refreshBodies.push(String(init?.body ?? ""));
        return Promise.resolve(
          fakeResponse(
            200,
            JSON.stringify({
              access_token: refreshTokenToReturn,
              expires_in: 120,
              session_id: refreshSessionToReturn,
            }),
          ),
        );
      }
      driveCalls.push({ url, init: init ?? {} });
      return Promise.resolve(
        fakeResponse(
          200,
          JSON.stringify({ modifiedTime: SAMPLE_REF.modifiedTime }),
        ),
      );
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });
    expect(await provider.connect()).toEqual({ ok: true, value: null });

    // Same session_id succeeds and updates the token automatically.
    vi.advanceTimersByTime(61_000);
    expect((await provider.saveFile(SAMPLE_REF, "{}")).ok).toBe(true);
    expect(refreshBodies).toEqual([JSON.stringify({ session_id: "sid-a" })]);
    expect(driveCalls).toHaveLength(1);
    expect(
      (expectCall(driveCalls, 0).init.headers as Record<string, string>)
        .Authorization,
    ).toBe("Bearer token-a-refreshed");

    // Another tab replaces the cookie with account B (`sid-b`).
    refreshSessionToReturn = "sid-b";
    refreshTokenToReturn = "token-b";
    vi.advanceTimersByTime(61_000);

    const saveResult = await provider.saveFile(SAMPLE_REF, "{}");
    expect(saveResult.ok).toBe(false);
    if (!saveResult.ok) {
      expect(saveResult.error.kind).toBe("auth");
    }
    // Account B's token was never installed and Drive was never touched.
    expect(driveCalls).toHaveLength(1);

    // Subsequent calls also stay unauthenticated until explicit reconnect.
    const nextList = await provider.listFiles();
    expect(nextList.ok).toBe(false);
    if (!nextList.ok) {
      expect(nextList.error.kind).toBe("auth");
    }
  });

  it("coordinates broker cookie mutations across provider instances via navigator.locks and sends session_id on revoke", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "code-cross-tab", scope: DRIVE_SCOPE },
    });

    const locksMock = installMockWebLocks();

    try {
      // Verify the mock preserves per-name queues: equal names serialize,
      // while distinct lock names proceed independently.
      const lockTrace: string[] = [];
      let releaseFirstSame: () => void = () => {};
      const firstSame = navigator.locks.request("lock-a", () => {
        lockTrace.push("a1:start");
        return new Promise<void>((resolve) => {
          releaseFirstSame = () => {
            lockTrace.push("a1:end");
            resolve();
          };
        });
      });
      const secondSame = navigator.locks.request("lock-a", async () => {
        lockTrace.push("a2:run");
      });
      const distinctLock = navigator.locks.request("lock-b", async () => {
        lockTrace.push("b1:run");
      });
      await distinctLock;
      expect(lockTrace).toEqual(["a1:start", "b1:run"]);
      releaseFirstSame();
      await Promise.all([firstSame, secondSame]);
      expect(lockTrace).toEqual(["a1:start", "b1:run", "a1:end", "a2:run"]);

      const events: string[] = [];
      let resolveRevoke: (res: Response) => void = () => {};
      let exchangeSeq = 0;

      const fetchImpl = vi.fn(
        (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === "string" ? input : String(input);
          if (url === `${BROKER_PATH}/exchange`) {
            exchangeSeq += 1;
            const seq = exchangeSeq;
            events.push(`exchange-${seq}`);
            return Promise.resolve(
              fakeResponse(
                200,
                JSON.stringify({
                  access_token: `token-${seq}`,
                  expires_in: 3600,
                  session_id: `sid-${seq}`,
                }),
              ),
            );
          }
          if (url === `${BROKER_PATH}/revoke`) {
            events.push(`revoke:${String(init?.body ?? "")}`);
            return new Promise<Response>((resolve) => {
              resolveRevoke = (res) => {
                events.push("revoke:end");
                resolve(res);
              };
            });
          }
          return Promise.resolve(fakeResponse(200, "{}"));
        },
      ) as unknown as typeof fetch;

      const tabA = createGoogleDriveProvider({
        fetchImpl,
        loadGisScript: loadGisScriptFake(),
      });
      const tabB = createGoogleDriveProvider({
        fetchImpl,
        loadGisScript: loadGisScriptFake(),
      });

      expect(await tabA.connect()).toEqual({ ok: true, value: null });
      tabA.disconnect();
      await vi.waitFor(() => {
        expect(events).toEqual([
          "exchange-1",
          `revoke:${JSON.stringify({ session_id: "sid-1" })}`,
        ]);
      });

      const tabBConnect = tabB.connect();
      await Promise.resolve();
      await Promise.resolve();
      // Tab B's /exchange waits behind Tab A's in-flight /revoke across instances.
      expect(events).toEqual([
        "exchange-1",
        `revoke:${JSON.stringify({ session_id: "sid-1" })}`,
      ]);

      resolveRevoke(fakeResponse(200, JSON.stringify({ revoked: true })));
      expect(await tabBConnect).toEqual({ ok: true, value: null });
      expect(events).toEqual([
        "exchange-1",
        `revoke:${JSON.stringify({ session_id: "sid-1" })}`,
        "revoke:end",
        "exchange-2",
      ]);
    } finally {
      locksMock.restore();
    }
  });

  it("validates CodeResponse scope directly without calling GIS hasGrantedAllScopes", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    const hasGrantedAllScopesSpy = vi.fn(() => false);
    Object.defineProperty(globalThis, "google", {
      configurable: true,
      value: {
        accounts: {
          oauth2: {
            initTokenClient: vi.fn(),
            initCodeClient: (config: FakeCodeClientConfig) => ({
              requestCode: () => {
                config.callback({ code: "code-123", scope: DRIVE_SCOPE });
              },
            }),
            hasGrantedAllScopes: hasGrantedAllScopesSpy,
          },
        },
      },
    });

    const { calls, fetchImpl } = makeFetch((url) => {
      if (url === `${BROKER_PATH}/exchange`) {
        return fakeResponse(
          200,
          JSON.stringify({
            access_token: "tok-code-direct",
            expires_in: 3600,
            session_id: "sid-code",
          }),
        );
      }
      return fakeResponse(200, "{}");
    });

    const provider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });
    expect(await provider.connect()).toEqual({ ok: true, value: null });
    expect(hasGrantedAllScopesSpy).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${BROKER_PATH}/exchange`);
  });

  it("settles connect() with an auth error if a GIS callback throws asynchronously", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    const { configs } = installManualGis();
    Object.defineProperty(globalThis, "google", {
      configurable: true,
      value: {
        accounts: {
          oauth2: {
            initTokenClient: (config: FakeTokenClientConfig) => ({
              requestAccessToken: () => {
                configs.push(config);
              },
            }),
            hasGrantedAllScopes: () => {
              throw new Error("unexpected GIS failure");
            },
          },
        },
      },
    });

    const provider = createGoogleDriveProvider({
      fetchImpl: makeFetch(() => fakeResponse(200, "{}")).fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });

    const connectPromise = provider.connect();
    await vi.waitFor(() => {
      expect(configs).toHaveLength(1);
    });
    configs[0]?.callback({
      access_token: "tok-throw",
      expires_in: 3600,
      scope: DRIVE_SCOPE,
    });

    const result = await connectPromise;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("auth");
    }
  });

  it("aborts stalled /refresh fetch and body reads on deadline, preserves credentials, and releases the queue and Web Lock", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "code-timeout", scope: DRIVE_SCOPE },
    });

    const locksMock = installMockWebLocks();

    try {
      let refreshMode: "stall-fetch" | "stall-body" | "succeed" = "succeed";
      const abortedSignals: boolean[] = [];
      let refreshCount = 0;

      const fetchImpl = vi.fn(
        (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === "string" ? input : String(input);
          if (url === `${BROKER_PATH}/exchange`) {
            return Promise.resolve(
              fakeResponse(
                200,
                JSON.stringify({
                  access_token: "tok-initial",
                  expires_in: 120,
                  session_id: "sid-initial",
                }),
              ),
            );
          }
          if (url === `${BROKER_PATH}/refresh`) {
            refreshCount += 1;
            const signal = init?.signal;
            signal?.addEventListener("abort", () => {
              abortedSignals.push(true);
            });
            if (refreshMode === "stall-fetch") {
              return new Promise<Response>(() => {});
            }
            if (refreshMode === "stall-body") {
              return Promise.resolve({
                ok: true,
                status: 200,
                text: () => new Promise<string>(() => {}),
              } as unknown as Response);
            }
            return Promise.resolve(
              fakeResponse(
                200,
                JSON.stringify({
                  access_token: "tok-recovered",
                  expires_in: 3600,
                  session_id: "sid-initial",
                }),
              ),
            );
          }
          if (url === `${BROKER_PATH}/revoke`) {
            return Promise.resolve(
              fakeResponse(200, JSON.stringify({ revoked: true })),
            );
          }
          return Promise.resolve(
            fakeResponse(200, JSON.stringify({ files: [] })),
          );
        },
      ) as unknown as typeof fetch;

      const provider = createGoogleDriveProvider({
        fetchImpl,
        loadGisScript: loadGisScriptFake(),
      });
      expect(await provider.connect()).toEqual({ ok: true, value: null });

      // 1. Stalled fetch inside refresh buffer hits deadline without clearing session.
      refreshMode = "stall-fetch";
      vi.advanceTimersByTime(61_000);
      const stalledFetchSave = provider.saveFile(SAMPLE_REF, "{}");
      await vi.advanceTimersByTimeAsync(10_000);
      const stalledFetchResult = await stalledFetchSave;
      expect(stalledFetchResult.ok).toBe(false);
      if (!stalledFetchResult.ok) {
        expect(stalledFetchResult.error.kind).toBe("network");
      }
      expect(abortedSignals).toHaveLength(1);

      // 2. Stalled response body read also hits deadline and releases the lock/queue.
      refreshMode = "stall-body";
      const stalledBodyRestore = provider.restoreSession?.();
      await vi.advanceTimersByTimeAsync(10_000);
      const stalledBodyResult = await stalledBodyRestore;
      expect(stalledBodyResult?.ok).toBe(false);
      if (stalledBodyResult && !stalledBodyResult.ok) {
        expect(stalledBodyResult.error.kind).toBe("network");
      }
      expect(abortedSignals).toHaveLength(2);

      // 3. Subsequent refresh still carries the preserved session_id and succeeds.
      refreshMode = "succeed";
      expect(await provider.restoreSession?.()).toEqual({
        ok: true,
        value: null,
      });
      expect(refreshCount).toBe(3);

      // 4. Web Lock was released, so another provider instance can connect immediately.
      const tabB = createGoogleDriveProvider({
        fetchImpl,
        loadGisScript: loadGisScriptFake(),
      });
      expect(await tabB.connect()).toEqual({ ok: true, value: null });
    } finally {
      locksMock.restore();
    }
  });

  it("retains a restored session_id for a pending disconnect's queued /revoke", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    let resolveRefresh: (res: Response) => void = () => {};
    const revokeBodies: string[] = [];
    const fetchImpl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : String(input);
      if (url === `${BROKER_PATH}/refresh`) {
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      if (url === `${BROKER_PATH}/revoke`) {
        revokeBodies.push(String(init?.body ?? ""));
        return Promise.resolve(
          fakeResponse(200, JSON.stringify({ revoked: true })),
        );
      }
      return Promise.resolve(fakeResponse(200, "{}"));
    }) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({ fetchImpl });

    // Initial restore with sessionId === null starts /refresh.
    const restorePromise = provider.restoreSession?.();
    await vi.waitFor(() => {
      expect(fetchImpl).toHaveBeenCalledWith(
        `${BROKER_PATH}/refresh`,
        expect.anything(),
      );
    });

    // Disconnect runs before /refresh resolves.
    provider.disconnect();

    // /refresh returns session A's session_id; disconnect's queued /revoke must
    // scope itself to sid-restored-a rather than firing an unscoped /revoke.
    resolveRefresh(
      fakeResponse(
        200,
        JSON.stringify({
          access_token: "stale-tok-a",
          expires_in: 3600,
          session_id: "sid-restored-a",
        }),
      ),
    );

    const restoreResult = await restorePromise;
    expect(restoreResult?.ok).toBe(false);
    if (restoreResult && !restoreResult.ok) {
      expect(restoreResult.error.kind).toBe("auth");
    }

    await vi.waitFor(() => {
      expect(revokeBodies).toEqual([
        JSON.stringify({ session_id: "sid-restored-a" }),
      ]);
    });
  });

  it("revokes the newly exchanged session even when response-body reading fails while keeping prior and other-tab sessions safe", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    let cookieJar = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(JSON.stringify({ rt: "1//rt-a", sid: "sid-a" }))}`;
    let codeSeq = 0;
    let corruptExchangeBody = false;
    let bodyReadPending = false;
    let rejectBodyRead: () => void = () => {};
    const revokePayloads: string[] = [];

    installFakeCodeGis({
      kind: "ok",
      code: { code: "code-exchange-b", scope: DRIVE_SCOPE },
    });

    const brokerFetch = vi.fn(
      async (
        input: RequestInfo | URL,
        init?: RequestInit,
      ): Promise<Response> => {
        const url = typeof input === "string" ? input : String(input);
        if (url === GOOGLE_TOKEN_ENDPOINT) {
          codeSeq += 1;
          return fakeResponse(
            200,
            JSON.stringify({
              access_token: `tok-upstream-${codeSeq}`,
              expires_in: 3600,
              refresh_token: `1//rt-${codeSeq}`,
              scope: DRIVE_SCOPE,
            }),
          );
        }
        if (url.startsWith(`${BROKER_PATH}/`)) {
          if (url === `${BROKER_PATH}/revoke`) {
            revokePayloads.push(String(init?.body ?? ""));
          }
          const headers = new Headers(
            init?.headers as Record<string, string> | undefined,
          );
          headers.set("Origin", BROKER_ENV.allowedOrigin);
          headers.set("Sec-Fetch-Site", "same-origin");
          if (cookieJar.length > 0) {
            headers.set("Cookie", cookieJar);
          }
          const response = await handleGoogleAuthRequest(
            new Request(`${BROKER_ENV.allowedOrigin}${url}`, {
              method: init?.method ?? "POST",
              headers,
              ...(typeof init?.body === "string" ? { body: init.body } : {}),
            }),
            BROKER_ENV,
            { fetchImpl: brokerFetch as unknown as typeof fetch },
          );
          const setCookie = response.headers.get("Set-Cookie");
          if (setCookie !== null) {
            const pair = setCookie.split(";")[0] ?? "";
            cookieJar = setCookie.includes("Max-Age=0") ? "" : pair;
          }
          if (url === `${BROKER_PATH}/exchange` && corruptExchangeBody) {
            return {
              ok: response.ok,
              status: response.status,
              headers: response.headers,
              text: () =>
                new Promise<string>((_resolve, reject) => {
                  bodyReadPending = true;
                  rejectBodyRead = () => reject(new Error("stream aborted"));
                }),
            } as unknown as Response;
          }
          return response;
        }
        return fakeResponse(200, "{}");
      },
    ) as unknown as typeof fetch;

    const provider = createGoogleDriveProvider({
      fetchImpl: brokerFetch,
      loadGisScript: loadGisScriptFake(),
    });

    // Establish session A first.
    expect(await provider.restoreSession?.()).toEqual({
      ok: true,
      value: null,
    });

    // Start exchange for B: broker sets cookie B, then body fails while disconnect() runs.
    corruptExchangeBody = true;
    const connectB = provider.connect();
    await vi.waitFor(() => {
      expect(bodyReadPending).toBe(true);
    });
    expect(cookieJar).not.toBe("");
    const bCookieBeforeDisconnect = cookieJar;
    expect(bCookieBeforeDisconnect).not.toContain("sid-a");

    provider.disconnect();
    rejectBodyRead();

    const connectResult = await connectB;
    expect(connectResult.ok).toBe(false);

    // Queued /revoke must target B's pre-sent session_id (not A's) and clear cookie B.
    await vi.waitFor(() => {
      expect(cookieJar).toBe("");
    });
    expect(revokePayloads).toHaveLength(1);
    expect(revokePayloads[0]).not.toContain("sid-a");
  });

  it("serializes two provider instances against one cookie jar when navigator.locks is unavailable or throws", async () => {
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    for (const lockFailureMode of ["missing", "rejecting"] as const) {
      const originalLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
      if (lockFailureMode === "missing") {
        Object.defineProperty(navigator, "locks", {
          configurable: true,
          value: undefined,
        });
      } else {
        Object.defineProperty(navigator, "locks", {
          configurable: true,
          value: {
            request: () =>
              Promise.reject(
                new DOMException("Locks unavailable", "SecurityError"),
              ),
          },
        });
      }

      try {
        for (const refreshOutcome of ["invalid_grant", "rotated"] as const) {
          let cookieJar = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(JSON.stringify({ rt: "1//rt-a", sid: "sid-a" }))}`;
          let holdRefreshUpstream = false;
          let heldRefreshPending = false;
          let resolveHeldRefresh: (res: Response) => void = () => {};

          installFakeCodeGis({
            kind: "ok",
            code: { code: "code-b", scope: DRIVE_SCOPE },
          });

          const upstreamAndBrokerSpy = vi.fn(
            async (
              input: RequestInfo | URL,
              init?: RequestInit,
            ): Promise<Response> => {
              const url = typeof input === "string" ? input : String(input);
              if (url === GOOGLE_TOKEN_ENDPOINT) {
                const form = new URLSearchParams(String(init?.body ?? ""));
                const grantType = form.get("grant_type");
                if (grantType === "refresh_token") {
                  if (holdRefreshUpstream) {
                    heldRefreshPending = true;
                    return new Promise<Response>((resolve) => {
                      resolveHeldRefresh = resolve;
                    });
                  }
                  return fakeResponse(
                    200,
                    JSON.stringify({
                      access_token: "tok-a-1",
                      expires_in: 3600,
                      scope: DRIVE_SCOPE,
                    }),
                  );
                }
                if (grantType === "authorization_code") {
                  return fakeResponse(
                    200,
                    JSON.stringify({
                      access_token: "tok-b",
                      expires_in: 3600,
                      refresh_token: "1//rt-b",
                      scope: DRIVE_SCOPE,
                    }),
                  );
                }
              }
              if (url.startsWith(`${BROKER_PATH}/`)) {
                const headers = new Headers(
                  init?.headers as Record<string, string> | undefined,
                );
                headers.set("Origin", BROKER_ENV.allowedOrigin);
                headers.set("Sec-Fetch-Site", "same-origin");
                if (cookieJar.length > 0) {
                  headers.set("Cookie", cookieJar);
                }
                const response = await handleGoogleAuthRequest(
                  new Request(`${BROKER_ENV.allowedOrigin}${url}`, {
                    method: init?.method ?? "POST",
                    headers,
                    ...(typeof init?.body === "string"
                      ? { body: init.body }
                      : {}),
                  }),
                  BROKER_ENV,
                  {
                    fetchImpl: upstreamAndBrokerSpy as unknown as typeof fetch,
                  },
                );
                const setCookie = response.headers.get("Set-Cookie");
                if (setCookie !== null) {
                  const pair = setCookie.split(";")[0] ?? "";
                  cookieJar = setCookie.includes("Max-Age=0") ? "" : pair;
                }
                return response;
              }
              return fakeResponse(200, "{}");
            },
          );
          const upstreamAndBrokerFetch =
            upstreamAndBrokerSpy as unknown as typeof fetch;

          const tabA = createGoogleDriveProvider({
            fetchImpl: upstreamAndBrokerFetch,
            loadGisScript: loadGisScriptFake(),
          });
          const tabB = createGoogleDriveProvider({
            fetchImpl: upstreamAndBrokerFetch,
            loadGisScript: loadGisScriptFake(),
          });

          // Tab A acquires session A, then starts a slow refresh.
          expect(await tabA.restoreSession?.()).toEqual({
            ok: true,
            value: null,
          });
          holdRefreshUpstream = true;
          const tabARefresh = tabA.restoreSession?.();
          await vi.waitFor(() => {
            expect(heldRefreshPending).toBe(true);
          });

          // Tab B attempts /exchange while Tab A's refresh is in flight;
          // fallback serialization holds B until A settles so A's response
          // cannot delete or overwrite B's cookie.
          const tabBConnect = tabB.connect();
          await Promise.resolve();
          await Promise.resolve();
          expect(
            upstreamAndBrokerSpy.mock.calls.some(
              (call) => call[0] === `${BROKER_PATH}/exchange`,
            ),
          ).toBe(false);

          if (refreshOutcome === "invalid_grant") {
            resolveHeldRefresh(
              fakeResponse(400, JSON.stringify({ error: "invalid_grant" })),
            );
          } else {
            resolveHeldRefresh(
              fakeResponse(
                200,
                JSON.stringify({
                  access_token: "tok-a-rotated",
                  expires_in: 3600,
                  refresh_token: "1//rt-a-rotated",
                  scope: DRIVE_SCOPE,
                }),
              ),
            );
          }

          await tabARefresh;
          expect(await tabBConnect).toEqual({ ok: true, value: null });

          // Cookie jar must hold B's refresh token (never cleared or replaced with A).
          const rawCookieValue = cookieJar.slice(
            `${REFRESH_COOKIE_NAME}=`.length,
          );
          const decodedCookie = JSON.parse(
            decodeURIComponent(rawCookieValue),
          ) as { rt?: unknown };
          expect(decodedCookie.rt).toBe("1//rt-b");
        }
      } finally {
        if (originalLocks !== undefined) {
          Object.defineProperty(navigator, "locks", originalLocks);
        } else {
          delete (navigator as { locks?: unknown }).locks;
        }
      }
    }
  });

  it("uses access-token-only broker exchanges until expiry while keeping proactive refresh for refreshable sessions", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "code-no-rt", scope: DRIVE_SCOPE },
    });

    let cookieJar = "";
    let includeRefreshToken = false;
    const brokerPaths: string[] = [];
    const driveAuthHeaders: string[] = [];

    const fetchImpl = vi.fn(
      async (
        input: RequestInfo | URL,
        init?: RequestInit,
      ): Promise<Response> => {
        const url = typeof input === "string" ? input : String(input);
        if (url === GOOGLE_TOKEN_ENDPOINT) {
          const form = new URLSearchParams(String(init?.body ?? ""));
          const grantType = form.get("grant_type");
          if (grantType === "authorization_code") {
            return fakeResponse(
              200,
              JSON.stringify({
                access_token: includeRefreshToken
                  ? "tok-with-rt"
                  : "tok-access-only",
                expires_in: 30,
                ...(includeRefreshToken
                  ? { refresh_token: "1//rt-present" }
                  : {}),
                scope: DRIVE_SCOPE,
              }),
            );
          }
          if (grantType === "refresh_token") {
            return fakeResponse(
              200,
              JSON.stringify({
                access_token: "tok-refreshed",
                expires_in: 3600,
                scope: DRIVE_SCOPE,
              }),
            );
          }
        }
        if (url.startsWith(`${BROKER_PATH}/`)) {
          brokerPaths.push(url);
          const headers = new Headers(
            init?.headers as Record<string, string> | undefined,
          );
          headers.set("Origin", BROKER_ENV.allowedOrigin);
          headers.set("Sec-Fetch-Site", "same-origin");
          if (cookieJar.length > 0) {
            headers.set("Cookie", cookieJar);
          }
          const response = await handleGoogleAuthRequest(
            new Request(`${BROKER_ENV.allowedOrigin}${url}`, {
              method: init?.method ?? "POST",
              headers,
              ...(typeof init?.body === "string" ? { body: init.body } : {}),
            }),
            BROKER_ENV,
            { fetchImpl: fetchImpl as unknown as typeof fetch },
          );
          const setCookie = response.headers.get("Set-Cookie");
          if (setCookie !== null) {
            const pair = setCookie.split(";")[0] ?? "";
            cookieJar = setCookie.includes("Max-Age=0") ? "" : pair;
          }
          return response;
        }
        const headers = init?.headers as Record<string, string> | undefined;
        if (headers?.Authorization) {
          driveAuthHeaders.push(headers.Authorization);
        }
        return fakeResponse(200, JSON.stringify({ files: [SAMPLE_REF] }));
      },
    ) as unknown as typeof fetch;

    // 1. Exchange omits refresh_token with short expires_in=30 (inside 60s buffer).
    const accessOnlyProvider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });
    expect(await accessOnlyProvider.connect()).toEqual({
      ok: true,
      value: null,
    });

    // Drive operations succeed until expiry without triggering /refresh.
    expect((await accessOnlyProvider.listFiles()).ok).toBe(true);
    vi.advanceTimersByTime(29_000);
    expect((await accessOnlyProvider.listFiles()).ok).toBe(true);
    expect(driveAuthHeaders).toEqual([
      "Bearer tok-access-only",
      "Bearer tok-access-only",
    ]);
    expect(brokerPaths).toEqual([`${BROKER_PATH}/exchange`]);

    // Once expired, Drive operations fail with auth without hitting /refresh.
    vi.advanceTimersByTime(1_000);
    const expiredResult = await accessOnlyProvider.listFiles();
    expect(expiredResult.ok).toBe(false);
    if (!expiredResult.ok) {
      expect(expiredResult.error.kind).toBe("auth");
    }
    expect(brokerPaths).toEqual([`${BROKER_PATH}/exchange`]);

    // 2. Exchange with refresh_token and expires_in=30 still proactively refreshes.
    includeRefreshToken = true;
    brokerPaths.length = 0;
    driveAuthHeaders.length = 0;
    const refreshableProvider = createGoogleDriveProvider({
      fetchImpl,
      loadGisScript: loadGisScriptFake(),
    });
    expect(await refreshableProvider.connect()).toEqual({
      ok: true,
      value: null,
    });
    expect((await refreshableProvider.listFiles()).ok).toBe(true);
    expect(brokerPaths).toEqual([
      `${BROKER_PATH}/exchange`,
      `${BROKER_PATH}/refresh`,
    ]);
    expect(driveAuthHeaders).toEqual(["Bearer tok-refreshed"]);
  });

  it("bounds stalled /revoke body reads on uncertain exchange cleanup, finishes known-session revoke, and releases queue and Web Lock", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", CLIENT_ID);
    vi.stubEnv("VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH", BROKER_PATH);

    installFakeCodeGis({
      kind: "ok",
      code: { code: "code-uncertain-revoke", scope: DRIVE_SCOPE },
    });

    const locksMock = installMockWebLocks();

    try {
      let exchangeAttempt = 0;
      let revokeAttempt = 0;
      let candidateExchangeSessionId = "";
      const revokePayloads: string[] = [];
      const abortedSignals: boolean[] = [];

      const fetchImpl = vi.fn(
        (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
          const url = typeof input === "string" ? input : String(input);
          if (url === `${BROKER_PATH}/refresh`) {
            return Promise.resolve(
              fakeResponse(
                200,
                JSON.stringify({
                  access_token: "tok-known-a",
                  expires_in: 3600,
                  session_id: "sid-known-a",
                  has_refresh_session: true,
                }),
              ),
            );
          }
          if (url === `${BROKER_PATH}/exchange`) {
            exchangeAttempt += 1;
            const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
              session_id?: string;
            };
            if (exchangeAttempt === 1) {
              candidateExchangeSessionId = parsedBody.session_id ?? "";
              // Network failure before response headers arrive -> uncertain outcome.
              return Promise.reject(new TypeError("connection dropped"));
            }
            return Promise.resolve(
              fakeResponse(
                200,
                JSON.stringify({
                  access_token: "tok-after-cleanup",
                  expires_in: 3600,
                  session_id: parsedBody.session_id ?? "sid-next",
                  has_refresh_session: true,
                }),
              ),
            );
          }
          if (url === `${BROKER_PATH}/revoke`) {
            revokeAttempt += 1;
            revokePayloads.push(String(init?.body ?? ""));
            init?.signal?.addEventListener("abort", () => {
              abortedSignals.push(true);
            });
            if (revokeAttempt === 1) {
              // Headers arrive immediately (200 OK), then the response body stalls.
              return Promise.resolve({
                ok: true,
                status: 200,
                text: () => new Promise<string>(() => {}),
              } as unknown as Response);
            }
            return Promise.resolve(
              fakeResponse(200, JSON.stringify({ revoked: true })),
            );
          }
          return Promise.resolve(fakeResponse(200, "{}"));
        },
      ) as unknown as typeof fetch;

      const provider = createGoogleDriveProvider({
        fetchImpl,
        loadGisScript: loadGisScriptFake(),
      });

      // 1. Establish known session A.
      expect(await provider.restoreSession?.()).toEqual({
        ok: true,
        value: null,
      });

      // 2. Start exchange B which fails before headers arrive (uncertainExchangeSessionId set).
      const failedConnect = await provider.connect();
      expect(failedConnect.ok).toBe(false);
      expect(candidateExchangeSessionId).not.toBe("");

      // 3. Disconnect revokes candidate session (headers OK, stalled body), times out cleanly,
      //    continues with known-session cleanup (sid-known-a), and releases the lock/queue.
      provider.disconnect();
      await vi.waitFor(() => {
        expect(revokeAttempt).toBe(1);
      });

      // Queue and Web Lock stay blocked while the first revoke body is stalled, then release at 10s.
      const nextConnect = provider.connect();
      const tabB = createGoogleDriveProvider({
        fetchImpl,
        loadGisScript: loadGisScriptFake(),
      });
      const tabBRestore = tabB.restoreSession?.();

      await vi.advanceTimersByTimeAsync(10_000);

      expect(await nextConnect).toEqual({ ok: true, value: null });
      expect(await tabBRestore).toEqual({ ok: true, value: null });
      expect(abortedSignals).toHaveLength(1);
      expect(revokePayloads).toEqual([
        JSON.stringify({ session_id: candidateExchangeSessionId }),
        JSON.stringify({ session_id: "sid-known-a" }),
      ]);
    } finally {
      locksMock.restore();
    }
  });
});
