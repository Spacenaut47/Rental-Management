# Agent guidelines

These instructions apply to changes throughout this repository. Follow the
user's request first, preserve unrelated work, and keep each change focused.

## Repository map

- `backend/src/RentalManagement.Api` - ASP.NET Core 11 composition root:
  controllers, startup/DI, auth handlers, and background workers.
- `backend/src/RentalManagement.Application` - use-case services, DTOs,
  validators, mapping, and persistence ports (no EF Core/ASP.NET Core types).
- `backend/src/RentalManagement.Domain` - entities and enums only.
- `backend/src/RentalManagement.Infrastructure` - EF Core/SQLite persistence
  (stores, queries, migrations), security, email, PDF, and export services.
- `backend/tests/RentalManagement.Tests` - .NET unit and integration tests,
  including architecture tests enforcing the layer dependencies.
- `backend/rental-management.slnx` - all backend and test projects.
- `backend/Directory.Packages.props` — centrally managed NuGet package versions.
- `frontend/src` — React + TypeScript application, Redux Toolkit store, RTK
  Query services, pages (including the tenant portal and documents), shared
  components, and utilities.
- `frontend/src/types/api.generated.ts` — generated client types from the API
  OpenAPI document.
- `frontend/tests` — Playwright end-to-end, accessibility, and visual specs.
- `frontend/src/**/*.test.*` — Vitest unit tests.
- `docs/tenant-portal.md` — tenant invitation operations, email and
  account-recovery configuration, lease agreements and digital signing, and
  accrued-rent rules.
- `.github/workflows/ci.yml` — unified, path-filtered PR, `main` push, weekly,
  and manual validation workflow (`backend`, `frontend`, `api-drift`, 4-shard
  Playwright E2E, `yaml`, `containers`, and `CI gate`), plus scan-before-push
  GHCR image publishing and `release-metadata` generation on `main`.
- `.github/workflows/cleanup-images.yml` — weekly GHCR retention cleanup keeping
  `latest`, `v*`, and the 10 newest remaining image versions.
- `.github/actions/deploy-netlify/action.yml` — shared Netlify CLI deployment
  used by release and preview workflows.
- `.github/workflows/dependency-review.yml` — pull-request dependency review.
- `.github/workflows/dependabot-auto-merge.yml` — hands-free squash auto-merge
  for minor and patch Dependabot PRs once `CI gate` passes (skipping
  `do-not-auto-merge`).
- `.github/workflows/labeler.yml` and `.github/labeler.yml` — automatic
  pull-request labels based on changed paths.
- `.github/workflows/sonarcloud.yml`, `sonar-project.properties`, and
  `.coderabbit.yaml` — SonarCloud C#/TypeScript quality-gate & coverage
  analysis and CodeRabbit PR review configuration.
- `.github/workflows/release.yml` — reuses the successful CI run for a release
  tag, promotes its image digests, deploys Netlify and Railway, and creates the
  GitHub Release.
- `.github/workflows/deploy-api.yml` — redeploys the Railway API from public
  GHCR `latest`; called by the release workflow for stable tags and runnable
  manually.
- `.github/workflows/preview.yml` and `preview-cleanup.yml` — per-pull-request
  frontend previews on a dedicated Netlify site, plus cleanup
  when a pull request closes.
- `.github/SECURITY.md`, `CONTRIBUTING.md`, `ACCESSIBILITY.md`, `PREVIEWS.md`,
  `RAILWAY.md`, and `VERSIONING.md` — repository policies, deployment setup,
  and release instructions.
- `.agents/skills/` — repo-scoped Antigravity runbook skills (`sync-openapi`,
  `release-cut`).
- `compose.yaml` — local API/frontend deployment with separate persistent
  SQLite volumes for rental data and Serilog logs; the frontend container
  proxies `/api` to the API container.
- `global.json`, `frontend/.nvmrc`, and package manifests — pinned SDK/runtime
  versions and dependencies.

## Architecture and implementation conventions

- The browser calls the frontend, which uses RTK Query backed by Axios
  (`frontend/src/services/httpClient.ts` + `baseApi.ts`) for API requests. The
  default API base is `/api` (`VITE_API_BASE` can override it). Vite proxies
  this path in development; Nginx does so in the Docker Compose deployment.
- Backend requests flow through controllers, DTO validation, Application
  command services, focused store/query ports, and Infrastructure EF Core
  implementations to SQLite. Keep business rules out of controllers, keep
  Application free of EF Core/SQLite/ASP.NET Core types, and keep GET-class
  query paths free of maturing mutations — use-case commands run inside
  explicit `IUnitOfWork` transactions.
- Enforce authentication and authorization on the API. Frontend route guards
  and role-based UI improve navigation but are not security boundaries.
- Keep API contracts, generated client types, and tests aligned. When changing
  an endpoint or DTO, regenerate `frontend/src/types/api.generated.ts` with
  `pnpm run generate:api`; do not hand-edit generated output. Verify it with
  `pnpm run check:api`.
- Preserve established public routes, role gates, accessible names, DOM IDs,
  and test selectors unless the requested behavior intentionally changes.
- Preserve the current admin-list interaction pattern: the 6 core CRUD pages
  (`Properties`, `Tenants`, `Units`, `Leases`, `Payments`, `Maintenance`) use
  interactive `DataTable`s (`@tanstack/react-table`), inline `FilterBar`s (250ms
  debounced search, `FilterSelect`, active filter chips), `FormSheet` slide-over
  drawers, Radix `AlertDialog` delete confirmations, `shadcn/ui` primitives
  (`frontend/src/components/ui/`), Light/Dark/System theme tokens, and
  newest-first defaults (`AdminAuditPage` retains its filter modal + list).
  Detail hubs (`/properties/:id`, `/tenants/:id`, `/leases/:id`), the Recharts bento
  `Dashboard`, and the public `/overview` deck complement those list views.
- Repository line endings are standardized to LF via `.gitattributes` and
  `.editorconfig`.
- Reuse nearby components, validators, helpers, and naming conventions. Avoid
  broad refactors, duplicate state, unnecessary abstractions, and unrelated
  formatting changes.

## Code style and quality standards

- **Formatting & linting:** Rely on Prettier (`pnpm run format`), ESLint, and
  `dotnet format`; do not introduce unrelated formatting churn.
- **Coverage gate:** Maintain `>= 80%` new-code line coverage for SonarCloud
  (`pnpm run test:coverage` for frontend, `dotnet test` for backend).
- **Frontend (React 19 + TypeScript):**
  - Enforce WCAG 2.1 AA (valid landmarks, proper `<dl>` children, explicit
    `aria-label` on icon/action buttons, `role="status"` / `role="alert"` for
    async feedback).
  - Prefer `shadcn/ui` primitives in `frontend/src/components/ui/` and RTK Query
    endpoints over raw `fetch`.
  - Follow React Compiler rules: never read or write `ref.current` during render
    (`react-hooks/refs`); only inside event handlers or effects.
  - Derive modal/detail views from live RTK Query results rather than
    snapshotting async query data into `useState`; show loading states before
    actions like printing.
  - Guard async submit/create handlers against stale resolutions after a
    sheet/dialog closes.
  - Resolve detail records by ID (`useGet*Query`) instead of assuming a capped
    lookup page (`pageSize: 100/200`) contains every entity; keep
    `PaginationControls` totals and page sizes aligned with filtered or server
    results.
  - Scope `@media print` isolation to open printable containers (e.g.,
    `body:has(.print-receipt)`) and avoid `position: fixed` on printable
    content.
- **Backend (.NET / C#):**
  - Use `AsNoTracking()` on read queries and explicit UTC `DateTime` handling.
  - Enforce role-based authorization checks at the API boundary.
  - Use FluentAssertions (`.Should()`) in xUnit tests.
- **Security & tests:**
  - Never hardcode password, token, or secret literals even in unit or E2E
    tests (GitGuardian scans test files too).
  - In Playwright specs, wait for debounced `FilterBar` URL updates (e.g.,
    `expect(page).toHaveURL(/search=/)`) before clicking table controls that
    shift when filter chips mount.

## Security and configuration

- Never add real secrets, credentials, private keys, or production data to
  source, documentation, examples, logs, screenshots, or commits. Do not copy
  development seed credentials into documentation or responses.
- Use environment variables, local untracked `.env` files, GitHub Actions
  secrets, or repository variables as appropriate. Do not commit populated
  secret files; keep examples placeholder-only.
- Validate backend authorization and input at the API boundary. Do not rely on
  client-side validation or hidden UI controls for access control.
- Keep CORS origins, JWT signing keys, forwarded-header trust, database
  permissions, and transport security explicit for production deployments.
- The release workflow is build-once: CI on `main` builds the production
  frontend, publishes `sha-<commit>` API/frontend images to public
  GHCR, scans the digests, and stores release metadata. Release tags reuse that
  CI run, promote the same image digests to `v*`/`latest`, deploy the CI-built
  Netlify artifacts, redeploy stable releases to Railway from public GHCR
  `latest`, and create the GitHub Release. Do not add validation or image
  rebuilds back to the tag workflow. The Railway free plan is for demo or
  low-traffic use and sleeps when idle; see `RAILWAY.md` for limits and required
  configuration.
  The frontend uses `/api` as its same-origin base; main CI proxies `/api/*`
  to `RAILWAY_API_URL` via `dist/_redirects` so cookies stay first-party.
  Main CI requires `RAILWAY_API_URL` so the uploaded release artifact is
  production-ready.
- Pull-request previews run only for same-repository pull requests, use the
  dedicated `NETLIFY_PREVIEW_SITE_ID`
  variable, and never target the production Netlify site. Preview sites are
  public; do not expose secrets, production data, or personal information.
  See `PREVIEWS.md`.
- The API Dockerfile uses the repository root as its build context. If shared
  project files or package metadata move, update its `COPY` and restore steps
  together; validate both the normal .NET build and container integration job.

## Testing and validation

Run relevant local checks from the repository root:

```bash
dotnet restore backend/rental-management.slnx
dotnet build backend/rental-management.slnx --configuration Release
dotnet test backend/rental-management.slnx
```

For frontend work, run from `frontend`:

```bash
pnpm install --frozen-lockfile
pnpm run format
pnpm run lint
pnpm run build
pnpm exec vitest run src/path/to/File.test.tsx
pnpm run check:api
```

Full Vitest (`pnpm run test` / `pnpm run test:coverage` / `pnpm run check`) runs in
CI. `pnpm run check:api` starts the local backend when it is not already
reachable. Use the narrowest checks that cover the change, then run broader
checks when the change or a failure warrants them.

### Fast iteration workflow

- **Use configured MCP servers when available:** Prefer `graphify` (codebase
  structure, neighbors, and impact before broad grepping), `context7`
  (version-accurate docs for React 19, Tailwind v4, EF Core / .NET 11,
  TanStack Table, Recharts, Vitest), `shadcn` (`shadcn/ui` primitives and props),
  and `sqlite` (inspecting local `app.db` schema, migration backfills, and
  query plans) instead of guessing APIs or scanning the whole repository.
- **Start from the issue's `Codebase Context`:** Read the listed files first
  instead of scanning the entire repository, and batch independent file reads or
  edits together.
- **Skip redundant installs/restores:** Do not run `pnpm install` or `dotnet restore`
  when `frontend/node_modules` or `backend/**/obj` already exist and
  `pnpm-lock.yaml` / `Directory.Packages.props` did not change.
- **Scope checks to what changed:** Skip backend checks (`dotnet ...`,
  `format:dotnet`, `pnpm run check:api`) on frontend-only changes, and skip
  frontend checks on backend-only changes.
- **Iterate with targeted tests:** Run only the affected test file/class while
  implementing, rather than running the full coverage suite after every edit:
  - Frontend: `pnpm exec vitest run src/path/to/File.test.tsx`
  - Backend: `dotnet test backend/tests/RentalManagement.Tests --filter "FullyQualifiedName~ClassName"`
- **Run the gate once before committing:** Format directly (`pnpm run format`
  / `dotnet format`) and chain the final verification in one command (e.g.,
  `pnpm run format && pnpm run lint && pnpm run build` plus targeted
  `pnpm exec vitest run <affected test files>` for frontend, or `dotnet format` and
  `dotnet test` for backend).

**Do not run Playwright locally.** This includes E2E, accessibility, visual,
headed, and UI-mode Playwright commands, and local snapshot updates. GitHub
Actions runs these checks on pull requests; use those results and artifacts to
validate browser behavior. Never report Playwright as passing based on a local
run or skip a failing CI check without explaining the blocker.

**Do not run the full Vitest suite or `pnpm run test:coverage` locally.** Only
run targeted Vitest test files for the code you changed
(`pnpm exec vitest run src/path/to/File.test.tsx`). GitHub Actions runs the full
Vitest suite and coverage gate on pull requests; leave full frontend test runs
and `pnpm run test:coverage` to CI.

For workflow or configuration changes, preserve least-privilege
`permissions`, avoid exposing secrets to untrusted code, and keep `actionlint`,
ShellCheck, and `yamllint` clean. Changes to the shared validation workflow
affect PRs, CI, and releases, so verify all relevant callers and job
dependencies. Container integration and image scans run in GitHub Actions.
The dependency-review workflow rejects high-severity dependency changes, and
the labeler workflow applies labels from `.github/labeler.yml`; keep its
patterns and the repository's available labels aligned with file layout.

## Git and change hygiene

- Inspect the working tree before editing. Do not discard, overwrite, or stage
  unrelated user changes.
- Work on the requested branch. Do not rewrite shared history or force-push.
- Stage only files relevant to the task. Do not commit build output, local
  databases, coverage reports, Playwright artifacts, or generated files unless
  the change explicitly requires tracked generated output.
- Do not commit, push, or create a pull request unless the user requests it.
- **Issue naming & linking:** Prefix issue titles with `[Feature]:`, `[Bug]:`,
  `[Epic]:`, or `[Chore]:`, apply matching type/area labels (`feature`, `bug`,
  `breaking-change`, `security`, `ux`, `area: backend`, `area: frontend`,
  `area: ci`), and link sub-issues to their parent epic.
- **PR naming, linking & labeling:** Use Conventional Commit PR titles (`feat:`,
  `feat(scope):`, `fix:`, `docs:`, `chore:`, `ci:`, with `!:` for breaking
  changes), include `Closes #<issue>` in the PR body, and apply matching
  release-note labels (`breaking-change`, `feature`, `bug`, `security`, `ux`,
  `documentation`) so `.github/workflows/labeler.yml` and `.github/release.yml`
  categorize release notes automatically.
- When working in a git worktree, delete the worktree (`git worktree remove <path>`) and local feature branch (`git branch -d <branch>`) once the PR is merged to `main` to keep the workspace clean.
- When addressing PR review feedback, reply directly to each review comment noting the fix (with commit SHA) or explaining why it was skipped.
- Keep documentation accurate to the current workflows and deployment model:
  update affected `.md` files (`README.md`, `frontend/README.md`,
  `.github/AGENTS.md`, `.github/CONTRIBUTING.md`, `.github/ACCESSIBILITY.md`,
  `.github/SECURITY.md`, `.github/RAILWAY.md`, `.github/VERSIONING.md`,
  `.github/pull_request_template.md`, `docs/*.md`) in the **same PR** whenever
  features, routes, APIs, persistence/caching, tooling, CI workflows,
  accessibility coverage, or deployment/release behavior change. Avoid
  publishing development test credentials even when discussing local
  authentication.

## Definition of done

- The requested behavior or documentation change is implemented without
  unrelated edits.
- Relevant backend/frontend checks pass, and generated API types are current
  when the API contract changes.
- Playwright and the full Vitest/coverage suite are left to GitHub Actions;
  run targeted Vitest files locally for changed frontend code and confirm PR CI
  status instead of running them locally.
- Whenever a new user-facing route, drawer, or auth flow is introduced, add
  corresponding Playwright E2E specs and axe-core accessibility checks
  (`frontend/tests/accessibility.spec.ts`), validated in CI.
- YAML/workflow changes pass the repository's YAML validation and have
  appropriate permissions, triggers, and secret handling.
- Review the final diff for accidental files, secrets, stale instructions, and
  unexplained behavior changes. Report any validation that could not be run.
- Affected Markdown documentation (`README.md`, `frontend/README.md`,
  `.github/*.md`, `docs/*.md`) is updated in the same PR whenever behavior,
  architecture, APIs, workflows, or tooling change — do not leave docs stale
  for a later manual request.
- Follow [VERSIONING.md](VERSIONING.md) for release numbering and tagging;
  stable releases use `vMAJOR.MINOR.PATCH`.
