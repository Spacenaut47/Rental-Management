# Rental Management Frontend

React + TypeScript + Vite client for the Rental Management API.

## Commands

```bash
npm ci

npm run dev        # backend + Vite together
npm run vite       # Vite only
npm run build      # type-check and production build
npm run lint
npm run test:unit  # Vitest + Testing Library
npm run build:storybook
```

Vite listens on `http://127.0.0.1:5173` and proxies `/api` to `http://127.0.0.1:5180`.
The API base defaults to `/api`; set `VITE_API_BASE` at build time when the
deployment uses a different API URL or proxy.

Production releases reuse the frontend build from CI. A `main` push builds
`dist` with `VITE_API_BASE` derived from `RAILWAY_API_URL`, and the Release
workflow deploys that artifact to Netlify; it does not rebuild the frontend.
The GHCR frontend image is published separately and still serves the SPA with
the container Nginx `/api` proxy.

The client forwards standard console levels and uncaught browser errors to
`POST /api/client-logs` in bounded batches. This uses the configured API base,
so development and the Docker deployment send logs through their existing
`/api` proxies. The endpoint is anonymous for pre-login errors and is
rate-limited by client IP.

Playwright end-to-end, accessibility, and visual tests run in GitHub Actions on
pull requests. Do not run Playwright locally; review the pull request checks
and uploaded artifacts instead.

Same-repository pull requests that change frontend files get a sticky comment
with frontend and Storybook preview URLs. The frontend preview is a static
build, so API-backed flows are unavailable. See `../.github/PREVIEWS.md` for
setup, security, and cleanup.

To run Storybook locally, use `npm run storybook` and open
`http://127.0.0.1:6006`. The Release workflow deploys the CI-built Storybook
artifact to a separate Netlify site, and pull requests get Storybook previews on
a separate preview site.

## Layout

- `src/features/auth` — auth state, login, invitation acceptance, password recovery, route and role guards
- `src/pages` — feature screens for properties, tenants, units, leases, payments, maintenance, audit, the tenant portal, invitations, and documents (lease agreements)
- `src/services` — RTK Query base client and domain endpoints
- `src/lib` — storage, role normalization, error parsing, constants
- `src/test` — Vitest setup and render helpers
- `tests` — Playwright end-to-end, accessibility, and visual specs (CI only)

Unit tests live beside the code as `*.test.ts` / `*.test.tsx`. Playwright specs live in `tests/`.
