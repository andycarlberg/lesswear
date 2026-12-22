# Stateless OAuth Token Broker and Phased Automatic Sync

- Status: accepted
- Date: 2026-12-22

## Context and Problem Statement

Lesswear's BYO Google Drive integration (#35, `src/lib/storageProviders/googleDrive.ts`) uses browser-only Google Identity Services (`initTokenClient`), which issues short-lived (~1 hour) in-memory access tokens and never issues refresh tokens. Reloading the page drops the OAuth session and forces manual reconnection before saving or opening.

Meanwhile, `src/hooks/useStorageSync.ts` and `src/lib/syncEngine.ts` rely on whole-file `modifiedTime` conflict detection with explicit manual Save/Open actions. Turning on automatic background sync without item-level merge semantics would trigger frequent overwrite prompts or silently clobber edits across an active multi-device workflow (#19, #45).

Lesswear previously avoided all server-side code by citing the draw.io model, but draw.io (`app.diagrams.net`) itself runs a small stateless OAuth token-exchange endpoint for Google Drive because Google OAuth requires a `client_secret` to issue web refresh tokens.

## Considered Options

- **Stay 100% static with lower-friction GIS (`prompt: ""`)** — reduces reconnect clicks when a single Google session is active, but still expires after ~1 hour and is blocked by third-party cookie restrictions / popup blockers without an explicit user gesture. Does not enable true background sync.
- **Stay 100% static with a browser PKCE refresh-token provider (Dropbox) or token-based BYO (WebDAV / S3 / GitHub Gist)** — avoids server code, but trades away mainstream Google Drive adoption and requires persisting refresh tokens or personal access tokens in `localStorage` (OneDrive was also rejected because MSAL SPA refresh tokens expire after 24 hours of inactivity, breaking weekly wardrobe use).
- **Stateless, verifiable, runtime-agnostic Google OAuth token-exchange broker (draw.io model) paired with a static GIS fallback and a decoupled client-side merge layer.**
- **Full stateful E2EE zero-knowledge sync relay (Actual-Budget model, #19)** — provides seamless cross-device sync without OAuth quirks, but introduces database storage, uptime, backups, abuse/quota management, and Terms of Service obligations disproportionate to solving OAuth session persistence.

## Decision Outcome

Chosen option: **Stateless, verifiable, runtime-agnostic Google OAuth token-exchange broker paired with a static GIS fallback and a decoupled client-side merge layer**, delivered in three phases:

1. **Phase 1 — Stateless OAuth broker & persistent sessions (#45):**
   - **Core handler outside `src/`:** Implement all broker logic in `server/googleAuthBroker.ts` (outside `src/` so Vite never bundles it), written strictly against Web Standard APIs (`Request`, `Response`, `Headers`, `URL`, `fetch`, `crypto.subtle`) with zero runtime npm dependencies and zero platform-specific imports.
   - **Three `POST` actions:**
     - `/exchange` — receives the one-time OAuth `code` from GIS `initCodeClient({ ux_mode: "popup" })`, exchanges it with Google using `GOOGLE_DRIVE_CLIENT_SECRET` and `redirect_uri: env.allowedOrigin` (the calling page's origin), stores the refresh token directly in an `HttpOnly; Secure; SameSite=Strict; Path=/api/auth/google` cookie (single plain `HttpOnly` cookie path with no `COOKIE_SECRET` / AEAD wrapping, keeping one fewer secret to manage and rotate), and returns `{ access_token, expires_in }`.
     - `/refresh` — reads only that `HttpOnly` cookie, requests a fresh access token from Google, and returns `{ access_token, expires_in }`.
     - `/revoke` — calls Google's token-revocation endpoint and clears the cookie (`Max-Age=0`).
   - **Security, origin-lock & verifiability contract:** The deployed broker on `lesswear.app` is locked strictly to `lesswear.app` (`GOOGLE_DRIVE_AUTH_ALLOWED_ORIGIN=https://lesswear.app` in production, `http://localhost:5173` in local dev; no trailing slash, no wildcards, never reflected from the request's `Origin` header). Cross-origin self-hosters cannot reuse the `lesswear.app` broker because Google OAuth enforces exact non-wildcard Authorized JavaScript origins and cross-origin cookies would require downgrading `SameSite=Strict` and still fail under Safari ITP / Firefox ETP; self-hosters either use static GIS or deploy the same Web-Standard broker on their own origin. The broker enforces `Sec-Fetch-Site: same-origin` / `Origin` matching, `Cache-Control: no-store`, and `drive.file` scope validation; it never persists state, never logs tokens, and never touches or proxies wardrobe JSON (all Drive reads and writes continue directly browser ↔ `www.googleapis.com/drive/v3/...`). Static invariants in `tests/invariants.repo.test.ts` will enforce zero runtime dependencies, no `src/` imports in `server/`, and outbound calls restricted exclusively to `https://oauth2.googleapis.com/token` and `https://oauth2.googleapis.com/revoke`.
   - **Platform decoupling:** The initial Vercel deployment uses a thin ~5-line Web Standard adapter (`api/auth/google/[action].ts`), making future migration to Cloudflare Pages Functions, Netlify Functions v2, Deno/Bun, or a self-hosted Node container trivial.
   - **Environment variable contract & static fallback:**
     - Client (build-time, `VITE_*`): `VITE_GOOGLE_DRIVE_CLIENT_ID` enables Google Drive BYO sync (100% static GIS mode by default); `VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH` (optional, e.g. `/api/auth/google`, must be a same-origin path starting with `/` and not `//`) enables persistent sessions via the broker. When unset (GitHub Pages, offline Docker, static self-hosts), `googleDrive.ts` falls back to the existing 100% static client-side GIS flow unchanged.
     - Server (runtime-only, never `VITE_*`): `GOOGLE_DRIVE_CLIENT_ID` (matches `VITE_GOOGLE_DRIVE_CLIENT_ID`, kept separate so `server/` stays decoupled from Vite), `GOOGLE_DRIVE_CLIENT_SECRET`, and `GOOGLE_DRIVE_AUTH_ALLOWED_ORIGIN`.

2. **Phase 2 — Deterministic client-side merge layer (#19 data model, 100% static):**
   - Bump `SCHEMA_VERSION` to add per-item `updatedAt`, soft-delete tombstones, and per-field profile timestamps, paired with a pure `mergeAppState` engine so offline edits across devices merge deterministically instead of colliding at file granularity.

3. **Phase 3 — Automatic background sync:**
   - Add debounced auto-push on local mutations and auto-pull/merge on mount, `visibilitychange`, and `online` reconnect, while keeping manual "Open another file" destructive-restore gating intact.

4. **Orthogonal / deferred — Optional E2EE (#19 encryption) and self-hosted sync relay:**
   - Client-side AES-GCM encryption can wrap serialized payloads independently of transport later; a stateful E2EE sync relay remains deferred until there is demand beyond Google Drive.

### Consequences

- Good, because mainstream users get reload-persistent Google Drive sessions with zero database, zero user accounts, and no wardrobe data ever transiting Lesswear servers.
- Good, because advanced users can audit ~100 lines of dependency-free code, verify in DevTools that wardrobe JSON flows only between browser and Google Drive, and rely on static repo invariants.
- Good, because the Web Standard `Request -> Response` core decouples the implementation from Vercel and enables fast in-process Vitest testing without platform CLIs.
- Good, because static self-hosters retain the 100% static GIS fallback with zero broken UI.
- Good, because same-origin `/api/auth/google/*` works under the existing `vercel.json` CSP (`connect-src 'self'`) without widening it.
- Bad (accepted trade-off), because the official deployment introduces a minimal serverless function, `GOOGLE_DRIVE_CLIENT_SECRET` management, and a short note in `legal/privacy.html` covering the `HttpOnly` refresh cookie.
- Bad (accepted trade-off), because Google's OAuth consent screen must be published to Production (not Testing, which expires refresh tokens after 7 days) for persistent sessions.
- Bad (accepted trade-off), because iOS Safari purges site cookies after 7 days of zero visits, so smooth reconnect fallback remains necessary.
