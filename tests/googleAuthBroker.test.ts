import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_REVOKE_ENDPOINT,
  GOOGLE_TOKEN_ENDPOINT,
  type GoogleAuthBrokerDeps,
  type GoogleAuthBrokerEnv,
  handleGoogleAuthRequest,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  UPSTREAM_REQUEST_TIMEOUT_MS,
} from "../server/googleAuthBroker";

afterEach(() => {
  vi.useRealTimers();
});

const DEFAULT_ENV: GoogleAuthBrokerEnv = {
  googleClientId: "test-client-id.apps.googleusercontent.com",
  googleClientSecret: "super-secret-client-value-do-not-leak",
  allowedOrigin: "https://lesswear.example",
};

const LOCALHOST_ENV: GoogleAuthBrokerEnv = {
  ...DEFAULT_ENV,
  allowedOrigin: "http://localhost:5173",
};

const LOOPBACK_IP_ENV: GoogleAuthBrokerEnv = {
  ...DEFAULT_ENV,
  allowedOrigin: "http://127.0.0.1:4173",
};

const REFRESH_COOKIE_MAX_AGE = "15552000";

interface RecordedFetchCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly bodyText: string | null;
}

function extractBodyText(body: BodyInit | null | undefined): string | null {
  if (body === null || body === undefined) {
    return null;
  }
  if (typeof body === "string") {
    return body;
  }
  if (body instanceof URLSearchParams) {
    return body.toString();
  }
  return String(body);
}

function makeFetch(
  handler: (call: RecordedFetchCall) => Promise<Response> | Response,
): {
  readonly calls: RecordedFetchCall[];
  readonly deps: GoogleAuthBrokerDeps;
} {
  const calls: RecordedFetchCall[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      const bodyText =
        init?.body !== undefined
          ? extractBodyText(init.body)
          : input instanceof Request
            ? await input.clone().text()
            : null;
      const call: RecordedFetchCall = { url, method, headers, bodyText };
      calls.push(call);
      return handler(call);
    },
  );
  return {
    calls,
    deps: { fetchImpl: fetchMock as unknown as typeof fetch },
  };
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeRequest(
  path: string,
  options: {
    readonly method?: string;
    readonly origin?: string | null;
    readonly secFetchSite?: string | null;
    readonly cookie?: string;
    readonly body?: string;
  } = {},
): Request {
  const method = options.method ?? "POST";
  const headers = new Headers();
  if (options.origin !== null) {
    headers.set("Origin", options.origin ?? DEFAULT_ENV.allowedOrigin);
  }
  if (options.secFetchSite !== undefined && options.secFetchSite !== null) {
    headers.set("Sec-Fetch-Site", options.secFetchSite);
  } else if (options.secFetchSite === undefined) {
    headers.set("Sec-Fetch-Site", "same-origin");
  }
  if (options.cookie !== undefined) {
    headers.set("Cookie", options.cookie);
  }
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  const init: RequestInit =
    options.body !== undefined
      ? { method, headers, body: options.body }
      : { method, headers };
  return new Request(`https://lesswear.example${path}`, init);
}

function encodeSessionCookie(refreshToken: string, sessionId: string): string {
  return encodeURIComponent(
    JSON.stringify({ rt: refreshToken, sid: sessionId }),
  );
}

function assertSessionCookie(
  setCookie: string | null,
  expectedRefreshToken: string,
  options: { readonly maxAge: string; readonly secure: boolean },
): string {
  expect(setCookie).not.toBeNull();
  const attributes = (setCookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const cookiePair = attributes[0] ?? "";
  expect(cookiePair.startsWith(`${REFRESH_COOKIE_NAME}=`)).toBe(true);
  const rawValue = cookiePair.slice(`${REFRESH_COOKIE_NAME}=`.length);
  const decoded = JSON.parse(decodeURIComponent(rawValue)) as {
    rt?: unknown;
    sid?: unknown;
  };
  expect(decoded.rt).toBe(expectedRefreshToken);
  expect(typeof decoded.sid).toBe("string");
  expect((decoded.sid as string).length).toBeGreaterThan(0);
  expect(attributes).toContain("HttpOnly");
  expect(attributes).toContain("SameSite=Strict");
  expect(attributes).toContain(`Path=${REFRESH_COOKIE_PATH}`);
  expect(attributes).toContain(`Max-Age=${options.maxAge}`);
  const hasSecure = attributes.some((attr) => attr.toLowerCase() === "secure");
  expect(hasSecure).toBe(options.secure);
  return decoded.sid as string;
}

function assertRefreshCookie(
  setCookie: string | null,
  expectedValue: string,
  options: { readonly maxAge: string; readonly secure: boolean },
): void {
  expect(setCookie).not.toBeNull();
  const attributes = (setCookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  expect(attributes[0]).toBe(`${REFRESH_COOKIE_NAME}=${expectedValue}`);
  expect(attributes).toContain("HttpOnly");
  expect(attributes).toContain("SameSite=Strict");
  expect(attributes).toContain(`Path=${REFRESH_COOKIE_PATH}`);
  expect(attributes).toContain(`Max-Age=${options.maxAge}`);
  const hasSecure = attributes.some((attr) => attr.toLowerCase() === "secure");
  expect(hasSecure).toBe(options.secure);
}

describe("googleAuthBroker", () => {
  it("exports the expected endpoint, scope, and cookie constants", () => {
    expect(GOOGLE_TOKEN_ENDPOINT).toBe("https://oauth2.googleapis.com/token");
    expect(GOOGLE_REVOKE_ENDPOINT).toBe("https://oauth2.googleapis.com/revoke");
    expect(GOOGLE_DRIVE_SCOPE).toBe(
      "https://www.googleapis.com/auth/drive.file",
    );
    expect(REFRESH_COOKIE_NAME).toBe("lw_gdrive_rt");
    expect(REFRESH_COOKIE_PATH).toBe("/api/auth/google");
  });

  it("returns 405 with Allow: POST and Cache-Control: no-store for non-POST methods", async () => {
    const { calls, deps } = makeFetch(() => makeJsonResponse({}));
    for (const method of ["GET", "PUT", "OPTIONS", "DELETE"] as const) {
      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", { method }),
        DEFAULT_ENV,
        deps,
      );
      expect(response.status, `${method} status`).toBe(405);
      expect(response.headers.get("Allow"), `${method} Allow`).toBe("POST");
      expect(
        response.headers.get("Cache-Control"),
        `${method} Cache-Control`,
      ).toBe("no-store");
    }
    expect(calls).toHaveLength(0);
  });

  it("returns 404 with Cache-Control: no-store for unknown action paths", async () => {
    const { calls, deps } = makeFetch(() => makeJsonResponse({}));
    for (const path of [
      "/api/auth/google/unknown",
      "/api/auth/google",
      "/api/auth/google/exchange/extra",
    ]) {
      const response = await handleGoogleAuthRequest(
        makeRequest(path, { body: JSON.stringify({ code: "abc" }) }),
        DEFAULT_ENV,
        deps,
      );
      expect(response.status, `${path} status`).toBe(404);
      expect(
        response.headers.get("Cache-Control"),
        `${path} Cache-Control`,
      ).toBe("no-store");
    }
    expect(calls).toHaveLength(0);
  });

  it("returns 500 with Cache-Control: no-store and never leaks clientSecret on invalid env", async () => {
    const invalidEnvs: ReadonlyArray<{
      readonly label: string;
      readonly env: GoogleAuthBrokerEnv;
    }> = [
      {
        label: "empty googleClientId",
        env: { ...DEFAULT_ENV, googleClientId: "" },
      },
      {
        label: "empty googleClientSecret",
        env: { ...DEFAULT_ENV, googleClientSecret: "" },
      },
      {
        label: "empty allowedOrigin",
        env: { ...DEFAULT_ENV, allowedOrigin: "" },
      },
      {
        label: "trailing slash on allowedOrigin",
        env: {
          ...DEFAULT_ENV,
          allowedOrigin: `${DEFAULT_ENV.allowedOrigin}/`,
        },
      },
      {
        label: "wildcard allowedOrigin",
        env: { ...DEFAULT_ENV, allowedOrigin: "*" },
      },
      {
        label: "path in allowedOrigin",
        env: {
          ...DEFAULT_ENV,
          allowedOrigin: `${DEFAULT_ENV.allowedOrigin}/path`,
        },
      },
      {
        label: "non-http scheme allowedOrigin",
        env: {
          ...DEFAULT_ENV,
          allowedOrigin: "ftp://lesswear.example",
        },
      },
    ];

    const { calls, deps } = makeFetch(() => makeJsonResponse({}));
    for (const { label, env } of invalidEnvs) {
      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          origin: DEFAULT_ENV.allowedOrigin,
          body: JSON.stringify({ code: "auth-code" }),
        }),
        env,
        deps,
      );
      expect(response.status, `${label} status`).toBe(500);
      expect(
        response.headers.get("Cache-Control"),
        `${label} Cache-Control`,
      ).toBe("no-store");
      const bodyText = await response.text();
      expect(bodyText, `${label} secret leak`).not.toContain(
        DEFAULT_ENV.googleClientSecret,
      );
    }
    expect(calls).toHaveLength(0);
  });

  describe("CSRF and Origin checks", () => {
    it("returns 403 when Origin header is missing", async () => {
      const { calls, deps } = makeFetch(() => makeJsonResponse({}));
      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          origin: null,
          body: JSON.stringify({ code: "auth-code" }),
        }),
        DEFAULT_ENV,
        deps,
      );
      expect(response.status).toBe(403);
      expect(calls).toHaveLength(0);
    });

    it("returns 403 when Origin header does not match allowedOrigin", async () => {
      const { calls, deps } = makeFetch(() => makeJsonResponse({}));
      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          origin: "https://evil.example",
          body: JSON.stringify({ code: "auth-code" }),
        }),
        DEFAULT_ENV,
        deps,
      );
      expect(response.status).toBe(403);
      expect(calls).toHaveLength(0);
    });

    it("returns 403 when Sec-Fetch-Site is present and not same-origin", async () => {
      const { calls, deps } = makeFetch(() => makeJsonResponse({}));
      for (const secFetchSite of ["cross-site", "same-site", "none"]) {
        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/exchange", {
            origin: DEFAULT_ENV.allowedOrigin,
            secFetchSite,
            body: JSON.stringify({ code: "auth-code" }),
          }),
          DEFAULT_ENV,
          deps,
        );
        expect(response.status, `Sec-Fetch-Site: ${secFetchSite}`).toBe(403);
      }
      expect(calls).toHaveLength(0);
    });
  });

  describe("POST /api/auth/google/exchange", () => {
    it("returns 400 for invalid JSON or empty/missing code", async () => {
      const { calls, deps } = makeFetch(() => makeJsonResponse({}));
      for (const body of [
        "{not-valid-json",
        "",
        JSON.stringify({}),
        JSON.stringify({ code: "" }),
        JSON.stringify({ code: "   " }),
        JSON.stringify({ code: 123 }),
      ]) {
        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/exchange", { body }),
          DEFAULT_ENV,
          deps,
        );
        expect(response.status, `body=${body}`).toBe(400);
      }
      expect(calls).toHaveLength(0);
    });

    it("posts authorization_code params to GOOGLE_TOKEN_ENDPOINT and returns token without echoing refresh_token", async () => {
      const refreshToken = "1//0g-test+refresh/token=xyz";
      const { calls, deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.access-token",
          expires_in: 3600,
          refresh_token: refreshToken,
          scope: `openid ${GOOGLE_DRIVE_SCOPE}`,
          token_type: "Bearer",
        }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          secFetchSite: null,
          body: JSON.stringify({ code: "auth-code-123" }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(calls).toHaveLength(1);
      const call = calls[0];
      expect(call?.url).toBe(GOOGLE_TOKEN_ENDPOINT);
      expect(call?.method).toBe("POST");
      expect(call?.headers.get("content-type")).toContain(
        "application/x-www-form-urlencoded",
      );
      const formParams = new URLSearchParams(call?.bodyText ?? "");
      expect(formParams.get("code")).toBe("auth-code-123");
      expect(formParams.get("client_id")).toBe(DEFAULT_ENV.googleClientId);
      expect(formParams.get("client_secret")).toBe(
        DEFAULT_ENV.googleClientSecret,
      );
      expect(formParams.get("redirect_uri")).toBe(DEFAULT_ENV.allowedOrigin);
      expect(formParams.get("grant_type")).toBe("authorization_code");

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const cookieSid = assertSessionCookie(
        response.headers.get("set-cookie"),
        refreshToken,
        { maxAge: REFRESH_COOKIE_MAX_AGE, secure: true },
      );

      const rawBody = await response.text();
      expect(rawBody).not.toContain(refreshToken);
      expect(rawBody).not.toContain(DEFAULT_ENV.googleClientSecret);
      const parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
      expect(parsedBody).toEqual({
        access_token: "ya29.access-token",
        expires_in: 3600,
        session_id: cookieSid,
        has_refresh_session: true,
      });
    });

    it("honors a valid client-supplied session_id on exchange and rejects invalid session_id values", async () => {
      const { calls, deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.client-sid",
          expires_in: 3600,
          refresh_token: "1//client-sid-rt",
          scope: GOOGLE_DRIVE_SCOPE,
        }),
      );

      for (const badSessionId of ["", "   ", 123, null]) {
        const badResponse = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/exchange", {
            body: JSON.stringify({
              code: "auth-code-123",
              session_id: badSessionId,
            }),
          }),
          DEFAULT_ENV,
          deps,
        );
        expect(badResponse.status).toBe(400);
      }
      expect(calls).toHaveLength(0);

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          body: JSON.stringify({
            code: "auth-code-123",
            session_id: "  client-sid-b  ",
          }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(200);
      const cookieSid = assertSessionCookie(
        response.headers.get("set-cookie"),
        "1//client-sid-rt",
        { maxAge: REFRESH_COOKIE_MAX_AGE, secure: true },
      );
      expect(cookieSid).toBe("client-sid-b");
      expect(await response.json()).toEqual({
        access_token: "ya29.client-sid",
        expires_in: 3600,
        session_id: "client-sid-b",
        has_refresh_session: true,
      });
    });

    it("rejects with 403 and revokes the issued token when Google returns a scope string missing GOOGLE_DRIVE_SCOPE", async () => {
      const { calls, deps } = makeFetch((call) => {
        if (call.url === GOOGLE_TOKEN_ENDPOINT) {
          return makeJsonResponse({
            access_token: "ya29.wrong-scope",
            expires_in: 3600,
            refresh_token: "1//should-not-cookie",
            scope: "https://www.googleapis.com/auth/userinfo.email",
          });
        }
        return new Response(null, { status: 200 });
      });

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          body: JSON.stringify({ code: "auth-code-123" }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(403);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(calls).toHaveLength(2);
      expect(calls[1]?.url).toBe(GOOGLE_REVOKE_ENDPOINT);
      expect(new URLSearchParams(calls[1]?.bodyText ?? "").get("token")).toBe(
        "1//should-not-cookie",
      );
      const rawBody = await response.text();
      expect(rawBody).not.toContain("ya29.wrong-scope");
      expect(rawBody).not.toContain("1//should-not-cookie");
    });

    it("falls back to revoking access_token on scope mismatch when refresh_token is omitted and still returns 403 if revoke fails", async () => {
      const { calls, deps } = makeFetch((call) => {
        if (call.url === GOOGLE_TOKEN_ENDPOINT) {
          return makeJsonResponse({
            access_token: "ya29.only-access-wrong-scope",
            expires_in: 3600,
            scope: "https://www.googleapis.com/auth/userinfo.email",
          });
        }
        return Promise.reject(new Error("revoke network error"));
      });

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          body: JSON.stringify({ code: "auth-code-123" }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(403);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(calls).toHaveLength(2);
      expect(calls[1]?.url).toBe(GOOGLE_REVOKE_ENDPOINT);
      expect(new URLSearchParams(calls[1]?.bodyText ?? "").get("token")).toBe(
        "ya29.only-access-wrong-scope",
      );
    });

    it("clears any prior refresh cookie when Google omits refresh_token on exchange", async () => {
      const { deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.no-rt-exchange",
          expires_in: 3600,
          scope: GOOGLE_DRIVE_SCOPE,
        }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeURIComponent("1//account-a-rt")}`,
          body: JSON.stringify({ code: "auth-code-account-b" }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(200);
      assertRefreshCookie(response.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: true,
      });
      const exchangeBody = (await response.json()) as Record<string, unknown>;
      expect(exchangeBody.access_token).toBe("ya29.no-rt-exchange");
      expect(exchangeBody.expires_in).toBe(3600);
      expect(exchangeBody.has_refresh_session).toBe(false);
      expect(typeof exchangeBody.session_id).toBe("string");
      expect((exchangeBody.session_id as string).length).toBeGreaterThan(0);
    });

    it("omits Secure on Set-Cookie only when allowedOrigin starts with http://localhost or http://127.0.0.1", async () => {
      const refreshToken = "1//local-dev-rt";
      const makeExchangeFetch = () =>
        makeFetch(() =>
          makeJsonResponse({
            access_token: "ya29.local",
            expires_in: 3600,
            refresh_token: refreshToken,
            scope: GOOGLE_DRIVE_SCOPE,
          }),
        );

      for (const localEnv of [LOCALHOST_ENV, LOOPBACK_IP_ENV]) {
        const { deps } = makeExchangeFetch();
        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/exchange", {
            origin: localEnv.allowedOrigin,
            body: JSON.stringify({ code: "auth-code-local" }),
          }),
          localEnv,
          deps,
        );
        expect(response.status).toBe(200);
        assertSessionCookie(response.headers.get("set-cookie"), refreshToken, {
          maxAge: REFRESH_COOKIE_MAX_AGE,
          secure: false,
        });
      }

      for (const secureOrigin of [
        "https://localhost:5173",
        "http://app.example.com",
      ]) {
        const { deps } = makeExchangeFetch();
        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/exchange", {
            origin: secureOrigin,
            body: JSON.stringify({ code: "auth-code-secure" }),
          }),
          { ...DEFAULT_ENV, allowedOrigin: secureOrigin },
          deps,
        );
        expect(response.status).toBe(200);
        assertSessionCookie(response.headers.get("set-cookie"), refreshToken, {
          maxAge: REFRESH_COOKIE_MAX_AGE,
          secure: true,
        });
      }
    });
  });

  describe("POST /api/auth/google/refresh", () => {
    it("returns 401 when the lw_gdrive_rt cookie is missing or empty", async () => {
      const { calls, deps } = makeFetch(() => makeJsonResponse({}));
      for (const cookie of [
        undefined,
        "other=value",
        `${REFRESH_COOKIE_NAME}=`,
      ]) {
        const requestOptions = cookie !== undefined ? { cookie } : {};
        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/refresh", requestOptions),
          DEFAULT_ENV,
          deps,
        );
        expect(response.status).toBe(401);
      }
      expect(calls).toHaveLength(0);
    });

    it("refreshes the access token using the cookie and preserves session_id with Cache-Control: no-store", async () => {
      const refreshToken = "1//stored+refresh/token=1";
      const sessionId = "sid-account-a";
      const { calls, deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.refreshed",
          expires_in: 3599,
        }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/refresh", {
          cookie: `other=abc; ${REFRESH_COOKIE_NAME}=${encodeSessionCookie(refreshToken, sessionId)}`,
          body: JSON.stringify({ session_id: sessionId }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(calls).toHaveLength(1);
      const call = calls[0];
      expect(call?.url).toBe(GOOGLE_TOKEN_ENDPOINT);
      expect(call?.method).toBe("POST");
      const formParams = new URLSearchParams(call?.bodyText ?? "");
      expect(formParams.get("refresh_token")).toBe(refreshToken);
      expect(formParams.get("client_id")).toBe(DEFAULT_ENV.googleClientId);
      expect(formParams.get("client_secret")).toBe(
        DEFAULT_ENV.googleClientSecret,
      );
      expect(formParams.get("grant_type")).toBe("refresh_token");

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.json()).toEqual({
        access_token: "ya29.refreshed",
        expires_in: 3599,
        session_id: sessionId,
        has_refresh_session: true,
      });
    });

    it("rejects with 401 without calling Google or clearing the cookie when session_id mismatches", async () => {
      const { calls, deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.account-b",
          expires_in: 3600,
        }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/refresh", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeSessionCookie("1//account-b-rt", "sid-account-b")}`,
          body: JSON.stringify({ session_id: "sid-account-a" }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(401);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(calls).toHaveLength(0);
    });

    it("updates Set-Cookie while preserving session_id when Google returns a rotated refresh_token", async () => {
      const rotatedToken = "1//rotated+refresh/token=2";
      const sessionId = "sid-account-a";
      const { deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.refreshed-rotated",
          expires_in: 3600,
          refresh_token: rotatedToken,
        }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/refresh", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeSessionCookie("1//old-token", sessionId)}`,
          body: JSON.stringify({ session_id: sessionId }),
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const cookieSid = assertSessionCookie(
        response.headers.get("set-cookie"),
        rotatedToken,
        { maxAge: REFRESH_COOKIE_MAX_AGE, secure: true },
      );
      expect(cookieSid).toBe(sessionId);

      const rawBody = await response.text();
      expect(rawBody).not.toContain(rotatedToken);
      expect(JSON.parse(rawBody)).toEqual({
        access_token: "ya29.refreshed-rotated",
        expires_in: 3600,
        session_id: sessionId,
        has_refresh_session: true,
      });
    });

    it("upgrades a legacy plain-token cookie to a structured session cookie on refresh", async () => {
      const refreshToken = "1//legacy-plain-rt";
      const { deps } = makeFetch(() =>
        makeJsonResponse({
          access_token: "ya29.upgraded",
          expires_in: 3600,
        }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/refresh", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}`,
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(response.status).toBe(200);
      const cookieSid = assertSessionCookie(
        response.headers.get("set-cookie"),
        refreshToken,
        { maxAge: REFRESH_COOKIE_MAX_AGE, secure: true },
      );
      expect(await response.json()).toEqual({
        access_token: "ya29.upgraded",
        expires_in: 3600,
        session_id: cookieSid,
        has_refresh_session: true,
      });
    });

    it("returns 401 and clears the cookie with Max-Age=0 when Google returns 400 or 401 invalid_grant", async () => {
      for (const upstreamStatus of [400, 401] as const) {
        const { deps } = makeFetch(() =>
          makeJsonResponse({ error: "invalid_grant" }, upstreamStatus),
        );

        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/refresh", {
            cookie: `${REFRESH_COOKIE_NAME}=${encodeURIComponent("1//revoked")}`,
          }),
          DEFAULT_ENV,
          deps,
        );

        expect(response.status, `upstream ${upstreamStatus}`).toBe(401);
        assertRefreshCookie(response.headers.get("set-cookie"), "", {
          maxAge: "0",
          secure: true,
        });
      }
    });

    it("returns 502 without clearing the cookie when Google returns a deployment error like invalid_client", async () => {
      for (const upstreamStatus of [400, 401] as const) {
        const { deps } = makeFetch(() =>
          makeJsonResponse({ error: "invalid_client" }, upstreamStatus),
        );

        const response = await handleGoogleAuthRequest(
          makeRequest("/api/auth/google/refresh", {
            cookie: `${REFRESH_COOKIE_NAME}=${encodeURIComponent("1//still-valid")}`,
          }),
          DEFAULT_ENV,
          deps,
        );

        expect(response.status, `upstream ${upstreamStatus}`).toBe(502);
        expect(response.headers.get("set-cookie")).toBeNull();
      }
    });
  });

  describe("POST /api/auth/google/revoke", () => {
    it("calls GOOGLE_REVOKE_ENDPOINT with token when cookie is present, clears cookie, and returns 200 { revoked: true }", async () => {
      const refreshToken = "1//token+to/revoke=9";
      const { calls, deps } = makeFetch(
        () => new Response(null, { status: 200 }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}`,
        }),
        DEFAULT_ENV,
        deps,
      );

      expect(calls).toHaveLength(1);
      const call = calls[0];
      expect(call?.url.startsWith(GOOGLE_REVOKE_ENDPOINT)).toBe(true);
      expect(call?.method).toBe("POST");
      const tokenFromQuery = call
        ? new URL(call.url).searchParams.get("token")
        : null;
      const tokenFromBody = call?.bodyText
        ? new URLSearchParams(call.bodyText).get("token")
        : null;
      expect(tokenFromQuery ?? tokenFromBody).toBe(refreshToken);

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      assertRefreshCookie(response.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: true,
      });
      expect(await response.json()).toEqual({ revoked: true });
    });

    it("clears cookie and returns 200 { revoked: true } when cookie is absent", async () => {
      const { calls, deps } = makeFetch(
        () => new Response(null, { status: 200 }),
      );

      const response = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          origin: LOCALHOST_ENV.allowedOrigin,
        }),
        LOCALHOST_ENV,
        deps,
      );

      expect(calls).toHaveLength(0);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      assertRefreshCookie(response.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: false,
      });
      expect(await response.json()).toEqual({ revoked: true });
    });

    it("clears cookie and returns 200 { revoked: true } even when Google revoke fails or throws", async () => {
      const httpFail = makeFetch(() =>
        makeJsonResponse({ error: "invalid_token" }, 400),
      );
      const httpFailResponse = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          cookie: `${REFRESH_COOKIE_NAME}=1%2F%2Fstale`,
        }),
        DEFAULT_ENV,
        httpFail.deps,
      );
      expect(httpFailResponse.status).toBe(200);
      expect(httpFailResponse.headers.get("Cache-Control")).toBe("no-store");
      assertRefreshCookie(httpFailResponse.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: true,
      });
      expect(await httpFailResponse.json()).toEqual({ revoked: true });

      const networkFail = makeFetch(() => {
        throw new Error("upstream unreachable");
      });
      const networkFailResponse = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          cookie: `${REFRESH_COOKIE_NAME}=1%2F%2Fstale`,
        }),
        DEFAULT_ENV,
        networkFail.deps,
      );
      expect(networkFailResponse.status).toBe(200);
      expect(networkFailResponse.headers.get("Cache-Control")).toBe("no-store");
      assertRefreshCookie(networkFailResponse.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: true,
      });
      expect(await networkFailResponse.json()).toEqual({ revoked: true });
    });

    it("revokes and clears the cookie when session_id matches, and leaves newer sessions untouched on mismatch", async () => {
      const { calls: mismatchCalls, deps: mismatchDeps } = makeFetch(
        () => new Response(null, { status: 200 }),
      );
      const mismatchResponse = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeSessionCookie("1//account-b-rt", "sid-account-b")}`,
          body: JSON.stringify({ session_id: "sid-account-a" }),
        }),
        DEFAULT_ENV,
        mismatchDeps,
      );
      expect(mismatchResponse.status).toBe(200);
      expect(mismatchResponse.headers.get("set-cookie")).toBeNull();
      expect(mismatchCalls).toHaveLength(0);
      expect(await mismatchResponse.json()).toEqual({ revoked: false });

      const { calls: matchCalls, deps: matchDeps } = makeFetch(
        () => new Response(null, { status: 200 }),
      );
      const matchResponse = await handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeSessionCookie("1//account-a-rt", "sid-account-a")}`,
          body: JSON.stringify({ session_id: "sid-account-a" }),
        }),
        DEFAULT_ENV,
        matchDeps,
      );
      expect(matchResponse.status).toBe(200);
      expect(matchCalls).toHaveLength(1);
      expect(
        new URLSearchParams(matchCalls[0]?.bodyText ?? "").get("token"),
      ).toBe("1//account-a-rt");
      assertRefreshCookie(matchResponse.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: true,
      });
      expect(await matchResponse.json()).toEqual({ revoked: true });
    });
  });

  describe("upstream request deadlines", () => {
    it("bounds upstream token and revoke requests below the 10s browser deadline", async () => {
      expect(UPSTREAM_REQUEST_TIMEOUT_MS).toBeGreaterThan(0);
      expect(UPSTREAM_REQUEST_TIMEOUT_MS).toBeLessThan(10_000);

      vi.useFakeTimers();

      const abortedSignals: boolean[] = [];
      const stalledFetch = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) => {
          init?.signal?.addEventListener("abort", () => {
            abortedSignals.push(true);
          });
          return new Promise<Response>(() => {});
        },
      ) as unknown as typeof fetch;

      // 1. Stalled upstream revoke still returns 200 and clears the cookie.
      const revokePromise = handleGoogleAuthRequest(
        makeRequest("/api/auth/google/revoke", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeSessionCookie("1//stalled-rt", "sid-stalled")}`,
          body: JSON.stringify({ session_id: "sid-stalled" }),
        }),
        DEFAULT_ENV,
        { fetchImpl: stalledFetch },
      );
      await vi.advanceTimersByTimeAsync(UPSTREAM_REQUEST_TIMEOUT_MS);
      const revokeResponse = await revokePromise;
      expect(revokeResponse.status).toBe(200);
      assertRefreshCookie(revokeResponse.headers.get("set-cookie"), "", {
        maxAge: "0",
        secure: true,
      });
      expect(await revokeResponse.json()).toEqual({ revoked: true });
      expect(abortedSignals).toHaveLength(1);

      // 2. Stalled upstream token fetch returns 502 and aborts upstream.
      const exchangePromise = handleGoogleAuthRequest(
        makeRequest("/api/auth/google/exchange", {
          body: JSON.stringify({ code: "auth-code-timeout" }),
        }),
        DEFAULT_ENV,
        { fetchImpl: stalledFetch },
      );
      await vi.advanceTimersByTimeAsync(UPSTREAM_REQUEST_TIMEOUT_MS);
      const exchangeResponse = await exchangePromise;
      expect(exchangeResponse.status).toBe(502);
      expect(exchangeResponse.headers.get("set-cookie")).toBeNull();
      expect(abortedSignals).toHaveLength(2);

      // 3. Stalled upstream token JSON body read also times out to 502 without clearing cookie.
      const stalledBodyFetch = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) => {
          init?.signal?.addEventListener("abort", () => {
            abortedSignals.push(true);
          });
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => new Promise<unknown>(() => {}),
          } as unknown as Response);
        },
      ) as unknown as typeof fetch;

      const refreshPromise = handleGoogleAuthRequest(
        makeRequest("/api/auth/google/refresh", {
          cookie: `${REFRESH_COOKIE_NAME}=${encodeSessionCookie("1//body-stall", "sid-body")}`,
          body: JSON.stringify({ session_id: "sid-body" }),
        }),
        DEFAULT_ENV,
        { fetchImpl: stalledBodyFetch },
      );
      await vi.advanceTimersByTimeAsync(UPSTREAM_REQUEST_TIMEOUT_MS);
      const refreshResponse = await refreshPromise;
      expect(refreshResponse.status).toBe(502);
      expect(refreshResponse.headers.get("set-cookie")).toBeNull();
      expect(abortedSignals).toHaveLength(3);
    });
  });
});
