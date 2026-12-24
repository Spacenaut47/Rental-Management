# Agent guidelines

These instructions apply across the repository. Follow the user's request first, preserve unrelated work, and keep each change focused.

## Hard rules

- **Do not run Playwright locally** (E2E, accessibility, visual, headed, UI mode, or snapshot updates). GitHub Actions runs Playwright; inspect PR checks and artifacts instead.
- **Do not run the full Vitest suite or `pnpm run test:coverage` locally.** Run only targeted Vitest files (`pnpm exec vitest run src/path/to/File.test.tsx`); CI runs the full suite and coverage gate.
- **Never commit or expose secrets or dev credentials** (passwords, tokens, private keys, or seeded test credentials) in source, tests, docs, logs, screenshots, or responses. Keep examples placeholder-only.
- **Git safety:** Work on a regular branch (do not use `git worktree` unless requested), never rewrite shared history or force-push, and do not commit, push, or open a PR unless requested.
- **Keep docs in sync in the same PR:** Whenever features, routes, APIs, persistence/caching, tooling, CI workflows, accessibility coverage, or deployment/release behavior change, update affected `.md` files (`README.md`, `frontend/README.md`, `.github/*.md`, `docs/*.md`) in the same PR.

## Repository map

- `backend/src/RentalManagement.Api` — ASP.NET Core 11 composition root: controllers, startup/DI, auth handlers, background workers.
- `backend/src/RentalManagement.Application` — use-case services, DTOs, validators, mapping, persistence ports (no EF Core/ASP.NET Core types).
- `backend/src/RentalManagement.Domain` — entities and enums only.
- `backend/src/RentalManagement.Infrastructure` — EF Core/SQLite persistence (stores, queries, migrations), security, email, PDF, exports.
- `backend/tests/RentalManagement.Tests` — .NET unit, integration, and architecture tests; `backend/rental-management.slnx` + `Directory.Packages.props`.
- `frontend/src` — React 19 + TypeScript app, Redux Toolkit / RTK Query, pages, components, utilities, and generated OpenAPI types (`src/types/api.generated.ts`).
- `frontend/src/**/*.test.*` & `frontend/tests` — Vitest unit tests and CI-only Playwright E2E/a11y/visual specs.
- `.agents/skills/` — repo-scoped runbook skills: `sync-openapi` (OpenAPI type regeneration) and `release-cut` (post-merge cleanup & SemVer tag cut).
- `docs/tenant-portal.md` — tenant onboarding, SMTP/recovery config, digital lease signing, accrued-rent rules.
- `.github/workflows/` — CI (`backend`, `frontend`, `api-drift`, 4-shard Playwright E2E, `yaml`, `containers` + `CI gate`), previews, CodeQL, SonarCloud, dependency review, Dependabot auto-merge, and build-once `release.yml` (see `README.md` for the full workflow table).
- `.github/{SECURITY,CONTRIBUTING,ACCESSIBILITY,PREVIEWS,RAILWAY,VERSIONING}.md`, `compose.yaml`, `global.json`, `frontend/.nvmrc` — policies, deployment, and pinned runtimes.

## Architecture and implementation conventions

- Frontend calls `/api` via RTK Query + Axios (`frontend/src/services/httpClient.ts` + `baseApi.ts`). Vite proxies `/api` in dev; Nginx does so in Docker Compose.
- Backend flows through controllers → DTO validation → Application services → store/query ports → Infrastructure EF Core/SQLite. Keep business rules out of controllers, Application free of EF Core/SQLite/ASP.NET Core types, and GET paths free of maturing mutations (commands use `IUnitOfWork` transactions).
- Enforce auth/authz at the API boundary; frontend guards are navigation UX only.
- Whenever endpoints or DTOs change, use the **`sync-openapi`** skill to regenerate `frontend/src/types/api.generated.ts` and verify `pnpm run check:api`. Never hand-edit or Prettier-format `api.generated.ts`.
- Preserve established routes, role gates, accessible names, DOM IDs, and test selectors unless intentionally changing behavior.
- Preserve the admin UI pattern: 6 core CRUD pages (`Properties`, `Tenants`, `Units`, `Leases`, `Payments`, `Maintenance`) use `DataTable` (`@tanstack/react-table`), inline `FilterBar` (250ms debounced search, `FilterSelect`, filter chips), `FormSheet` drawers, Radix `AlertDialog` confirmations, `shadcn/ui` primitives, Light/Dark/System themes, and newest-first defaults (`AdminAuditPage` keeps its filter modal). Detail hubs (`/properties/:id`, `/tenants/:id`, `/leases/:id`), the Recharts bento `Dashboard`, and `/overview` complement those lists.
- Keep LF line endings (`.gitattributes`, `.editorconfig`), reuse nearby helpers/patterns, and avoid unrelated refactors.

## Code style and quality standards

- **Formatting & coverage:** Rely on Prettier (`pnpm run format`), ESLint, and `dotnet format`; maintain `>= 80%` new-code line coverage and low duplication for SonarCloud.
- **Frontend (React 19 + TypeScript):**
  - Enforce WCAG 2.1 AA (valid landmarks, `<dl>` children, `aria-label` on icon/action buttons, `role="status"` / `role="alert"` for async feedback).
  - Prefer `shadcn/ui` primitives and RTK Query over raw `fetch`.
  - Follow React Compiler rules: never read or write `ref.current` during render (`react-hooks/refs`).
  - Derive modal/detail views from live RTK Query results rather than snapshotting into `useState`; show loading states before printing; guard async submit handlers against stale resolutions after close.
  - Resolve detail records by ID (`useGet*Query`) rather than assuming a capped lookup page contains every entity; keep `PaginationControls` totals aligned.
  - Scope `@media print` isolation to open printable containers (e.g., `body:has(.print-receipt)`) and avoid `position: fixed` on printable content.
- **Backend (.NET / C#):** Use `AsNoTracking()` on reads, explicit UTC `DateTime` handling, API-boundary authz checks, and FluentAssertions (`.Should()`) in xUnit tests.
- **Playwright specs (CI):** Wait for debounced `FilterBar` URL updates (e.g., `expect(page).toHaveURL(/search=/)`) before clicking controls that shift when filter chips mount.

## Security and deployment invariants

- Keep CORS origins, JWT keys, forwarded-header trust, and DB permissions explicit. Use env vars / untracked `.env` / GitHub Actions secrets.
- Release pipeline is build-once: `main` CI validates, builds `frontend/dist` (with same-origin `/api` and `dist/_redirects` proxying `/api/*` to `RAILWAY_API_URL`), scans and publishes `sha-<commit>` GHCR images, and `release.yml` promotes those tested digests on `v*` tags without rebuilding. See [VERSIONING.md](VERSIONING.md), [RAILWAY.md](RAILWAY.md), and [PREVIEWS.md](PREVIEWS.md).
- PR previews run only for same-repo PRs (`NETLIFY_PREVIEW_SITE_ID`), never target production, and are public static builds.
- The API Dockerfile uses the repo root as build context; update its `COPY`/restore steps if project layout or package metadata moves.

## Validation and fast iteration

- **MCP tools first:** Prefer `graphify` (structure, neighbors, impact), `context7` (version-accurate library docs), `shadcn` (component props), and `sqlite` (local DB schema/plans) over broad codebase grepping.
- **Skip redundant installs & scope checks:** Skip `pnpm install` / `dotnet restore` when dependencies are already present and lockfiles/package props are unchanged; run only backend checks on backend-only changes and frontend checks on frontend-only changes.
- **Backend checks (run in `--configuration Release` so a running Debug dev server doesn't lock DLLs):**
  ```powershell
  dotnet format backend/rental-management.slnx --verify-no-changes --no-restore
  dotnet build backend/rental-management.slnx --configuration Release --no-restore
  dotnet test backend/tests/RentalManagement.Tests/RentalManagement.Tests.csproj --configuration Release --no-build --filter "FullyQualifiedName~ClassName"
  ```
- **Frontend checks (targeted Vitest only):**
  ```powershell
  cd frontend
  pnpm run format && pnpm run format:check && pnpm run lint && pnpm run build
  pnpm exec vitest run src/path/to/File.test.tsx
  ```
- **Workflow changes:** Keep least-privilege `permissions`, protect secrets, and keep `actionlint`, ShellCheck, and `yamllint` clean. Keep `.github/labeler.yml` aligned with repo layout.

## Git, PRs, and definition of done

- **Issues & PRs:** Prefix issues with `[Feature]:`, `[Bug]:`, `[Epic]:`, or `[Chore]:` with matching labels. Use Conventional Commit PR titles (`feat:`, `fix:`, `perf:`, `docs:`, `chore:`, `ci:`), include `Closes #<issue>`, and apply release-note labels (`breaking-change`, `feature`, `enhancement`, `ux`, `bug`, `security`, `documentation`) for `.github/release.yml`.
- **PR review feedback:** Reply directly to each review comment with the fix commit SHA or why it was skipped.
- **New UI routes/drawers/auth flows:** Add Playwright E2E specs and axe-core checks (`frontend/tests/accessibility.spec.ts`), validated in CI.
- **Cleanup & releases:** Use the **`release-cut`** skill and [VERSIONING.md](VERSIONING.md) (`vMAJOR.MINOR.PATCH` annotated tags on `main`). Before finishing, review the final diff for stray files, secrets, or stale docs, and report any checks not run.
