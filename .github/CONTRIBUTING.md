# Contributing

## Prerequisites

- .NET 10 SDK
- Node.js 26 (see `frontend/.nvmrc` and the `engines` field in `frontend/package.json`)
- Git

## Setup

```bash
git clone https://github.com/Spacenaut47/Rental-Management.git
cd Rental-Management
dotnet restore backend/rental-management.slnx
cd frontend
npm ci
```

The repository also includes a devcontainer for GitHub Codespaces and VS Code. Opening it installs .NET 10, Node.js 26, and project dependencies.

Local development creates a seeded administrator for testing. Its credentials
are intentionally not repeated in documentation; never use development
credentials in a shared or production environment.

## Development

```bash
cd frontend
npm run dev
```

The frontend runs on `http://127.0.0.1:5173` and proxies `/api` to the backend on port `5180`.

## Before opening a pull request

Run the relevant checks before opening a pull request:

```bash
npm run check
npm run check:api
npm run test:coverage
```

`npm run check` verifies formatting, backend formatting, lint, build, and unit tests.
`npm run check:api` starts the backend when it is not reachable.
Playwright E2E, accessibility, and visual tests run in GitHub Actions for pull
requests; do not run Playwright locally. Use `npm run fix` only when you intend
to apply formatting and lint fixes.

## API changes

Backend DTOs and endpoints must be reflected in `frontend/src/types/api.generated.ts`:

```bash
npm run generate:api
npm run check:api
```

Do not edit the generated file by hand.

## Continuous integration

GitHub Actions validates pull requests, pushes to `main`, weekly scheduled
runs, and manual dispatches through [ci.yml](workflows/ci.yml). It runs
path-filtered backend tests, frontend format, lint, build, unit/coverage,
OpenAPI drift checks, Playwright checks (sharded across three
runners), YAML/Actionlint/ShellCheck linting, and Docker Compose smoke tests and
image scans. Playwright runs only in Actions, not on local machines. On `main`
pushes, CI scans and publishes `sha-<commit>` API/frontend images and release
metadata so tag releases can promote the tested digests instead of rebuilding.
Dependency review checks pull requests for high-severity dependency changes,
[sonarcloud.yml](workflows/sonarcloud.yml) runs SonarCloud C#/TypeScript static
analysis and coverage reporting, `.coderabbit.yaml` configures CodeRabbit PR
reviews (ignoring Dependabot PRs), Dependabot checks for updates daily and
minor/patch PRs are auto-merged via
[dependabot-auto-merge.yml](workflows/dependabot-auto-merge.yml) once `CI gate`
passes, and the labeler applies labels from changed-file patterns in
`.github/labeler.yml`. Repository line endings are standardized to LF via
`.gitattributes` and `.editorconfig`.

Same-repository pull requests that change frontend files also run the Preview
workflow. It deploys the frontend to a dedicated Netlify preview
site and updates one sticky comment with the URL. Fork pull requests are
skipped. The frontend preview is a static build, so API-backed flows are not
available. See [PREVIEWS.md](PREVIEWS.md) for configuration and cleanup.

## Pull requests

- Keep changes focused and include tests for behavior changes.
- Preserve existing accessible names, DOM ids, and public routes unless the change is intentional.
- Apply the most relevant release-note label (`breaking-change`, `bug`, `enhancement`, `documentation`, or `dependencies`) and use a clear, user-facing title.
- Review the sticky preview comment for the frontend build. Previews are static and do not include a hosted API.
- Update `README.md`, `ACCESSIBILITY.md`, `PREVIEWS.md`, or `.github/SECURITY.md` when the change affects those areas.
- Do not commit secrets, generated build output, or local database files.

## Releases

Releases are made from `main` and follow [VERSIONING.md](VERSIONING.md). An
annotated `vMAJOR.MINOR.PATCH` tag triggers the Release workflow, which reuses
the successful CI run for that commit (no revalidation or rebuild) to promote
the CI image digests, deploys the frontend to Netlify
and redeploys the API to Railway (for stable tags), and creates the GitHub
Release with categorized notes. Netlify requires the `NETLIFY_AUTH_TOKEN` secret
and `NETLIFY_SITE_ID` repository variable. Pull-request previews use
a separate `NETLIFY_PREVIEW_SITE_ID`
variable and never deploy to the production site; see [PREVIEWS.md](PREVIEWS.md).
