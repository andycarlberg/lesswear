export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const REFRESH_COOKIE_NAME = "lw_gdrive_rt";
export const REFRESH_COOKIE_PATH = "/api/auth/google";

const REFRESH_COOKIE_MAX_AGE_SECONDS = 15552000;
export const UPSTREAM_REQUEST_TIMEOUT_MS = 8_000;

class UpstreamTimeoutError extends Error {
  constructor() {
    super("Google authentication upstream request timed out.");
    this.name = "UpstreamTimeoutError";
  }
}

async function runWithUpstreamTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options: {
    readonly timeoutMs?: number;
    readonly callerSignal?: AbortSignal;
  } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? UPSTREAM_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const callerSignal = options.callerSignal;
  const onCallerAbort = (): void => {
    controller.abort(callerSignal?.reason);
  };
  if (callerSignal !== undefined) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      reject(new UpstreamTimeoutError());
    }, timeoutMs);
  });
  timeoutPromise.catch(() => {});

  let operationPromise: Promise<T>;
  try {
    operationPromise = Promise.resolve(operation(controller.signal));
  } catch (error) {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    callerSignal?.removeEventListener("abort", onCallerAbort);
    throw error;
  }
  operationPromise.catch(() => {});

  try {
    return await Promise.race([operationPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

export interface GoogleAuthBrokerEnv {
  readonly googleClientId: string;
  readonly googleClientSecret: string;
  readonly allowedOrigin: string;
}

export interface GoogleAuthBrokerDeps {
  readonly fetchImpl?: typeof fetch;
}

type BrokerAction = "exchange" | "refresh" | "revoke";

interface TokenEndpointResponse {
  readonly access_token?: unknown;
  readonly expires_in?: unknown;
  readonly refresh_token?: unknown;
  readonly scope?: unknown;
}

function createJsonResponse(
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  if (extraHeaders !== undefined) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isValidEnv(env: GoogleAuthBrokerEnv): boolean {
  if (
    env.googleClientId.trim().length === 0 ||
    env.googleClientSecret.trim().length === 0 ||
    env.allowedOrigin.trim().length === 0
  ) {
    return false;
  }
  if (env.allowedOrigin === "*" || env.allowedOrigin.endsWith("/")) {
    return false;
  }
  try {
    const parsed = new URL(env.allowedOrigin);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === env.allowedOrigin
    );
  } catch {
    return false;
  }
}

function isLocalHttpOrigin(allowedOrigin: string): boolean {
  try {
    const parsed = new URL(allowedOrigin);
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function buildRefreshCookieHeader(
  encodedValue: string,
  maxAgeSeconds: number,
  allowedOrigin: string,
): string {
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodedValue}`,
    "HttpOnly",
    "SameSite=Strict",
    `Path=${REFRESH_COOKIE_PATH}`,
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (!isLocalHttpOrigin(allowedOrigin)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

interface RefreshCookiePayload {
  readonly refreshToken: string;
  readonly sessionId: string | null;
}

function serializeRefreshCookie(
  refreshToken: string,
  sessionId: string,
): string {
  return encodeURIComponent(
    JSON.stringify({ rt: refreshToken, sid: sessionId }),
  );
}

function parseRefreshCookie(
  cookieHeader: string | null,
): RefreshCookiePayload | null {
  if (cookieHeader === null) {
    return null;
  }
  for (const segment of cookieHeader.split(";")) {
    const separatorIndex = segment.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }
    const name = segment.slice(0, separatorIndex).trim();
    if (name !== REFRESH_COOKIE_NAME) {
      continue;
    }
    const rawValue = segment.slice(separatorIndex + 1).trim();
    if (rawValue.length === 0) {
      return null;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawValue);
    } catch {
      return null;
    }
    if (decoded.length === 0) {
      return null;
    }
    if (!decoded.startsWith("{")) {
      return { refreshToken: decoded, sessionId: null };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(decoded);
    } catch {
      return null;
    }
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.rt !== "string" ||
      record.rt.length === 0 ||
      typeof record.sid !== "string" ||
      record.sid.trim().length === 0
    ) {
      return null;
    }
    return { refreshToken: record.rt, sessionId: record.sid.trim() };
  }
  return null;
}

function resolveAction(requestUrl: string): BrokerAction | null {
  try {
    const { pathname } = new URL(requestUrl);
    if (pathname === `${REFRESH_COOKIE_PATH}/exchange`) {
      return "exchange";
    }
    if (pathname === `${REFRESH_COOKIE_PATH}/refresh`) {
      return "refresh";
    }
    if (pathname === `${REFRESH_COOKIE_PATH}/revoke`) {
      return "revoke";
    }
    return null;
  } catch {
    return null;
  }
}

async function parseJsonObjectBody(
  request: Request,
): Promise<
  | { readonly ok: true; readonly record: Record<string, unknown> | null }
  | { readonly ok: false }
> {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return { ok: false };
  }
  if (rawBody.trim().length === 0) {
    return { ok: true, record: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { ok: false };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false };
  }
  return { ok: true, record: parsed as Record<string, unknown> };
}

type ExchangePayloadResult =
  | {
      readonly ok: true;
      readonly code: string;
      readonly sessionId: string | undefined;
    }
  | { readonly ok: false; readonly error: string };

async function parseExchangePayload(
  request: Request,
): Promise<ExchangePayloadResult> {
  const parsed = await parseJsonObjectBody(request);
  if (!parsed.ok || parsed.record === null) {
    return { ok: false, error: "Missing authorization code." };
  }
  const code = parsed.record.code;
  if (typeof code !== "string" || code.trim().length === 0) {
    return { ok: false, error: "Missing authorization code." };
  }
  const sessionId = parsed.record.session_id;
  if (sessionId !== undefined) {
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      return { ok: false, error: "Invalid session identifier." };
    }
    return {
      ok: true,
      code: code.trim(),
      sessionId: sessionId.trim(),
    };
  }
  return { ok: true, code: code.trim(), sessionId: undefined };
}

async function parseOptionalSessionId(
  request: Request,
): Promise<
  | { readonly ok: true; readonly sessionId: string | undefined }
  | { readonly ok: false }
> {
  const parsed = await parseJsonObjectBody(request);
  if (!parsed.ok) {
    return { ok: false };
  }
  if (parsed.record === null || parsed.record.session_id === undefined) {
    return { ok: true, sessionId: undefined };
  }
  const sessionId = parsed.record.session_id;
  if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
    return { ok: false };
  }
  return { ok: true, sessionId: sessionId.trim() };
}

interface TokenPayload {
  readonly accessToken: string;
  readonly expiresIn: number;
  readonly refreshToken: string | null;
  readonly scope: string;
}

function parseTokenPayload(payload: unknown): TokenPayload | null {
  if (
    payload === null ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return null;
  }
  const record = payload as TokenEndpointResponse;
  if (
    typeof record.access_token !== "string" ||
    record.access_token.length === 0 ||
    typeof record.expires_in !== "number" ||
    !Number.isFinite(record.expires_in)
  ) {
    return null;
  }
  const refreshToken =
    typeof record.refresh_token === "string" && record.refresh_token.length > 0
      ? record.refresh_token
      : null;
  const scope = typeof record.scope === "string" ? record.scope : "";
  return {
    accessToken: record.access_token,
    expiresIn: record.expires_in,
    refreshToken,
    scope,
  };
}

type TokenEndpointResult =
  | { readonly kind: "ok"; readonly data: TokenPayload }
  | { readonly kind: "network_error" }
  | {
      readonly kind: "http_error";
      readonly status: number;
      readonly errorCode?: string | undefined;
    }
  | { readonly kind: "invalid_payload" };

async function postTokenEndpoint(
  params: Record<string, string>,
  fetchFn: typeof fetch,
  callerSignal?: AbortSignal,
): Promise<TokenEndpointResult> {
  try {
    return await runWithUpstreamTimeout(
      async (signal) => {
        let upstreamResponse: Response;
        try {
          upstreamResponse = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams(params).toString(),
            signal,
          });
        } catch {
          return { kind: "network_error" };
        }

        if (!upstreamResponse.ok) {
          let errorCode: string | undefined;
          try {
            const errorBody: unknown = await upstreamResponse.json();
            if (
              errorBody !== null &&
              typeof errorBody === "object" &&
              !Array.isArray(errorBody)
            ) {
              const rawError = (errorBody as { readonly error?: unknown })
                .error;
              if (typeof rawError === "string" && rawError.length > 0) {
                errorCode = rawError;
              }
            }
          } catch {
            // Ignore non-JSON error bodies.
          }
          return {
            kind: "http_error",
            status: upstreamResponse.status,
            errorCode,
          };
        }

        let parsedPayload: unknown;
        try {
          parsedPayload = await upstreamResponse.json();
        } catch {
          return { kind: "invalid_payload" };
        }

        const tokenData = parseTokenPayload(parsedPayload);
        if (tokenData === null) {
          return { kind: "invalid_payload" };
        }

        return { kind: "ok", data: tokenData };
      },
      callerSignal !== undefined ? { callerSignal } : {},
    );
  } catch {
    return { kind: "network_error" };
  }
}

function buildTokenSuccessResponse(
  tokenData: TokenPayload,
  sessionId: string,
  allowedOrigin: string,
  options: {
    readonly clearIfMissingRefreshToken?: boolean;
    readonly persistRefreshToken?: string | null;
    readonly hasRefreshSession?: boolean;
  } = {},
): Response {
  const headers: Record<string, string> = {};
  const cookieRefreshToken =
    tokenData.refreshToken ?? options.persistRefreshToken ?? null;
  if (cookieRefreshToken !== null) {
    headers["Set-Cookie"] = buildRefreshCookieHeader(
      serializeRefreshCookie(cookieRefreshToken, sessionId),
      REFRESH_COOKIE_MAX_AGE_SECONDS,
      allowedOrigin,
    );
  } else if (options.clearIfMissingRefreshToken === true) {
    // Clear any prior account's refresh cookie if Google omits refresh_token
    // on an exchange, avoiding a silent cross-account cookie/token mismatch.
    headers["Set-Cookie"] = buildRefreshCookieHeader("", 0, allowedOrigin);
  }
  const hasRefreshSession =
    options.hasRefreshSession ?? cookieRefreshToken !== null;
  return createJsonResponse(
    {
      access_token: tokenData.accessToken,
      expires_in: tokenData.expiresIn,
      session_id: sessionId,
      has_refresh_session: hasRefreshSession,
    },
    200,
    headers,
  );
}

async function handleExchange(
  request: Request,
  env: GoogleAuthBrokerEnv,
  fetchFn: typeof fetch,
): Promise<Response> {
  const payload = await parseExchangePayload(request);
  if (!payload.ok) {
    return createJsonResponse({ error: payload.error }, 400);
  }

  const result = await postTokenEndpoint(
    {
      code: payload.code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: env.allowedOrigin,
      grant_type: "authorization_code",
    },
    fetchFn,
    request.signal,
  );

  if (result.kind === "network_error") {
    return createJsonResponse(
      { error: "Unable to reach Google token endpoint." },
      502,
    );
  }
  if (result.kind === "http_error") {
    const status = result.status >= 400 && result.status < 500 ? 400 : 502;
    return createJsonResponse({ error: "Token exchange rejected." }, status);
  }
  if (result.kind === "invalid_payload") {
    return createJsonResponse(
      { error: "Invalid response from Google token endpoint." },
      502,
    );
  }

  const grantedScopes = result.data.scope.split(/\s+/).filter(Boolean);
  if (!grantedScopes.includes(GOOGLE_DRIVE_SCOPE)) {
    // Google keeps partial-consent grants live after exchange; revoke the
    // issued token before rejecting so no orphaned grant lingers upstream.
    await revokeUpstreamToken(
      result.data.refreshToken ?? result.data.accessToken,
      fetchFn,
      request.signal,
    );
    return createJsonResponse(
      { error: "Required Google Drive scope was not granted." },
      403,
    );
  }

  return buildTokenSuccessResponse(
    result.data,
    payload.sessionId ?? crypto.randomUUID(),
    env.allowedOrigin,
    {
      clearIfMissingRefreshToken: true,
    },
  );
}

async function handleRefresh(
  request: Request,
  env: GoogleAuthBrokerEnv,
  fetchFn: typeof fetch,
): Promise<Response> {
  const parsedBody = await parseOptionalSessionId(request);
  if (!parsedBody.ok) {
    return createJsonResponse({ error: "Invalid session identifier." }, 400);
  }

  const refreshCookie = parseRefreshCookie(request.headers.get("Cookie"));
  if (refreshCookie === null) {
    return createJsonResponse({ error: "Missing refresh session." }, 401);
  }

  if (
    parsedBody.sessionId !== undefined &&
    refreshCookie.sessionId !== parsedBody.sessionId
  ) {
    // Another tab replaced the refresh cookie for a different session; fail
    // without calling Google or clearing the newer session's cookie.
    return createJsonResponse(
      { error: "Google Drive session changed. Reconnect to keep syncing." },
      401,
    );
  }

  const result = await postTokenEndpoint(
    {
      refresh_token: refreshCookie.refreshToken,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      grant_type: "refresh_token",
    },
    fetchFn,
    request.signal,
  );

  if (result.kind === "network_error") {
    return createJsonResponse(
      { error: "Unable to reach Google token endpoint." },
      502,
    );
  }
  if (result.kind === "http_error") {
    if (result.errorCode === "invalid_grant") {
      return createJsonResponse(
        { error: "Refresh session expired or revoked." },
        401,
        {
          "Set-Cookie": buildRefreshCookieHeader("", 0, env.allowedOrigin),
        },
      );
    }
    return createJsonResponse({ error: "Token refresh failed." }, 502);
  }
  if (result.kind === "invalid_payload") {
    return createJsonResponse(
      { error: "Invalid response from Google token endpoint." },
      502,
    );
  }

  const sessionId = refreshCookie.sessionId ?? crypto.randomUUID();
  return buildTokenSuccessResponse(result.data, sessionId, env.allowedOrigin, {
    persistRefreshToken:
      refreshCookie.sessionId === null ? refreshCookie.refreshToken : null,
    hasRefreshSession: true,
  });
}

async function revokeUpstreamToken(
  token: string,
  fetchFn: typeof fetch,
  callerSignal?: AbortSignal,
): Promise<void> {
  try {
    await runWithUpstreamTimeout(
      (signal) =>
        fetchFn(GOOGLE_REVOKE_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ token }).toString(),
          signal,
        }),
      callerSignal !== undefined ? { callerSignal } : {},
    );
  } catch {
    // Best-effort upstream revocation: callers still clear/return as expected.
  }
}

async function handleRevoke(
  request: Request,
  env: GoogleAuthBrokerEnv,
  fetchFn: typeof fetch,
): Promise<Response> {
  const parsedBody = await parseOptionalSessionId(request);
  if (!parsedBody.ok) {
    return createJsonResponse({ error: "Invalid session identifier." }, 400);
  }

  const refreshCookie = parseRefreshCookie(request.headers.get("Cookie"));
  if (
    parsedBody.sessionId !== undefined &&
    (refreshCookie === null || refreshCookie.sessionId !== parsedBody.sessionId)
  ) {
    // Another tab already replaced (or cleared) the cookie; leave it intact.
    return createJsonResponse({ revoked: false }, 200);
  }

  if (refreshCookie !== null) {
    await revokeUpstreamToken(
      refreshCookie.refreshToken,
      fetchFn,
      request.signal,
    );
  }

  return createJsonResponse({ revoked: true }, 200, {
    "Set-Cookie": buildRefreshCookieHeader("", 0, env.allowedOrigin),
  });
}

export async function handleGoogleAuthRequest(
  request: Request,
  env: GoogleAuthBrokerEnv,
  deps: GoogleAuthBrokerDeps = {},
): Promise<Response> {
  if (request.method.toUpperCase() !== "POST") {
    return createJsonResponse({ error: "Method not allowed." }, 405, {
      Allow: "POST",
    });
  }

  if (!isValidEnv(env)) {
    return createJsonResponse({ error: "Broker is not configured." }, 500);
  }

  const origin = request.headers.get("Origin");
  if (origin === null || origin !== env.allowedOrigin) {
    return createJsonResponse({ error: "Origin not allowed." }, 403);
  }

  const secFetchSite = request.headers.get("Sec-Fetch-Site");
  if (secFetchSite !== null && secFetchSite !== "same-origin") {
    return createJsonResponse({ error: "Cross-origin request rejected." }, 403);
  }

  const action = resolveAction(request.url);
  if (action === null) {
    return createJsonResponse({ error: "Not found." }, 404);
  }

  const fetchFn = deps.fetchImpl ?? fetch;
  switch (action) {
    case "exchange":
      return handleExchange(request, env, fetchFn);
    case "refresh":
      return handleRefresh(request, env, fetchFn);
    case "revoke":
      return handleRevoke(request, env, fetchFn);
  }
}
