# Rental Management — Fullstack

[![CI](https://github.com/Spacenaut47/Rental-Management/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/Spacenaut47/Rental-Management/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush)
[![CodeQL](https://github.com/Spacenaut47/Rental-Management/actions/workflows/codeql.yml/badge.svg?branch=main&event=push)](https://github.com/Spacenaut47/Rental-Management/actions/workflows/codeql.yml?query=branch%3Amain+event%3Apush)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=Spacenaut47_Rental-Management&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=Spacenaut47_Rental-Management)
[![Release](https://img.shields.io/github/v/release/Spacenaut47/Rental-Management?sort=semver)](https://github.com/Spacenaut47/Rental-Management/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Netlify](https://img.shields.io/badge/deployed-Netlify-00C7B7?logo=netlify&logoColor=white)](https://rental-management-frontend.netlify.app)
[![API image](https://img.shields.io/badge/GHCR-API-2496ED?logo=github&logoColor=white)](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-api)
[![Frontend image](https://img.shields.io/badge/GHCR-Frontend-2496ED?logo=github&logoColor=white)](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-frontend)

A fullstack rental/property management system.  
Backend is built with ASP.NET Core (.NET 11), Entity Framework Core, and SQLite.
Frontend is built with React, TypeScript, Redux Toolkit, RTK Query, and TailwindCSS.

[![.NET 11](https://img.shields.io/badge/.NET-11-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev/)

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Spacenaut47/Rental-Management)

## Table of contents

- [Architecture](#architecture)
- [Overview](#overview)
- [CI/CD and deployment](#cicd-and-deployment)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Features](#features)
- [Authentication & Roles](#authentication--roles)
- [API](#api)
- [Database](#database)
- [Frontend](#frontend)
- [Validation](#validation)
- [Error handling](#error-handling)
- [Logging and privacy](#logging-and-privacy)
- [Running locally](#running-locally)
- [Running with Docker Compose](#running-with-docker-compose)
- [Formatting](#formatting)
- [Testing](#testing)
- [Notes](#notes)
- [License](#license)

## Architecture

```mermaid
flowchart LR
    Browser([Browser])

    subgraph Frontend["Frontend"]
        UI["React + TypeScript<br/>Redux Toolkit / RTK Query"]
        Proxy["Nginx (prod) / Vite (dev)"]
        UI --> Proxy
    end

    subgraph Backend["ASP.NET Core 11 API"]
        API["ASP.NET Core API + middleware"]
        Controllers["Controllers"]
        Services["Services + FluentValidation"]
        EF["EF Core"]
        Serilog["Serilog"]
        API --> Controllers
        Controllers --> Services --> EF --> DB[("SQLite business data")]
        API --> Serilog --> Logs[("SQLite operational logs")]
    end

    Browser --> UI
    Proxy -->|/api| Controllers
```

The frontend uses `/api` by default. In development, Vite proxies that path; in
Docker Compose, Nginx serves the SPA and proxies it to the API.

## Overview

The system allows managing properties, units, tenants, leases, payments, and maintenance requests.  
It supports authentication with JWT and role-based authorization for Admin, Manager, Staff, and Tenant.  
Tenants join the self-service portal only through a single-use staff invitation; public registration is disabled.  
Lease agreements are generated in-app from built-in templates (no uploads) and signed electronically in the tenant portal — see [`docs/tenant-portal.md`](docs/tenant-portal.md).
Audit logging is included for important actions, and data is validated both on the backend (FluentValidation) and frontend. See [`docs/tenant-portal.md`](docs/tenant-portal.md) for invitation operations, email/recovery configuration, and accrued-rent rules.

## CI/CD and deployment

| Workflow                                                                                                                | Trigger                                     | What it does                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CI](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/ci.yml)                               | Push to `main`, PRs to `main`, weekly, manual | Runs path-filtered validation (`backend`, `frontend`, `api-drift`, 4-shard Playwright E2E, `yaml`, `containers` + Trivy) behind a `CI gate` check. On `main` pushes it scans and publishes `sha-<commit>` API/frontend images to GHCR and uploads release metadata. |
| [Preview](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/preview.yml)                     | Pull requests to `main` (same-repo)           | Builds and deploys per-pull-request frontend previews to a dedicated Netlify site and comments the URL on the pull request.                                                                                                                         |
| [Preview cleanup](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/preview-cleanup.yml)     | Pull request closed                           | Removes the closed pull request's preview deploys from the preview site.                                                                                                                                                                                        |
| [Dependabot auto-merge](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/dependabot-auto-merge.yml) | Dependabot PRs to `main`              | Automatically enables squash auto-merge for minor and patch Dependabot updates once `CI gate` passes, skipping PRs labeled `do-not-auto-merge`.                                                                                                                |
| [CodeQL](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/codeql.yml)                       | Push and pull requests to `main`, weekly      | Static analysis for GitHub Actions, C#, and JavaScript/TypeScript.                                                                                                                                                                                              |
| [SonarCloud](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/sonarcloud.yml)               | Push and pull requests to `main`, manual      | Runs SonarCloud analysis (`dotnet-sonarscanner`) across C# and TypeScript, ingesting backend XML and frontend LCOV coverage reports (skips cleanly if `SONAR_TOKEN` is unset).                                                                                   |
| [Dependency review](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/dependency-review.yml) | Pull requests to `main`                       | Fails on high-severity dependency changes and comments on failures.                                                                                                                                                                                             |
| [Labeler](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/labeler.yml)                     | Pull requests                                 | Applies labels based on changed files using `.github/labeler.yml`.                                                                                                                                                                                              |
| [Cleanup images](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/cleanup-images.yml)       | Weekly, manual                                | Prunes old `sha-*` container versions from GHCR while keeping `latest`, `v*`, and the 10 newest builds.                                                                                                                                                         |
| [Release](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/release.yml)                     | `v*` tag push                                 | Reuses the successful CI run for the tagged commit, promotes its image digests to `vX.Y.Z` and `latest`, deploys Netlify and Railway (for stable tags), and creates the GitHub Release. No revalidation or rebuild.                                               |
| [Deploy API](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/deploy-api.yml)               | Called by Release or manual                   | Redeploys the Railway API from public GHCR `latest`, then smoke-tests its `/health` endpoint.                                                                                                                                                                   |

- **Frontend deployment:** [rental-management-frontend.netlify.app](https://rental-management-frontend.netlify.app)
- **Pull-request previews:** same-repository pull requests that change frontend files get a sticky comment with the frontend preview URL. Previews are static; API-backed flows are unavailable. See [PREVIEWS.md](.github/PREVIEWS.md) for setup, security, and cleanup.
- **API hosting:** deployed to Railway by GitHub Actions. See [RAILWAY.md](.github/RAILWAY.md) for setup, free-plan limits, environment variables, and troubleshooting.
- **API image:** [`ghcr.io/spacenaut47/rental-management-api`](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-api) (published for each `main` commit)
- **Frontend image:** [`ghcr.io/spacenaut47/rental-management-frontend`](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-frontend) (published for parity; the Netlify frontend deploys the CI-built static artifact, not this image)
- **Releases:** [github.com/Spacenaut47/Rental-Management/releases](https://github.com/Spacenaut47/Rental-Management/releases)

CI on `main` validates the commit, builds the production frontend, publishes `sha-<commit>` API/frontend images, scans the digests, and
stores release metadata. A `v*` tag release reuses that CI run instead of
revalidating or rebuilding. It promotes the same image digests to
`vMAJOR.MINOR.PATCH` and, for stable releases, `latest`, deploys the CI-built
frontend to Netlify, and redeploys the API to Railway from public
GHCR `latest`.

When the `RAILWAY_API_URL` repository variable is set, `main` CI keeps `/api`
same-origin and writes `dist/_redirects` proxying `/api/*` to
`${RAILWAY_API_URL}/api/:splat 200!` (keeping cookies first-party) along with
`dist/_headers` CSP/security headers. Main CI fails before publishing release
metadata if `RAILWAY_API_URL` is missing, because the frontend artifact would
not be production-ready. CI artifacts are retained for 30 days, so create release
tags while the matching CI run's artifacts are available. See
[RAILWAY.md](.github/RAILWAY.md) and [VERSIONING.md](.github/VERSIONING.md) for
the deployment and release checklists.

## Project structure

- **backend/**  
  Contains the .NET Clean Architecture solution (`rental-management.slnx`) and central package versions (`Directory.Packages.props`), split across `src/RentalManagement.{Domain,Application,Infrastructure,Api}` and `tests/RentalManagement.Tests`. Includes controllers, entities, EF Core data access (stores/queries + Unit of Work), services, FluentValidation validators, middleware, and architecture/integration tests.

- **frontend/**  
  Contains the React + TypeScript frontend application. It includes Redux store configuration, RTK Query API slices, React components, pages for each feature, layout elements such as navbar and sidebar, and small utility libraries for authentication, role handling, and storage.

- **.devcontainer/**  
  Defines the Codespaces and VS Code development container with .NET 11, Node.js 26, forwarded ports, and installed dependencies.

- **.github/**  
  Contains agent guidelines (`AGENTS.md`), code ownership (`CODEOWNERS`),
  Dependabot and labeler configuration, issue and pull request templates,
  community policies, and CI, dependency-review, CodeQL, SonarCloud,
  pull-request, and release workflows in `workflows/` (paired with
  `.coderabbit.yaml` and `sonar-project.properties` at the repo root).

## Prerequisites

- [.NET SDK 11](https://dotnet.microsoft.com/download) (the exact SDK is pinned in `global.json`)
- [Node.js 26](https://nodejs.org/) (see `frontend/.nvmrc`; run `nvm use` in `frontend/`)
- [pnpm 12](https://pnpm.io/) (pinned via `packageManager` in `frontend/package.json`)
- [Docker](https://www.docker.com/) (optional, for Compose)

SQLite requires no external server; `app.db` is created and migrated on startup.
Serilog automatically creates the separate `logs.db` file and `Logs` table on
first use; no manual database setup or EF migration is required. In Docker
Compose, `app.db` and `logs.db` persist in separate named volumes
(`rental-data` and `rental-logs`).

## Features

- **Authentication & Authorization**  
  Login, invitation-based tenant onboarding, single-use password reset links, JWT tokens, password hashing, and role-based access policies. Public registration is disabled.

- **Properties, Units & 360° Hubs**  
  Create and manage properties and units, with dedicated **Property 360 (`/properties/:id`)**, **Tenant 360 (`/tenants/:id`)**, and **Lease & Ledger 360° Hub (`/leases/:id`)** detail pages uniting units, active leases, payment ledger, maintenance history, and documents in URL-synced tabs, plus contextual quick-create drawers (`New Lease`, `Record Payment`, `Add Charge`) and hover/focus route prefetching.

- **Tenants**  
  Manage tenant records and search by name or email. Tenants gain portal access only by accepting a staff invitation.

- **Tenant portal**  
  Tenants can view their profile, leases, paged payment/maintenance history, and accrued rent, review and sign lease agreements, and submit maintenance requests against an active lease. All tenant data is resolved server-side from the authenticated account.

- **Documents & digital leases**  
  Staff generate agreements from leases using built-in templates (no uploads), edit drafts, issue them for tenant signature, renew signed/expired agreements, and void with a reason. PDFs are generated in-app, stored with their SHA-256 hash in SQLite, and access is enforced by the API (tenant ownership checks included).

- **Leases**  
  Create multi-tenant leases (`Primary`, `Co-signer`, `Occupant`) between tenants and units, track rent, deposit, and active status, renew leases via lease renewal drawers, and inspect the `/leases/:id` ledger overview.

- **Payments**  
  Record, edit, and delete payments linked to leases, manage rent invoices & lease ledger balances (`/api/invoices`) and payment allocations with idempotency keys (`Idempotency-Key`), convert display amounts using live ECB currency conversion (`/api/currency/rates`), and calculate total paid.

- **Maintenance Requests**  
  Create and update maintenance requests, set priority and status, and link to properties, units, or tenants.

- **Audit Logs**  
  Admins can view audit trails of actions performed in the system.

- **Frontend UI**  
  Responsive design with Tailwind CSS 4 and `shadcn/ui` (Radix primitives), Light/Dark/System theme switching, collapsible sidebar navigation, route breadcrumbs, deterministic auto-generated local geometric SVG avatars, protected routes, and role-based gating of components. Unauthenticated visitors get a stark monochrome industrial auth experience alongside a public **Editorial Architectural Overview Deck (`/overview`)**. Inside the workspace, the **Bento Dashboard** renders interactive Recharts charts (6M/12M grouped rent collection, 30-day daily revenue velocity, maintenance breakdown) and a SQL-bounded Action Needed inbox, while the 6 core CRUD pages (`Properties`, `Tenants`, `Units`, `Leases`, `Payments`, `Maintenance`) use interactive `DataTable`s (`@tanstack/react-table`) with sortable columns, row selection, loading skeletons, and persisted comfortable/compact row density, paired with inline `FilterBar`s (250ms debounced search and active filter chips), slide-over `FormSheet` create/edit drawers, and Radix `AlertDialog` delete confirmations (`AdminAuditPage` retains its filter dialog). Subtle CSS animations respect `prefers-reduced-motion`, and the navbar features a live display-currency switcher (`CurrencySelect`, backed by live ECB rates from `/api/currency/rates`) alongside a live IST world-clock popover (`Asia/Kolkata`, `UTC`, `London`, `New York`, `12h`/`24h` toggle, and one-click `Copy UTC`).

- **List state and bulk actions**: Filters, sorting, and pagination are stored in the URL. Rows support selection, bulk delete/status changes, and inline lease activation.
- **Global search**: Command Palette v2 searches sections, records, and entity codes (such as `LSE-001`, `PROP-001`, `TEN-001`, `UNT-001`, `PAY-001`), with hover/keyboard prefetching and direct navigation to 360° hubs.
- **Analytics and exports**: The dashboard shows occupancy, revenue trends, expiring leases, and maintenance status, with aggregates computed in SQL. Filtered lists can be exported as CSV (streamed, row-limited via `Exports:MaxRows`, and formula-injection protected).
- **Quality gates**: Playwright covers accessibility and visual regression, and CI checks that committed API types match the backend OpenAPI document.

## Authentication & Roles

The system defines four roles:

- **Admin** – full access to all features, including viewing audit logs.
- **Manager** – can manage properties, units, tenants, leases, payments, and maintenance requests.
- **Staff** – can assist with maintenance and general operations.
- **Tenant** – self-service access to their own profile, lease, payment history, rent balance, and maintenance requests.

Policies enforce these roles at the API level, while the frontend also gates features with a `RoleGate` component.
JWT `SecurityStamp` validation uses a short-lived in-memory cache (60s TTL, invalidated immediately on password reset) to avoid per-request database lookups.
Passwords are stored as versioned Argon2id hashes (19 MiB memory, two iterations, one lane). Existing PBKDF2 hashes are verified only for legacy accounts, then replaced and cleared after a successful login. Login, invitation acceptance, and password recovery share an IP-based rate limit to bound password-hashing work.

## API

The backend exposes REST endpoints for authentication, tenant invitations, the tenant portal, properties, units, tenants, leases, payments, maintenance, audit logs, global search, analytics, and CSV exports. In development, the OpenAPI document is served at `/openapi/v1.json` and the Scalar API reference at `/scalar/v1`.

<details>
<summary>Endpoint groups</summary>

| Group                   | Route                     |
| ----------------------- | ------------------------- |
| Authentication          | `/api/auth`               |
| Properties              | `/api/properties`         |
| Units                   | `/api/units`              |
| Tenants                 | `/api/tenants`            |
| Leases                  | `/api/leases`             |
| Rent invoices & ledger  | `/api/invoices`           |
| Payments                | `/api/payments`           |
| Currency exchange rates | `/api/currency`           |
| Maintenance             | `/api/maintenance`        |
| Dashboard and analytics | `/api/dashboard`          |
| Global search           | `/api/search`             |
| CSV exports             | `/api/exports`            |
| Audit logs              | `/api/admin/audit`        |
| Tenant invitations      | `/api/tenant-invitations` |
| Tenant self-service     | `/api/tenant-portal`      |
| Lease agreements        | `/api/documents`          |
| Client logs             | `/api/client-logs`        |
| Health checks           | `/health`, `/health/logging` |

</details>

Each controller corresponds to a domain (e.g. `PropertiesController`, `TenantsController`) and supports standard CRUD operations. HTTP caching is enabled on `/api/currency/rates` (`Cache-Control: public, max-age=300` when live) and agreement PDF downloads (`/api/documents/{id}/pdf` and `/api/tenant-portal/agreements/{id}/pdf` emit `ETag` (`ContentSha256`), `304 Not Modified`, and `Cache-Control`).

## Database

- Rental data uses **SQLite** by default in `app.db`; EF Core manages its schema and relationships.
- Operational logs are also written to SQLite, but in the separate `logs.db` database through the Serilog sink. This database is not managed by EF Core and does not share business tables.
- Serilog retains logs for 30 days and caps the log database at 2 GiB; if it reaches the cap, database sink writes stop while console JSON output remains enabled.
- Docker Compose overrides the log database path to `/logs/logs.db` and persists it in the separate `rental-logs` named volume.
- `GET /health/logging` (alias: `GET /health`) reports whether the SQLite log database is readable and returns a degraded status when it reaches 80% of the configured cap.
- On startup, the application seeds default data including an admin account and sample records.
- Entities include `User`, `RefreshToken`, `Property`, `Unit`, `Tenant`, `Lease`, `LeaseTenant`, `RentInvoice`, `Payment`, `PaymentAllocation`, `IdempotencyRecord`, `MaintenanceRequest`, `MaintenanceAttachment`, `AuditLog`, `TenantInvitation`, `PasswordResetToken`, and `LeaseAgreement` (generated PDFs stored as blobs with their SHA-256 hash).
- SQLite runs in WAL mode (initialized once per file-backed database) with a 5s busy timeout and an 8 MB per-connection page cache (`cache_size = -8000`) on pooled `AppDbContext` instances (`AddDbContextPool`). Query indexes cover the dashboard, payment-history, lease, maintenance, audit, and agreement access patterns; dashboard/hub queries consolidate SQL aggregates and server-side filters (such as `propertyId` on `/api/leases`). Avoid loading unnecessary columns (for example, agreement metadata reads exclude the PDF blob).

## Frontend

- Built with **React** and **TypeScript**.
- Uses **Redux Toolkit** for state management and **RTK Query** backed by **Axios** (`httpClient`) for API calls.
- Features include login, invitation acceptance, password recovery, protected routes, dashboards, the tenant portal, document management with digital signing, Light/Dark/System themes, deterministic local SVG avatars, and CRUD data tables for all main entities.
- Role-based UI components hide or show features based on the logged-in user’s role.
- Styled with **Tailwind CSS 4**, **`shadcn/ui`** (Radix UI primitives), and **TanStack Table**, ensuring a clean and accessible UI.

## Validation

- **Backend** uses FluentValidation for DTOs, enforcing rules such as required fields, length checks, and email format.
- **Frontend** also performs client-side validation before sending data, helping reduce invalid requests.

## Error handling

- Backend uses a global error handling middleware that converts exceptions into proper JSON error responses.
- Frontend interprets these responses and shows validation messages or error alerts.

## Logging and privacy

The API writes structured JSON logs to stdout and retains operational logs in the separate SQLite `logs.db`. Each HTTP request produces one completion event with the method, route template, response status, elapsed time, request ID, and trace/span IDs when available. Handled exceptions also include a stable error code, exception type, HTTP method, route template, and response status. Route templates are logged instead of concrete paths; query strings, headers, request bodies, client IPs, and user or tenant identifiers are not added to request logs. Server errors are logged at Error, and unauthorized, forbidden, and rate-limited responses at Warning.

The frontend forwards `console.debug`, `console.log`, `console.info`, `console.warn`, `console.error`, `console.trace`, uncaught errors, and unhandled promise rejections to `POST /api/client-logs` in batches. The endpoint is anonymous so it can report errors before login, and is rate-limited by client IP. Client messages are bounded and common credential patterns are redacted before logging; browser-supplied logs are untrusted and may be incomplete.

Never log passwords, access tokens, authorization headers, payment details, or unnecessary tenant personal information. Keep operational logs distinct from the business audit trail. The application does not configure a hosted log collector or alert provider; deployments should collect the JSON stdout stream and configure alerts for sustained 5xx responses, slow requests, repeated authentication failures or rate limits, and database startup/migration errors.

## Running locally

```bash
# Backend + frontend together
cd frontend
pnpm install --frozen-lockfile
pnpm run dev

# Backend only
dotnet run --project backend/src/RentalManagement.Api/RentalManagement.Api.csproj --urls http://127.0.0.1:5180
```

Vite runs on `http://127.0.0.1:5173` and proxies `/api` to the backend.
Local development seeds an administrator account. Its test credentials are
intentionally not documented here and must never be used in a shared or
production environment.

The repository includes a devcontainer (`.devcontainer/devcontainer.json`). Open it with the Codespaces badge above or use VS Code’s “Reopen in Container”; it installs .NET 11, Node.js 26, and project dependencies.

## Running with Docker Compose

Docker Compose builds the API and frontend images, routes `/api` requests through
Nginx (with `upstream` keepalive connection reuse and `gzip_static` asset serving), and persists rental data and operational logs in separate SQLite volumes.

1. Copy `.env.example` to `.env`.
2. Set `JWT_KEY` to a unique random value of at least 32 characters and set a
   unique `SEED_ADMIN_PASSWORD`.
3. Run `docker compose up --build`.
4. Open `http://127.0.0.1:8080` (or the configured `HTTP_PORT`).

<details>
<summary>Environment variables</summary>

| Variable              | Required | Description                                     |
| --------------------- | -------- | ----------------------------------------------- |
| `JWT_KEY`             | Yes      | JWT signing key; at least 32 characters.        |
| `SEED_ADMIN_PASSWORD` | Yes      | Password for the seeded administrator.          |
| `HTTP_PORT`           | No       | Host port for the frontend; defaults to `8080`. |

</details>

The API is not published directly to the host. Stop the stack with
`docker compose down`; the named database volume is retained. Use
`docker compose down --volumes` only when intentionally deleting local data.

## Formatting

```bash
cd frontend
pnpm run fix
pnpm run format:check
pnpm run format:dotnet:check
```

See `.github/CONTRIBUTING.md`, `.github/ACCESSIBILITY.md`, `.github/SECURITY.md`, and `.github/CODE_OF_CONDUCT.md` for contribution, accessibility, security, and community policies.

## Testing

```bash
# Backend unit and integration tests
dotnet test backend/rental-management.slnx

# Targeted frontend unit tests (Vitest + Testing Library)
cd frontend
pnpm exec vitest run src/path/to/File.test.tsx

# Verify committed API types match the running backend
pnpm run check:api
```

Full Vitest coverage (`pnpm run test:coverage`) and Playwright end-to-end,
accessibility, and visual regression suites run in GitHub Actions for pull
requests. Do not run Playwright or the full Vitest coverage suite locally; use
the PR checks and their uploaded artifacts to review results.

## Notes

- Backend and frontend are decoupled but live in the same repository.
- The frontend communicates with the backend through the `/api` base URL.
- Supply secrets through local environment configuration or a secret manager;
  never commit production values or rely on development defaults.

## License

Released under the [MIT License](LICENSE).
