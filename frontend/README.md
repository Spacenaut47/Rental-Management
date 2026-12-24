# Rental Management Frontend

React + TypeScript + Vite client for the Rental Management API.

## Commands

```bash
pnpm install --frozen-lockfile

pnpm run dev          # backend + Vite together
pnpm run vite         # Vite only
pnpm run build        # type-check and production build
pnpm run lint
pnpm run format:check # Prettier formatting check
pnpm exec vitest run src/path/to/File.test.tsx # targeted Vitest unit test
pnpm run check:api    # verify OpenAPI-generated client types
```

Full Vitest coverage (`pnpm run test:coverage`) and Playwright end-to-end,
accessibility, and visual tests run in GitHub Actions on pull requests.

Vite listens on `http://127.0.0.1:5173` and proxies `/api` to `http://127.0.0.1:5180`.
The API base defaults to `/api`; set `VITE_API_BASE` at build time only when a
self-hosted deployment uses a different API URL or cross-origin proxy.

Production releases reuse the frontend build from CI. A `main` push keeps
`/api` same-origin and generates `dist/_redirects` (proxying `/api/*` to
`RAILWAY_API_URL`) and `dist/_headers` (CSP/security headers) instead of baking
`VITE_API_BASE`, and the Release workflow deploys that artifact to Netlify; it
does not rebuild the frontend. The GHCR frontend image is published separately
and still serves the SPA with the container Nginx `/api` proxy.

The client forwards standard console levels and uncaught browser errors to
`POST /api/client-logs` in bounded batches. This uses the configured API base,
so development and the Docker deployment send logs through their existing
`/api` proxies. The endpoint is anonymous for pre-login errors and is
rate-limited by client IP.

Playwright end-to-end, accessibility, and visual tests run in GitHub Actions on
pull requests. Do not run Playwright locally; review the pull request checks
and uploaded artifacts instead.

Same-repository pull requests that change frontend files get a sticky comment
with the frontend preview URL. The frontend preview is a static
build, so API-backed flows are unavailable. See `../.github/PREVIEWS.md` for
setup, security, and cleanup.

## Layout

- `src/components/ui` — `shadcn/ui` primitives, `DataTable` (`@tanstack/react-table`), `FilterBar`, `FormSheet`, `ConfirmDialog` (`AlertDialog`), `StatCard`, `chart.tsx` (Recharts wrapper), and `UserAvatar`
- `src/components/hub` — `HubLink`, `QuickCreateDrawers`
- `src/components/leases` — lease components and renewal/detail helpers
- `src/components/maintenance` — maintenance components and attachment helpers
- `src/components/properties` — property components
- `src/components/units` — unit components
- `src/components/layout` — `Navbar`, collapsible `Sidebar`, `AppBreadcrumbs`, `AuthShell`, `CurrencySelect`, `SiteClock` (live world-clock popover), `ThemeSwitcher`, and `CommandPalette`
- `src/features/auth` — auth state, stark monochrome industrial login, invitation acceptance, password recovery, route and role guards
- `src/hooks` — `useListState`, `useSelection`, `useTheme`, `useSidebarCollapsed`, `useAvatarStyle`, and download/deep-link helpers
- `src/pages` — Bento `Dashboard`, public `/overview` product deck (`OverviewPage`), 360° hubs (`PropertyDetailPage`, `TenantDetailPage`, `LeaseDetailPage`), feature screens for properties, tenants, units, leases, payments, maintenance, audit, the tenant portal, invitations, and documents (lease agreements)
- `src/services` — RTK Query base client backed by Axios (`httpClient.ts`) and domain endpoints
- `src/lib` — `currency` (live ECB rates), `entityCodes`, `idempotency`, `ledger`, `pdf`, `prefetch`, storage, role normalization, error parsing, deterministic local SVG avatar generator, and constants
- `src/test` — Vitest setup and render helpers
- `tests` — Playwright end-to-end, accessibility, and visual specs (CI only)

Unit tests live beside the code as `*.test.ts` / `*.test.tsx`. Playwright specs live in `tests/`.
