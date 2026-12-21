import type {
  RemoteFileRef,
  StorageProvider,
  StorageProviderError,
  StorageResult,
} from "@/types/storage";

/** Google Identity Services client script loaded lazily on first connect(). */
export const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";

/** Drive scope limited to files the app created — never full account access. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export const FILE_MIME_TYPE = "application/json";
export const DEFAULT_FILE_NAME = "Lesswear wardrobe.json";
export const LIST_PAGE_SIZE = 50;
/** Upper bound on listFiles pages so a pathological token can't loop forever. */
const MAX_LIST_PAGES = 20;

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const APP_MARKER = "lesswear";
const MULTIPART_BOUNDARY = "lesswear_upload_boundary";

const TOKEN_EXPIRED_MESSAGE =
  "Your Google Drive session has expired. Reconnect to keep syncing.";

/** Minimal GIS OAuth token surface the provider relies on. */
export interface GoogleTokenResponse {
  readonly access_token?: string;
  readonly expires_in: number;
  /** Present when GIS resolves the callback with an OAuth error response. */
  readonly error?: string;
  /** Space-separated scopes actually granted (granular consent). */
  readonly scope?: string;
}

interface GisTokenClientConfig {
  readonly client_id: string;
  readonly scope: string;
  readonly callback: (response: GoogleTokenResponse) => void;
  readonly error_callback?: (error: { readonly type?: string }) => void;
}

interface GisTokenClient {
  requestAccessToken(): void;
}

interface GisOauth2 {
  initTokenClient(config: GisTokenClientConfig): GisTokenClient;
  /** Standard GIS helper; optional so test doubles may omit it. */
  hasGrantedAllScopes?(
    response: GoogleTokenResponse,
    ...scopes: readonly string[]
  ): boolean;
}

interface GisGlobal {
  readonly accounts: { readonly oauth2: GisOauth2 };
}

export interface GoogleDriveDeps {
  /** Injectable fetch seam so unit tests run with zero real network. */
  fetchImpl?: typeof fetch;
  /** Injectable GIS loader seam so tests never fetch the real script. */
  loadGisScript?: () => Promise<void>;
}

type DriveFetchOutcome =
  | { ok: true; response: Response }
  | { ok: false; error: StorageProviderError };

type ParseOutcome =
  | { ok: true; value: unknown }
  | { ok: false; error: StorageProviderError };

/** Module-scoped in-flight load so concurrent connect() callers share it. */
let gisScriptLoad: Promise<void> | null = null;

function defaultLoadGisScript(): Promise<void> {
  gisScriptLoad ??= new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Drop the dead <script> element and the cached failure so a later
      // connect() can retry the load from scratch.
      script.remove();
      gisScriptLoad = null;
      reject(new Error("Failed to load the Google Identity Services script"));
    };
    document.head.appendChild(script);
  });
  return gisScriptLoad;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Extracts the Drive error `reason` (rate limit, quota, …) from a body. */
function extractDriveErrorReason(value: unknown): string | undefined {
  if (!isRecord(value) || !isRecord(value.error)) {
    return undefined;
  }
  const driveError = value.error;
  if (typeof driveError.reason === "string") {
    return driveError.reason;
  }
  if (Array.isArray(driveError.errors)) {
    const first = driveError.errors[0];
    if (isRecord(first) && typeof first.reason === "string") {
      return first.reason;
    }
  }
  return undefined;
}

function parseJsonBody(response: Response): Promise<ParseOutcome> {
  return response
    .text()
    .then((text) => {
      try {
        return { ok: true as const, value: JSON.parse(text) as unknown };
      } catch {
        return {
          ok: false as const,
          error: {
            kind: "invalid-file" as const,
            message:
              "Google Drive returned a response body that is not valid JSON.",
          },
        };
      }
    })
    .catch(() => readFailure());
}

function readFailure(): { ok: false; error: StorageProviderError } {
  return {
    ok: false,
    error: {
      kind: "network",
      message: "Could not read the response from Google Drive.",
    },
  };
}

function extractFileRef(
  value: unknown,
):
  | { ok: true; ref: RemoteFileRef }
  | { ok: false; error: StorageProviderError } {
  if (!isRecord(value)) {
    return unexpectedFileShape();
  }
  const { id, name, modifiedTime } = value;
  if (
    typeof id !== "string" ||
    id === "" ||
    typeof name !== "string" ||
    typeof modifiedTime !== "string" ||
    modifiedTime === ""
  ) {
    return unexpectedFileShape();
  }
  return { ok: true, ref: { id, name, modifiedTime } };
}

function unexpectedFileShape(): {
  ok: false;
  error: StorageProviderError;
} {
  return {
    ok: false,
    error: {
      kind: "provider",
      message:
        "Google Drive returned a file entry with unexpected fields. Try again.",
    },
  };
}

function unexpectedListShape(): { ok: false; error: StorageProviderError } {
  return {
    ok: false,
    error: {
      kind: "provider",
      message:
        "Google Drive returned a file list with unexpected fields. Try again.",
    },
  };
}

/**
 * Google Drive (v3 REST) storage provider. OAuth uses the GIS token client:
 * access tokens and their expiry live in closure-scoped memory only and are
 * never persisted. Every Drive call flows through `driveFetch`, which maps
 * expected failures into `StorageProviderError` values instead of throwing.
 */
export function createGoogleDriveProvider(
  deps: GoogleDriveDeps = {},
): StorageProvider {
  const fetchImpl = deps.fetchImpl ?? fetch.bind(globalThis);
  const loadGisScript = deps.loadGisScript ?? defaultLoadGisScript;

  let accessToken: string | null = null;
  let tokenExpiresAtMs = 0;
  let tokenClient: GisTokenClient | null = null;
  let connectGeneration = 0;
  let pendingTokenResolve: ((result: StorageResult<null>) => void) | null =
    null;

  const configuredClientId = (): string | undefined => {
    const clientId = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID;
    return typeof clientId === "string" && clientId.length > 0
      ? clientId
      : undefined;
  };

  const isConfigured = (): boolean => configuredClientId() !== undefined;

  const hasUsableToken = (): boolean =>
    accessToken !== null && Date.now() < tokenExpiresAtMs;

  const tokenError = (): { ok: false; error: StorageProviderError } => ({
    ok: false,
    error: { kind: "auth", message: TOKEN_EXPIRED_MESSAGE },
  });

  /** Rejects sign-ins that did not grant the drive.file scope. */
  const hasGrantedDriveScope = (response: GoogleTokenResponse): boolean => {
    const oauth2 = (globalThis as { google?: GisGlobal }).google?.accounts
      .oauth2;
    if (typeof oauth2?.hasGrantedAllScopes === "function") {
      return oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE);
    }
    return response.scope?.split(/\s+/).includes(DRIVE_SCOPE) ?? false;
  };

  async function driveFetch(
    url: string,
    init: RequestInit,
  ): Promise<DriveFetchOutcome> {
    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch {
      return {
        ok: false,
        error: {
          kind: "network",
          message:
            "Could not reach Google Drive. Check your connection and try again.",
        },
      };
    }
    if (response.status === 401) {
      return {
        ok: false,
        error: {
          kind: "auth",
          message:
            "Google Drive rejected the request. Reconnect to keep syncing.",
        },
      };
    }
    if (response.status === 403) {
      // 403 is not always an auth problem (rate limits, quota). Read the
      // Drive error reason when the body has one and report it as an http
      // error — only 401 prompts a reconnect.
      const parsed = await parseJsonBody(response);
      const reason = parsed.ok
        ? extractDriveErrorReason(parsed.value)
        : undefined;
      return {
        ok: false,
        error: {
          kind: "http",
          status: 403,
          message: reason
            ? `Google Drive refused the request (${reason}). Check your Drive account and try again.`
            : "Google Drive request failed with status 403.",
        },
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        error: {
          kind: "http",
          status: response.status,
          message: `Google Drive request failed with status ${response.status}.`,
        },
      };
    }
    return { ok: true, response };
  }

  type AuthorizedInitInput = Omit<RequestInit, "headers"> & {
    headers?: Record<string, string>;
  };

  function authorizedInit(init: AuthorizedInitInput): RequestInit {
    const { headers, ...rest } = init;
    return {
      ...rest,
      headers: {
        ...headers,
        Authorization: `Bearer ${accessToken}`,
      },
    };
  }

  async function createFile(
    name: string,
    json: string,
  ): Promise<StorageResult<RemoteFileRef>> {
    if (!hasUsableToken()) {
      return tokenError();
    }
    const metadata = {
      name,
      mimeType: FILE_MIME_TYPE,
      appProperties: { app: APP_MARKER },
    };
    const multipartBody = [
      `--${MULTIPART_BOUNDARY}\r\n`,
      "Content-Type: application/json; charset=UTF-8\r\n\r\n",
      `${JSON.stringify(metadata)}\r\n`,
      `--${MULTIPART_BOUNDARY}\r\n`,
      `Content-Type: ${FILE_MIME_TYPE}\r\n\r\n`,
      `${json}\r\n`,
      `--${MULTIPART_BOUNDARY}--`,
    ].join("");

    const outcome = await driveFetch(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`,
      authorizedInit({
        method: "POST",
        headers: {
          "Content-Type": `multipart/related; boundary=${MULTIPART_BOUNDARY}`,
        },
        body: multipartBody,
      }),
    );
    if (!outcome.ok) {
      return outcome;
    }
    const parsed = await parseJsonBody(outcome.response);
    if (!parsed.ok) {
      return parsed;
    }
    const ref = extractFileRef(parsed.value);
    return ref.ok ? { ok: true, value: ref.ref } : ref;
  }

  async function saveFile(
    ref: RemoteFileRef,
    json: string,
  ): Promise<StorageResult<RemoteFileRef>> {
    if (!hasUsableToken()) {
      return tokenError();
    }
    const outcome = await driveFetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(ref.id)}?uploadType=media&fields=modifiedTime`,
      authorizedInit({
        method: "PATCH",
        headers: { "Content-Type": FILE_MIME_TYPE },
        body: json,
      }),
    );
    if (!outcome.ok) {
      return outcome;
    }
    const parsed = await parseJsonBody(outcome.response);
    if (!parsed.ok) {
      return parsed;
    }
    if (
      !isRecord(parsed.value) ||
      typeof parsed.value.modifiedTime !== "string"
    ) {
      return unexpectedFileShape();
    }
    return {
      ok: true,
      value: {
        id: ref.id,
        name: ref.name,
        modifiedTime: parsed.value.modifiedTime,
      },
    };
  }

  async function loadFile(ref: RemoteFileRef): Promise<StorageResult<string>> {
    if (!hasUsableToken()) {
      return tokenError();
    }
    const outcome = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(ref.id)}?alt=media`,
      authorizedInit({ method: "GET" }),
    );
    if (!outcome.ok) {
      return outcome;
    }
    return outcome.response
      .text()
      .then((text) => ({ ok: true as const, value: text }))
      .catch(() => readFailure());
  }

  async function listFiles(): Promise<StorageResult<readonly RemoteFileRef[]>> {
    if (!hasUsableToken()) {
      return tokenError();
    }
    // Follow pagination: files beyond the first page (the oldest saves) must
    // stay openable, and a linked file must never be misread as missing just
    // because it fell outside the first window.
    const refs: RemoteFileRef[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      const params = new URLSearchParams({
        q: `appProperties has { key = 'app' and value = '${APP_MARKER}' } and trashed = false`,
        fields: "files(id,name,modifiedTime),nextPageToken",
        orderBy: "modifiedTime desc",
        pageSize: String(LIST_PAGE_SIZE),
      });
      if (pageToken !== undefined) {
        params.set("pageToken", pageToken);
      }
      const outcome = await driveFetch(
        `${DRIVE_API_BASE}/files?${params.toString()}`,
        authorizedInit({ method: "GET" }),
      );
      if (!outcome.ok) {
        return outcome;
      }
      const parsed = await parseJsonBody(outcome.response);
      if (!parsed.ok) {
        return parsed;
      }
      if (!isRecord(parsed.value) || !Array.isArray(parsed.value.files)) {
        return unexpectedListShape();
      }
      for (const entry of parsed.value.files) {
        const ref = extractFileRef(entry);
        if (!ref.ok) {
          return ref;
        }
        refs.push(ref.ref);
      }
      const nextPageToken = parsed.value.nextPageToken;
      if (typeof nextPageToken !== "string" || nextPageToken === "") {
        break;
      }
      pageToken = nextPageToken;
    }
    return { ok: true, value: refs };
  }

  function connect(): Promise<StorageResult<null>> {
    const clientId = configuredClientId();
    if (clientId === undefined) {
      return Promise.resolve({
        ok: false,
        error: {
          kind: "not-configured",
          message:
            "Google Drive sync is not configured. Add a Google OAuth client ID to enable it.",
        },
      });
    }
    return (async (): Promise<StorageResult<null>> => {
      // Disconnect during the (awaited) script load must cancel the connect —
      // otherwise authorization starts, and can store a token, after the user
      // explicitly disconnected.
      const generation = connectGeneration;
      try {
        await loadGisScript();
      } catch {
        return {
          ok: false,
          error: {
            kind: "provider",
            message:
              "Could not load the Google sign-in script. Check your connection and try again.",
          },
        };
      }
      if (generation !== connectGeneration) {
        return {
          ok: false,
          error: {
            kind: "auth",
            message: "Google sign-in was cancelled. Connect again when ready.",
          },
        };
      }
      const gis = (globalThis as { google?: GisGlobal }).google;
      if (!gis) {
        return {
          ok: false,
          error: {
            kind: "provider",
            message:
              "Google sign-in did not initialize. Reload the app and try again.",
          },
        };
      }
      if (!tokenClient) {
        tokenClient = gis.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (response) => {
            const resolve = pendingTokenResolve;
            pendingTokenResolve = null;
            // No sign-in request is pending (e.g. the user disconnected while
            // the consent popup was still open): drop the late response
            // entirely instead of storing a token the hook believes is gone.
            if (resolve === null) {
              return;
            }
            // GIS resolves the callback with an error response too (e.g.
            // consent denied) — never treat that as a successful sign-in.
            if (
              response.error !== undefined ||
              response.access_token === undefined ||
              response.access_token === ""
            ) {
              resolve({
                ok: false,
                error: {
                  kind: "auth",
                  message:
                    "Google sign-in was denied or failed. Try again to connect.",
                },
              });
              return;
            }
            if (!hasGrantedDriveScope(response)) {
              resolve({
                ok: false,
                error: {
                  kind: "auth",
                  message:
                    "Lesswear needs permission to manage files it creates in Drive. Try connecting again and allow Drive access.",
                },
              });
              return;
            }
            accessToken = response.access_token;
            tokenExpiresAtMs = Date.now() + response.expires_in * 1000;
            resolve({ ok: true, value: null });
          },
          error_callback: () => {
            const resolve = pendingTokenResolve;
            pendingTokenResolve = null;
            resolve?.({
              ok: false,
              error: {
                kind: "auth",
                message: "Google sign-in was closed or failed. Try again.",
              },
            });
          },
        });
      }
      const client = tokenClient;
      return new Promise<StorageResult<null>>((resolve) => {
        pendingTokenResolve = resolve;
        try {
          client.requestAccessToken();
        } catch {
          pendingTokenResolve = null;
          resolve({
            ok: false,
            error: {
              kind: "auth",
              message: "Google sign-in could not be started. Try again.",
            },
          });
        }
      });
    })();
  }

  function disconnect(): void {
    // Invalidate any connection still waiting on the sign-in script load.
    connectGeneration += 1;
    // Settle any in-flight sign-in as cancelled so a pending connect()
    // promise never hangs on a popup the user has abandoned.
    const resolve = pendingTokenResolve;
    pendingTokenResolve = null;
    resolve?.({
      ok: false,
      error: {
        kind: "auth",
        message: "Google sign-in was cancelled. Connect again when ready.",
      },
    });
    accessToken = null;
    tokenExpiresAtMs = 0;
  }

  return {
    id: "google-drive",
    label: "Google Drive",
    get isConfigured() {
      return isConfigured();
    },
    connect,
    disconnect,
    listFiles,
    createFile,
    saveFile,
    loadFile,
  };
}
