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

`npm run check` verifies formatting, backend formatting, lint, build, unit tests,
and Storybook. `npm run check:api` starts the backend when it is not reachable.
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

GitHub Actions validates pushes to `main`, pull requests against
`main`, nightly scheduled runs, and manual dispatches. The CI and PR workflows
call the shared validation workflow. It runs backend tests, frontend format,
lint, build, unit/coverage, Storybook and API drift checks, Playwright checks
(sharded across three runners), YAML linting, and Docker Compose smoke tests
and image scans. Playwright runs only in Actions, not on local machines. On `main` pushes, CI also publishes
`sha-<commit>` API/frontend images and release metadata so tag releases can
promote the tested digests instead of rebuilding. Dependency review checks pull
requests for high-severity dependency changes, and the labeler applies labels
from changed-file patterns in `.github/labeler.yml`.

Same-repository pull requests that change frontend files also run the Preview
workflow. It deploys the frontend and Storybook to dedicated Netlify preview
sites and updates one sticky comment with both URLs. Fork pull requests are
skipped. The frontend preview is a static build, so API-backed flows are not
available. See [PREVIEWS.md](PREVIEWS.md) for configuration and cleanup.

## Pull requests

- Keep changes focused and include tests for behavior changes.
- Preserve existing accessible names, DOM ids, and public routes unless the change is intentional.
- Apply the most relevant release-note label (`breaking-change`, `bug`, `enhancement`, `documentation`, or `dependencies`) and use a clear, user-facing title.
- Review the sticky preview comment for the frontend and Storybook builds. Previews are static and do not include a hosted API.
- Update `README.md`, `ACCESSIBILITY.md`, `PREVIEWS.md`, or `.github/SECURITY.md` when the change affects those areas.
- Do not commit secrets, generated build output, or local database files.

## Releases

Releases are made from `main` and follow [VERSIONING.md](VERSIONING.md). An
annotated `vMAJOR.MINOR.PATCH` tag triggers the Release workflow, which reuses
the successful CI run for that commit (no revalidation or rebuild) to promote
the CI image digests, deploy the frontend and Storybook to separate Netlify
sites, redeploy the API to Railway, and create the GitHub Release with
categorized notes.
The API image is published, not deployed as a running backend service. Netlify
requires the `NETLIFY_AUTH_TOKEN` secret and both `NETLIFY_SITE_ID` and
`NETLIFY_STORYBOOK_SITE_ID` repository variables. Pull-request previews use
separate `NETLIFY_PREVIEW_SITE_ID` and `NETLIFY_STORYBOOK_PREVIEW_SITE_ID`
variables and never deploy to the production sites; see [PREVIEWS.md](PREVIEWS.md).
