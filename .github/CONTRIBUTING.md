# Contributing

## Prerequisites

- .NET 10 SDK
- Node.js 26 or newer
- Git

## Setup

```bash
git clone https://github.com/Spacenaut47/Rental-Management.git
cd Rental-Management
dotnet restore backend/rental-management.sln
cd frontend
npm ci
```

The development seed administrator is `admin` / `Admin@12345`. Never use those credentials outside local development.

## Development

```bash
cd frontend
npm run dev
```

The frontend runs on `http://127.0.0.1:5173` and proxies `/api` to the backend on port `5180`.

## Before opening a pull request

Run the full local gate from `frontend`:

```bash
npm run fix
npm run check
npm run check:api
npm run test:coverage
npm run test:e2e
```

`npm run fix` applies Prettier, `dotnet format`, and ESLint fixes. `npm run check` verifies formatting, backend formatting, lint, build, unit tests, and Storybook.

## API changes

Backend DTOs and endpoints must be reflected in `frontend/src/types/api.generated.ts`:

```bash
npm run generate:api
npm run check:api
```

Do not edit the generated file by hand.

## Continuous integration

GitHub Actions validates pushes to `main` and pull requests against `main`. Visual snapshots are platform-specific; regenerate them on Linux before enabling visual regression in CI.

## Pull requests

- Keep changes focused and include tests for behavior changes.
- Preserve existing accessible names, DOM ids, and public routes unless the change is intentional.
- Update `README.md`, `ACCESSIBILITY.md`, or `.github/SECURITY.md` when the change affects those areas.
- Do not commit secrets, generated build output, or local database files.

## Releases

Releases are tagged from `main` and follow semantic versioning. Use `vX.Y.Z` tags and include the release notes in the tag message.
