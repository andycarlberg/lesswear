import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGoogleDriveProvider,
  DEFAULT_FILE_NAME,
  DRIVE_SCOPE,
  FILE_MIME_TYPE,
  GIS_SCRIPT_URL,
  type GoogleTokenResponse,
  LIST_PAGE_SIZE,
} from "@/lib/storageProviders/googleDrive";
import {
  getStorageProvider,
  STORAGE_PROVIDERS,
} from "@/lib/storageProviders/index";
import type {
  RemoteFileRef,
  StorageProvider,
  StorageResult,
} from "@/types/storage";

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
  | { kind: "ok"; token: GoogleTokenResponse }
  | { kind: "error" };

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
