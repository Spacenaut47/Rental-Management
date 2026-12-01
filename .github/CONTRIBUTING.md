# Contributing

## Prerequisites

- .NET 10 SDK
- Node.js 26 (see `frontend/.nvmrc` and the `engines` field in `frontend/package.json`)
- Git

## Setup

```bash
git clone https://github.com/Spacenaut47/Rental-Management.git
cd Rental-Management
dotnet restore backend/rental-management.sln
cd frontend
npm ci
```

The repository also includes a devcontainer for GitHub Codespaces and VS Code. Opening it installs .NET 10, Node.js 26, and project dependencies.

The development seed administrator is `admin` / `Admin@12345`. Never use those credentials outside local development.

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
npm run test:e2e
```

`npm run check` verifies formatting, backend formatting, lint, build, unit tests,
and Storybook. `npm run check:api` starts the backend when needed.
`npm run test:e2e` includes the visual regression specs and starts the API and
Vite through Playwright's web server configuration. Use `npm run fix` only when
you intend to apply formatting and lint fixes.

## API changes

Backend DTOs and endpoints must be reflected in `frontend/src/types/api.generated.ts`:

```bash
npm run generate:api
npm run check:api
```

Do not edit the generated file by hand.

## Continuous integration

GitHub Actions validates pushes to `main`/`master`, pull requests against
`main`, nightly scheduled runs, and manual dispatches. CI also builds the Docker
Compose stack, smoke-tests the frontend and proxied API, and scans both images.
Visual snapshots are platform-specific; regenerate the Linux snapshots when the
approved UI changes.

## Pull requests

- Keep changes focused and include tests for behavior changes.
- Preserve existing accessible names, DOM ids, and public routes unless the change is intentional.
- Apply the most relevant release-note label (`breaking-change`, `bug`, `enhancement`, `documentation`, or `dependencies`) and use a clear, user-facing title.
- Update `README.md`, `ACCESSIBILITY.md`, or `.github/SECURITY.md` when the change affects those areas.
- Do not commit secrets, generated build output, or local database files.

## Releases

Releases are made from `main` and follow the policy in
[VERSIONING.md](VERSIONING.md). Push an annotated `vMAJOR.MINOR.PATCH` tag to
trigger full validation, production deployment of the frontend to Netlify,
publishing of the API and frontend images to GHCR, and automatic GitHub Release
creation with categorized notes from merged pull requests. Netlify deployment
uses the `NETLIFY_AUTH_TOKEN` Actions secret and `NETLIFY_SITE_ID` Actions
variable documented in [VERSIONING.md](VERSIONING.md).
