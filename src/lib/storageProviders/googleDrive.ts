import { isRecord } from "@/lib/migrations";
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
export const LIST_PAGE_SIZE = 50;
/** Upper bound on listFiles pages so a pathological token can't loop forever. */
const MAX_LIST_PAGES = 20;

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const APP_MARKER = "lesswear";
const MULTIPART_BOUNDARY = "lesswear_upload_boundary";

const TOKEN_EXPIRED_MESSAGE =
  "Your Google Drive session has expired. Reconnect to keep syncing.";
const REFRESH_BUFFER_MS = 60_000;
const BROKER_REQUEST_TIMEOUT_MS = 10_000;
const BROKER_COOKIE_LOCK_NAME = "lesswear:gdrive-auth-cookie";

function createSerialQueue() {
  let pending = 0;
  let queue: Promise<void> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    pending += 1;
    const start = (): Promise<T> => {
      try {
        return task();
      } catch (error) {
        return Promise.reject(error);
      }
    };
    const run = pending === 1 ? start() : queue.then(start, start);
    queue = run.then(
      () => {
        pending -= 1;
      },
      () => {
        pending -= 1;
      },
    );
    return run;
  };
}

const enqueueModuleBrokerMutation = createSerialQueue();

function createBrokerSessionId(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === "function") {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  }
  throw new Error(
    "Web Crypto API is required to create a Google Drive auth session.",
  );
}

const DRIVE_REQUEST_TIMEOUT_MS = 15_000;

class DriveTimeoutError extends Error {
  constructor() {
    super("Google Drive request timed out.");
    this.name = "DriveTimeoutError";
  }
}

class BrokerTimeoutError extends Error {
  constructor() {
    super("Google Drive authentication service timed out.");
    this.name = "BrokerTimeoutError";
  }
}

async function runWithBrokerTimeout<T>(
  operation: (signal: AbortSignal | undefined) => Promise<T>,
  timeoutMs = BROKER_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      controller?.abort();
      reject(new BrokerTimeoutError());
    }, timeoutMs);
  });
  timeoutPromise.catch(() => {});
  const operationPromise = operation(controller?.signal);
  operationPromise.catch(() => {});
  try {
    return await Promise.race([operationPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

export type BrokerPathParseResult =
  | { readonly configured: false }
  | { readonly configured: true; readonly ok: true; readonly basePath: string }
  | {
      readonly configured: true;
      readonly ok: false;
      readonly message: string;
    };

const INVALID_BROKER_PATH_MESSAGE =
  "Google Drive auth broker path must be '/api/auth/google'.";
const BROKER_ORIGIN_SENTINEL = "https://lesswear.invalid";

/**
 * Validates `VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH` as a same-origin path prefix.
 * Rejects protocol-relative (`//`), backslash (`/\`), query/fragment, and
 * cross-origin values so broker requests never leak credentials off-origin.
 */
export function parseBrokerPath(
  raw: string | undefined,
): BrokerPathParseResult {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (trimmed.length === 0) {
    return { configured: false };
  }
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\s?#]/.test(trimmed)
  ) {
    return {
      configured: true,
      ok: false,
      message: INVALID_BROKER_PATH_MESSAGE,
    };
  }
  try {
    const resolved = new URL(trimmed, BROKER_ORIGIN_SENTINEL);
    if (
      resolved.origin !== BROKER_ORIGIN_SENTINEL ||
      resolved.pathname.startsWith("//") ||
      resolved.search !== "" ||
      resolved.hash !== "" ||
      resolved.username !== "" ||
      resolved.password !== ""
    ) {
      return {
        configured: true,
        ok: false,
        message: INVALID_BROKER_PATH_MESSAGE,
      };
    }
  } catch {
    return {
      configured: true,
      ok: false,
      message: INVALID_BROKER_PATH_MESSAGE,
    };
  }
  const basePath = trimmed.replace(/\/+$/, "");
  if (basePath !== "/api/auth/google") {
    return {
      configured: true,
      ok: false,
      message: INVALID_BROKER_PATH_MESSAGE,
    };
  }
  return {
    configured: true,
    ok: true,
    basePath,
  };
}

/** Minimal GIS OAuth token surface the provider relies on. */
export interface GoogleTokenResponse {
  readonly access_token?: string;
  readonly expires_in: number;
  /** Present when GIS resolves the callback with an OAuth error response. */
  readonly error?: string;
  /** Space-separated scopes actually granted (granular consent). */
  readonly scope?: string;
}

/** Minimal GIS OAuth authorization-code surface used in broker mode. */
export interface GoogleCodeResponse {
  readonly code?: string;
  readonly error?: string;
  readonly scope?: string;
}

interface GisTokenClientConfig {
  readonly client_id: string;
  readonly scope: string;
  readonly callback: (response: GoogleTokenResponse) => void;
  readonly error_callback?: (error: { readonly type?: string }) => void;
}

interface GisCodeClientConfig {
  readonly client_id: string;
  readonly scope: string;
  readonly ux_mode: "popup";
  readonly callback: (response: GoogleCodeResponse) => void;
  readonly error_callback?: (error: { readonly type?: string }) => void;
}

interface GisTokenClient {
  requestAccessToken(): void;
}

interface GisCodeClient {
  requestCode(): void;
}

interface GisOauth2 {
  initTokenClient(config: GisTokenClientConfig): GisTokenClient;
  initCodeClient?(config: GisCodeClientConfig): GisCodeClient;
  /** Standard GIS helper for TokenResponse; optional so test doubles may omit it. */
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
  { ok: true; response: Response } | { ok: false; error: StorageProviderError };

type ParseOutcome =
  { ok: true; value: unknown } | { ok: false; error: StorageProviderError };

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
 * Google Drive (v3 REST) storage provider. Uses the GIS token client when no
 * auth broker is configured, or the GIS code client + same-origin broker
 * endpoints (`/exchange`, `/refresh`, `/revoke`) when `VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH`
 * is set. Access tokens and their expiry stay in closure-scoped memory only.
 * Every Drive call flows through `driveFetch`, which maps expected failures
 * into `StorageProviderError` values instead of throwing.
 */
export function createGoogleDriveProvider(
  deps: GoogleDriveDeps = {},
): StorageProvider {
  const fetchImpl = deps.fetchImpl ?? fetch.bind(globalThis);
  const loadGisScript = deps.loadGisScript ?? defaultLoadGisScript;

  let accessToken: string | null = null;
  let tokenExpiresAtMs = 0;
  let sessionId: string | null = null;
  let hasRefreshSession = false;
  let latestBrokerSessionId: string | null = null;
  let uncertainExchangeSessionId: string | null = null;
  let connectGeneration = 0;
  let cancelPendingAuth: (() => void) | null = null;
  let inFlightRefresh: Promise<StorageResult<null>> | null = null;
  const enqueueInstanceBrokerMutation = createSerialQueue();

  function withCrossTabCookieLock<T>(task: () => Promise<T>): Promise<T> {
    const locks =
      typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (locks === undefined || typeof locks.request !== "function") {
      return enqueueModuleBrokerMutation(task);
    }
    let started = false;
    try {
      return locks
        .request(BROKER_COOKIE_LOCK_NAME, () => {
          started = true;
          return task();
        })
        .catch((error: unknown) => {
          if (started) {
            throw error;
          }
          return enqueueModuleBrokerMutation(task);
        });
    } catch {
      return enqueueModuleBrokerMutation(task);
    }
  }

  function enqueueBrokerMutation<T>(task: () => Promise<T>): Promise<T> {
    return enqueueInstanceBrokerMutation(() => withCrossTabCookieLock(task));
  }

  const configuredClientId = (): string | undefined => {
    const clientId = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID;
    return typeof clientId === "string" && clientId.length > 0
      ? clientId
      : undefined;
  };

  const configuredBroker = (): BrokerPathParseResult =>
    parseBrokerPath(import.meta.env.VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH);

  const isConfigured = (): boolean => {
    const broker = configuredBroker();
    if (broker.configured && !broker.ok) {
      return false;
    }
    return configuredClientId() !== undefined;
  };

  const hasUsableToken = (): boolean =>
    accessToken !== null && Date.now() < tokenExpiresAtMs;

  const tokenError = (): { ok: false; error: StorageProviderError } => ({
    ok: false,
    error: { kind: "auth", message: TOKEN_EXPIRED_MESSAGE },
  });

  const cancelledAuthError = (): StorageProviderError => ({
    kind: "auth",
    message: "Google sign-in was cancelled. Connect again when ready.",
  });

  /** Rejects token sign-ins that did not grant the drive.file scope. */
  const hasGrantedDriveScope = (response: GoogleTokenResponse): boolean => {
    const oauth2 = (globalThis as { google?: GisGlobal }).google?.accounts
      .oauth2;
    if (typeof oauth2?.hasGrantedAllScopes === "function") {
      return oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE);
    }
    return typeof response.scope === "string"
      ? response.scope.split(/\s+/).includes(DRIVE_SCOPE)
      : false;
  };

  /**
   * Rejects code-flow responses that explicitly report scopes excluding drive.file.
   * GIS `hasGrantedAllScopes` is documented for `TokenResponse` (with access_token),
   * not `CodeResponse`, so inspect `response.scope` directly here.
   */
  const hasGrantedCodeScope = (response: GoogleCodeResponse): boolean =>
    typeof response.scope === "string" &&
    response.scope.split(/\s+/).includes(DRIVE_SCOPE);

  async function requestBrokerToken(
    url: string,
    init: RequestInit,
  ): Promise<
    | {
        ok: true;
        accessToken: string;
        expiresIn: number;
        sessionId: string | null;
        hasRefreshSession: boolean;
      }
    | {
        ok: false;
        error: StorageProviderError;
        responseReceived: boolean;
        responseOk: boolean;
      }
  > {
    let response: Response;
    let parsed: ParseOutcome;
    const resRef: { current: Response | null } = { current: null };
    try {
      const outcome = await runWithBrokerTimeout(async (signal) => {
        const res = await fetchImpl(url, {
          ...init,
          method: "POST",
          credentials: "same-origin",
          ...(signal !== undefined && init.signal === undefined
            ? { signal }
            : {}),
        });
        resRef.current = res;
        const body = await parseJsonBody(res);
        return { response: res, parsed: body };
      });
      response = outcome.response;
      parsed = outcome.parsed;
    } catch (error) {
      const responseReceived = resRef.current !== null;
      const responseOk = resRef.current?.ok ?? false;
      if (error instanceof BrokerTimeoutError) {
        return {
          ok: false,
          responseReceived,
          responseOk,
          error: {
            kind: "network",
            message:
              "Google Drive authentication service timed out. Check your connection and try again.",
          },
        };
      }
      return {
        ok: false,
        responseReceived,
        responseOk,
        error: {
          kind: "network",
          message:
            "Could not reach the Google Drive authentication service. Check your connection and try again.",
        },
      };
    }

    if (!response.ok) {
      const serverMessage =
        parsed.ok &&
        isRecord(parsed.value) &&
        typeof parsed.value.error === "string" &&
        parsed.value.error.trim().length > 0
          ? parsed.value.error
          : undefined;

      if (
        response.status === 400 ||
        response.status === 401 ||
        response.status === 403
      ) {
        return {
          ok: false,
          responseReceived: true,
          responseOk: false,
          error: {
            kind: "auth",
            message:
              serverMessage ??
              "Your Google Drive session has expired. Reconnect to keep syncing.",
          },
        };
      }
      return {
        ok: false,
        responseReceived: true,
        responseOk: false,
        error: {
          kind: "provider",
          message:
            serverMessage ??
            `Google Drive authentication service failed with status ${response.status}.`,
        },
      };
    }

    if (!parsed.ok) {
      return {
        ok: false,
        responseReceived: true,
        responseOk: true,
        error:
          parsed.error.kind === "network"
            ? {
                kind: "network",
                message:
                  "Could not reach the Google Drive authentication service. Check your connection and try again.",
              }
            : {
                kind: "provider",
                message:
                  "Google Drive authentication service returned an invalid response.",
              },
      };
    }

    if (
      !isRecord(parsed.value) ||
      typeof parsed.value.access_token !== "string" ||
      parsed.value.access_token === "" ||
      typeof parsed.value.expires_in !== "number" ||
      !Number.isFinite(parsed.value.expires_in) ||
      parsed.value.expires_in < 0
    ) {
      return {
        ok: false,
        responseReceived: true,
        responseOk: true,
        error: {
          kind: "provider",
          message:
            "Google Drive authentication service returned an unexpected token response.",
        },
      };
    }

    const rawSessionId = parsed.value.session_id;
    let parsedSessionId: string | null = null;
    if (rawSessionId !== undefined) {
      if (
        typeof rawSessionId !== "string" ||
        rawSessionId.trim().length === 0
      ) {
        return {
          ok: false,
          responseReceived: true,
          responseOk: true,
          error: {
            kind: "provider",
            message:
              "Google Drive authentication service returned an unexpected token response.",
          },
        };
      }
      parsedSessionId = rawSessionId.trim();
    }

    const rawHasRefreshSession = parsed.value.has_refresh_session;
    let parsedHasRefreshSession = true;
    if (rawHasRefreshSession !== undefined) {
      if (typeof rawHasRefreshSession !== "boolean") {
        return {
          ok: false,
          responseReceived: true,
          responseOk: true,
          error: {
            kind: "provider",
            message:
              "Google Drive authentication service returned an unexpected token response.",
          },
        };
      }
      parsedHasRefreshSession = rawHasRefreshSession;
    }

    return {
      ok: true,
      accessToken: parsed.value.access_token,
      expiresIn: parsed.value.expires_in,
      sessionId: parsedSessionId,
      hasRefreshSession: parsedHasRefreshSession,
    };
  }

  function restoreSession(): Promise<StorageResult<null>> {
    const broker = configuredBroker();
    if (!broker.configured) {
      return Promise.resolve({
        ok: false,
        error: {
          kind: "not-configured",
          message:
            "Silent session restore requires a configured Google Drive auth broker.",
        },
      });
    }
    if (!broker.ok) {
      return Promise.resolve({
        ok: false,
        error: { kind: "not-configured", message: broker.message },
      });
    }
    if (inFlightRefresh !== null) {
      return inFlightRefresh;
    }

    const generation = connectGeneration;
    const refreshPromise = enqueueBrokerMutation<StorageResult<null>>(
      async () => {
        if (generation !== connectGeneration) {
          return { ok: false as const, error: cancelledAuthError() };
        }
        const expectedSessionId = sessionId;
        const outcome = await requestBrokerToken(
          `${broker.basePath}/refresh`,
          expectedSessionId !== null
            ? {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ session_id: expectedSessionId }),
              }
            : {},
        );
        if (
          outcome.ok &&
          outcome.sessionId !== null &&
          (expectedSessionId === null ||
            outcome.sessionId === expectedSessionId)
        ) {
          latestBrokerSessionId = outcome.sessionId;
        }
        if (generation !== connectGeneration) {
          return { ok: false as const, error: cancelledAuthError() };
        }
        if (!outcome.ok) {
          if (outcome.error.kind === "auth") {
            accessToken = null;
            tokenExpiresAtMs = 0;
            hasRefreshSession = false;
          }
          return outcome;
        }
        if (
          expectedSessionId !== null &&
          outcome.sessionId !== expectedSessionId
        ) {
          accessToken = null;
          tokenExpiresAtMs = 0;
          hasRefreshSession = false;
          return {
            ok: false as const,
            error: {
              kind: "auth",
              message:
                "Your Google Drive session changed in another tab. Reconnect to keep syncing.",
            },
          };
        }
        latestBrokerSessionId = null;
        accessToken = outcome.accessToken;
        tokenExpiresAtMs = Date.now() + outcome.expiresIn * 1000;
        hasRefreshSession = outcome.hasRefreshSession;
        if (expectedSessionId === null && outcome.sessionId !== null) {
          sessionId = outcome.sessionId;
        }
        return { ok: true as const, value: null };
      },
    ).finally(() => {
      if (inFlightRefresh === refreshPromise) {
        inFlightRefresh = null;
      }
    });

    inFlightRefresh = refreshPromise;
    return refreshPromise;
  }

  async function ensureUsableToken(): Promise<StorageResult<null>> {
    const broker = configuredBroker();
    if (broker.configured) {
      if (accessToken === null) {
        return restoreSession();
      }
      if (!hasRefreshSession) {
        return hasUsableToken() ? { ok: true, value: null } : tokenError();
      }
      if (Date.now() >= tokenExpiresAtMs - REFRESH_BUFFER_MS) {
        return restoreSession();
      }
      return { ok: true, value: null };
    }
    return hasUsableToken() ? { ok: true, value: null } : tokenError();
  }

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

  async function runDriveRequest<T>(
    url: string,
    init: AuthorizedInitInput,
    readBody: (response: Response) => Promise<StorageResult<T>>,
  ): Promise<StorageResult<T>> {
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timerId = setTimeout(() => {
        controller?.abort();
        reject(new DriveTimeoutError());
      }, DRIVE_REQUEST_TIMEOUT_MS);
    });
    timeoutPromise.catch(() => {});
    const operationPromise = (async (): Promise<StorageResult<T>> => {
      const outcome = await driveFetch(
        url,
        authorizedInit({
          ...init,
          ...(controller !== null ? { signal: controller.signal } : {}),
        }),
      );
      if (!outcome.ok) {
        return outcome;
      }
      return readBody(outcome.response);
    })();
    operationPromise.catch(() => {});
    try {
      return await Promise.race([operationPromise, timeoutPromise]);
    } catch (error) {
      if (error instanceof DriveTimeoutError) {
        return {
          ok: false,
          error: {
            kind: "network",
            message:
              "Google Drive request timed out. Check your connection and try again.",
          },
        };
      }
      throw error;
    } finally {
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
    }
  }

  async function createFile(
    name: string,
    json: string,
  ): Promise<StorageResult<RemoteFileRef>> {
    const tokenCheck = await ensureUsableToken();
    if (!tokenCheck.ok) {
      return tokenCheck;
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

    const parsed = await runDriveRequest(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`,
      {
        method: "POST",
        headers: {
          "Content-Type": `multipart/related; boundary=${MULTIPART_BOUNDARY}`,
        },
        body: multipartBody,
      },
      (response) => parseJsonBody(response),
    );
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
    const tokenCheck = await ensureUsableToken();
    if (!tokenCheck.ok) {
      return tokenCheck;
    }
    const parsed = await runDriveRequest(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(ref.id)}?uploadType=media&fields=modifiedTime`,
      {
        method: "PATCH",
        headers: { "Content-Type": FILE_MIME_TYPE },
        body: json,
      },
      (response) => parseJsonBody(response),
    );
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
    const tokenCheck = await ensureUsableToken();
    if (!tokenCheck.ok) {
      return tokenCheck;
    }
    return runDriveRequest(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(ref.id)}?alt=media`,
      { method: "GET" },
      (response) =>
        response
          .text()
          .then((text) => ({ ok: true as const, value: text }))
          .catch(() => readFailure()),
    );
  }

  async function listFiles(): Promise<StorageResult<readonly RemoteFileRef[]>> {
    const tokenCheck = await ensureUsableToken();
    if (!tokenCheck.ok) {
      return tokenCheck;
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
      const parsed = await runDriveRequest(
        `${DRIVE_API_BASE}/files?${params.toString()}`,
        { method: "GET" },
        (response) => parseJsonBody(response),
      );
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

  function runGisCallback<T>(
    settle: (result: StorageResult<T>) => void,
    fn: () => void,
  ): void {
    try {
      fn();
    } catch {
      settle({
        ok: false,
        error: {
          kind: "auth",
          message: "Google sign-in was denied or failed. Try again to connect.",
        },
      });
    }
  }

  function runGisFlow<T>(
    generation: number,
    start: (settle: (result: StorageResult<T>) => void) => void,
  ): Promise<StorageResult<T>> {
    return new Promise<StorageResult<T>>((resolve) => {
      let settled = false;
      const settle = (result: StorageResult<T>): void => {
        if (settled) {
          return;
        }
        settled = true;
        if (cancelPendingAuth === cancelFlow) {
          cancelPendingAuth = null;
        }
        resolve(result);
      };
      const cancelFlow = (): void => {
        settle({ ok: false, error: cancelledAuthError() });
      };
      cancelPendingAuth = cancelFlow;

      const guardedSettle = (result: StorageResult<T>): void => {
        if (generation !== connectGeneration) {
          settle({ ok: false, error: cancelledAuthError() });
          return;
        }
        settle(result);
      };

      try {
        start(guardedSettle);
      } catch {
        settle({
          ok: false,
          error: {
            kind: "auth",
            message: "Google sign-in could not be started. Try again.",
          },
        });
      }
    });
  }

  function connect(): Promise<StorageResult<null>> {
    const broker = configuredBroker();
    if (broker.configured && !broker.ok) {
      return Promise.resolve({
        ok: false,
        error: { kind: "not-configured", message: broker.message },
      });
    }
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
    // Invalidate any pending GIS popup or in-flight silent session restore so a
    // delayed callback or /refresh cannot overwrite the newly signed-in token.
    connectGeneration += 1;
    inFlightRefresh = null;
    const previousCancel = cancelPendingAuth;
    cancelPendingAuth = null;
    previousCancel?.();
    const generation = connectGeneration;
    return (async (): Promise<StorageResult<null>> => {
      // Disconnect during the (awaited) script load must cancel the connect —
      // otherwise authorization starts, and can store a token, after the user
      // explicitly disconnected.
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
          error: cancelledAuthError(),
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

      if (broker.configured && broker.ok) {
        if (typeof gis.accounts.oauth2.initCodeClient !== "function") {
          return {
            ok: false,
            error: {
              kind: "provider",
              message:
                "Google sign-in did not initialize code flow. Reload the app and try again.",
            },
          };
        }
        const initCodeClient = gis.accounts.oauth2.initCodeClient;
        const codeResult = await runGisFlow<string>(generation, (settle) => {
          // Create a per-flow client so stale callbacks from an earlier
          // cancelled flow can never settle a later connect() flow.
          const flowCodeClient = initCodeClient({
            client_id: clientId,
            scope: DRIVE_SCOPE,
            ux_mode: "popup",
            callback: (response) => {
              runGisCallback(settle, () => {
                if (
                  typeof response !== "object" ||
                  response === null ||
                  response.error !== undefined ||
                  typeof response.code !== "string" ||
                  response.code === ""
                ) {
                  settle({
                    ok: false,
                    error: {
                      kind: "auth",
                      message:
                        "Google sign-in was denied or failed. Try again to connect.",
                    },
                  });
                  return;
                }
                if (
                  response.scope !== undefined &&
                  !hasGrantedCodeScope(response)
                ) {
                  settle({
                    ok: false,
                    error: {
                      kind: "auth",
                      message:
                        "Lesswear needs permission to manage files it creates in Drive. Try connecting again and allow Drive access.",
                    },
                  });
                  return;
                }
                settle({ ok: true, value: response.code });
              });
            },
            error_callback: () => {
              settle({
                ok: false,
                error: {
                  kind: "auth",
                  message: "Google sign-in was closed or failed. Try again.",
                },
              });
            },
          });
          flowCodeClient.requestCode();
        });
        if (!codeResult.ok) {
          return codeResult;
        }
        if (generation !== connectGeneration) {
          return { ok: false, error: cancelledAuthError() };
        }
        const candidateSessionId = createBrokerSessionId();
        const exchangeOutcome = await enqueueBrokerMutation(async () => {
          if (generation !== connectGeneration) {
            return { ok: false as const, error: cancelledAuthError() };
          }
          uncertainExchangeSessionId = null;
          const outcome = await requestBrokerToken(
            `${broker.basePath}/exchange`,
            {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                code: codeResult.value,
                session_id: candidateSessionId,
              }),
            },
          );
          if (outcome.ok) {
            latestBrokerSessionId = outcome.sessionId ?? candidateSessionId;
          } else if (outcome.responseReceived && outcome.responseOk) {
            // Set-Cookie is processed when 2xx headers arrive, even if body
            // reading/parsing later fails. Track the pre-sent session ID so a
            // queued or subsequent disconnect still targets the new cookie.
            latestBrokerSessionId = candidateSessionId;
            if (generation === connectGeneration) {
              accessToken = null;
              tokenExpiresAtMs = 0;
              sessionId = null;
              hasRefreshSession = false;
            }
          } else if (!outcome.responseReceived) {
            uncertainExchangeSessionId = candidateSessionId;
          }
          return outcome;
        });
        if (!exchangeOutcome.ok) {
          return exchangeOutcome;
        }
        if (generation !== connectGeneration) {
          return { ok: false, error: cancelledAuthError() };
        }
        latestBrokerSessionId = null;
        uncertainExchangeSessionId = null;
        accessToken = exchangeOutcome.accessToken;
        tokenExpiresAtMs = Date.now() + exchangeOutcome.expiresIn * 1000;
        sessionId = exchangeOutcome.sessionId;
        hasRefreshSession = exchangeOutcome.hasRefreshSession;
        return { ok: true, value: null };
      }

      const tokenResult = await runGisFlow<{
        accessToken: string;
        expiresIn: number;
      }>(generation, (settle) => {
        const flowTokenClient = gis.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (response) => {
            runGisCallback(settle, () => {
              // GIS resolves the callback with an error response too (e.g.
              // consent denied) — never treat that as a successful sign-in.
              if (
                typeof response !== "object" ||
                response === null ||
                response.error !== undefined ||
                typeof response.access_token !== "string" ||
                response.access_token === "" ||
                typeof response.expires_in !== "number"
              ) {
                settle({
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
                settle({
                  ok: false,
                  error: {
                    kind: "auth",
                    message:
                      "Lesswear needs permission to manage files it creates in Drive. Try connecting again and allow Drive access.",
                  },
                });
                return;
              }
              settle({
                ok: true,
                value: {
                  accessToken: response.access_token,
                  expiresIn: response.expires_in,
                },
              });
            });
          },
          error_callback: () => {
            settle({
              ok: false,
              error: {
                kind: "auth",
                message: "Google sign-in was closed or failed. Try again.",
              },
            });
          },
        });
        flowTokenClient.requestAccessToken();
      });
      if (!tokenResult.ok) {
        return tokenResult;
      }
      if (generation !== connectGeneration) {
        return { ok: false, error: cancelledAuthError() };
      }
      accessToken = tokenResult.value.accessToken;
      tokenExpiresAtMs = Date.now() + tokenResult.value.expiresIn * 1000;
      sessionId = null;
      hasRefreshSession = false;
      return { ok: true, value: null };
    })();
  }

  async function postBrokerRevoke(
    basePath: string,
    targetSessionId: string | null,
    options: { readonly readBody?: boolean } = {},
  ): Promise<{ readonly revoked: boolean }> {
    try {
      return await runWithBrokerTimeout(async (signal) => {
        const response = await fetchImpl(
          `${basePath}/revoke`,
          targetSessionId !== null
            ? {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ session_id: targetSessionId }),
                ...(signal !== undefined ? { signal } : {}),
              }
            : {
                method: "POST",
                credentials: "same-origin",
                ...(signal !== undefined ? { signal } : {}),
              },
        );
        if (!options.readBody || !response.ok) {
          return { revoked: false };
        }
        const parsed = await parseJsonBody(response);
        const revoked =
          parsed.ok && isRecord(parsed.value) && parsed.value.revoked === true;
        return { revoked };
      });
    } catch {
      return { revoked: false };
    }
  }

  function disconnect(): void {
    // Invalidate any connection or silent refresh still in flight.
    connectGeneration += 1;
    inFlightRefresh = null;
    // Settle any in-flight sign-in as cancelled so a pending connect()
    // promise never hangs on a popup the user has abandoned.
    const cancel = cancelPendingAuth;
    cancelPendingAuth = null;
    cancel?.();
    const revokeSessionId = sessionId;
    accessToken = null;
    tokenExpiresAtMs = 0;
    sessionId = null;
    hasRefreshSession = false;

    const broker = configuredBroker();
    if (broker.configured && broker.ok) {
      void enqueueBrokerMutation(async () => {
        const knownSessionId = latestBrokerSessionId ?? revokeSessionId;
        const candidateExchangeSessionId = uncertainExchangeSessionId;
        latestBrokerSessionId = null;
        uncertainExchangeSessionId = null;

        if (candidateExchangeSessionId !== null) {
          const needKnownFallback =
            knownSessionId !== null &&
            knownSessionId !== candidateExchangeSessionId;
          const firstOutcome = await postBrokerRevoke(
            broker.basePath,
            candidateExchangeSessionId,
            { readBody: needKnownFallback },
          );
          if (needKnownFallback && !firstOutcome.revoked) {
            await postBrokerRevoke(broker.basePath, knownSessionId);
          }
          return;
        }

        await postBrokerRevoke(broker.basePath, knownSessionId);
      }).catch(() => {});
    }
  }

  return {
    id: "google-drive",
    label: "Google Drive",
    get isConfigured() {
      return isConfigured();
    },
    connect,
    restoreSession,
    disconnect,
    listFiles,
    createFile,
    saveFile,
    loadFile,
  };
}
