# Rental Management — Fullstack

[![CI](https://github.com/Spacenaut47/Rental-Management/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Spacenaut47/Rental-Management/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Spacenaut47/Rental-Management/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/Spacenaut47/Rental-Management/actions/workflows/codeql.yml)
[![Release](https://img.shields.io/github/v/release/Spacenaut47/Rental-Management?sort=semver)](https://github.com/Spacenaut47/Rental-Management/releases/latest)
[![Netlify](https://img.shields.io/badge/deployed-Netlify-00C7B7?logo=netlify&logoColor=white)](https://rental-management-frontend.netlify.app)
[![API image](https://img.shields.io/badge/GHCR-API-2496ED?logo=github&logoColor=white)](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-api)
[![Frontend image](https://img.shields.io/badge/GHCR-Frontend-2496ED?logo=github&logoColor=white)](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-frontend)

A fullstack rental/property management system.  
Backend is built with ASP.NET Core (.NET 10), Entity Framework Core, and SQLite.
Frontend is built with React, TypeScript, Redux Toolkit, RTK Query, and TailwindCSS.

---

## Overview

The system allows managing properties, units, tenants, leases, payments, and maintenance requests.  
It supports authentication with JWT and role-based authorization for Admin, Manager, Staff, and Tenant.  
Audit logging is included for important actions, and data is validated both on the backend (FluentValidation) and frontend.

---

## CI/CD and deployment

| Workflow | Trigger | What it does |
| --- | --- | --- |
| [CI](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/ci.yml) | Push to `main`, nightly, manual | Runs the full validation suite: backend tests, frontend format/lint/build/unit/coverage, API drift, Storybook, Playwright E2E and visual regression, Compose smoke tests, and container image scans. |
| [PR](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/pr.yml) | Pull requests to `main` | Runs the same validation suite before merge. |
| [CodeQL](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/codeql.yml) | Push and pull requests to `main`, weekly | Static analysis for GitHub Actions, C#, and JavaScript/TypeScript. |
| [Release](https://github.com/Spacenaut47/Rental-Management/blob/main/.github/workflows/release.yml) | `v*` tag push | Re-validates the tagged commit, deploys the frontend to Netlify, publishes both images to GHCR, and creates the GitHub Release with categorized notes. |

- **Frontend deployment:** [rental-management-frontend.netlify.app](https://rental-management-frontend.netlify.app)
- **API image:** [`ghcr.io/spacenaut47/rental-management-api`](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-api)
- **Frontend image:** [`ghcr.io/spacenaut47/rental-management-frontend`](https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-frontend)
- **Releases:** [github.com/Spacenaut47/Rental-Management/releases](https://github.com/Spacenaut47/Rental-Management/releases)

Stable releases tag both images with `vMAJOR.MINOR.PATCH` and `latest`. The API image is published but not hosted by this repository. See [VERSIONING.md](.github/VERSIONING.md) for the release checklist.

---

## Project structure

- **backend/**  
  Contains the .NET solution, central package versions, the API project in `api/`, and the test project in `tests/`. The API includes controllers, entities, EF Core data access, repositories with a Unit of Work pattern, services, validators, middleware, and mapping profiles.

- **frontend/**  
  Contains the React + TypeScript frontend application. It includes Redux store configuration, RTK Query API slices, React components, pages for each feature, layout elements such as navbar and sidebar, and small utility libraries for authentication, role handling, and storage.

- **.github/**
  Contains agent guidelines (`AGENTS.md`), code ownership (`CODEOWNERS`), Dependabot configuration (`dependabot.yml`), and CI, CodeQL, pull-request, and release workflows in `workflows/`.

---

## Prerequisites

- [.NET SDK 10](https://dotnet.microsoft.com/download) (the exact SDK is pinned in `global.json`)
- [Node.js 26](https://nodejs.org/) (see `frontend/.nvmrc`; run `nvm use` in `frontend/`)

SQLite requires no external server; `app.db` is created and migrated on startup.

---

## Features

- **Authentication & Authorization**  
  Login, register, JWT tokens, password hashing, and role-based access policies.

- **Properties & Units**  
  Create and manage properties and units, with relationships between them.

- **Tenants**  
  Register and manage tenants, search by name or email.

- **Leases**  
  Create leases between tenants and units, track rent, deposit, and active status.

- **Payments**  
  Record, edit, and delete payments linked to leases, with methods and notes, and calculate total paid.

- **Maintenance Requests**  
  Create and update maintenance requests, set priority and status, and link to properties, units, or tenants.

- **Audit Logs**  
  Admins can view audit trails of actions performed in the system.

- **Frontend UI**  
  Responsive design with TailwindCSS, navigation via navbar and sidebar, protected routes, role-based gating of components, and small reusable UI pieces. Admin lists use page-specific filter dialogs, open add/edit dialogs from their toolbars and rows, and default to newest-first order.

- **List state and bulk actions**: Filters, sorting, and pagination are stored in the URL. Rows support selection, bulk delete/status changes, and inline lease activation.
- **Global search**: The command palette searches sections and records, then deep-links to the matching editor.
- **Analytics and exports**: The dashboard shows occupancy, revenue trends, expiring leases, and maintenance status. Filtered lists can be exported as CSV.
- **Quality gates**: Playwright covers accessibility and visual regression, and CI checks that committed API types match the backend OpenAPI document.

---

## Authentication & Roles

The system defines four roles:

- **Admin** – full access to all features, including viewing audit logs.
- **Manager** – can manage properties, units, tenants, leases, payments, and maintenance requests.
- **Staff** – can assist with maintenance and general operations.
- **Tenant** – limited access to tenant-specific information.

Policies enforce these roles at the API level, while the frontend also gates features with a `RoleGate` component.

---

## API

The backend exposes REST endpoints for authentication, properties, units, tenants, leases, payments, maintenance, audit logs, global search, analytics, and CSV exports. In development, the OpenAPI document is served at `/openapi/v1.json` and the Scalar API reference at `/scalar/v1`.
Each controller corresponds to a domain (e.g. `PropertiesController`, `TenantsController`) and supports standard CRUD operations.

---

## Database

- Uses **SQLite** by default.
- EF Core manages the schema and relationships.
- On startup, the application seeds default data including an admin account and sample records.
- Entities include `User`, `Property`, `Unit`, `Tenant`, `Lease`, `Payment`, and `MaintenanceRequest`.

---

## Frontend

- Built with **React** and **TypeScript**.
- Uses **Redux Toolkit** for state management and **RTK Query** for API calls.
- Features include login, register, protected routes, dashboards, and CRUD pages for all main entities.
- Role-based UI components hide or show features based on the logged-in user’s role.
- Styled with **TailwindCSS**, ensuring clean and accessible UI.

---

## Validation

- **Backend** uses FluentValidation for DTOs, enforcing rules such as required fields, length checks, and email format.
- **Frontend** also performs client-side validation before sending data, helping reduce invalid requests.

---

## Error handling

- Backend uses a global error handling middleware that converts exceptions into proper JSON error responses.
- Frontend interprets these responses and shows validation messages or error alerts.

---

## Running locally

```bash
# Backend + frontend together (from the repository root)
cd frontend
npm install
npm run dev

# Backend only
dotnet run --project backend/api/backend.csproj --urls http://127.0.0.1:5180
```

Vite runs on `http://127.0.0.1:5173` and proxies `/api` to the backend.
Development seeds an administrator account: `admin` / `Admin@12345`.

---

## Running with Docker Compose

Docker Compose builds the API and frontend images, routes `/api` requests through
Nginx, and persists the SQLite database in a named volume.

1. Copy `.env.example` to `.env`.
2. Set `JWT_KEY` to a unique random value of at least 32 characters and set a
   unique `SEED_ADMIN_PASSWORD`.
3. Run `docker compose up --build`.
4. Open `http://127.0.0.1:8080` (or the configured `HTTP_PORT`).

The API is not published directly to the host. Stop the stack with
`docker compose down`; the named database volume is retained. Use
`docker compose down --volumes` only when intentionally deleting local data.

---

## Formatting

```bash
cd frontend
npm run fix
npm run format:check
npm run format:dotnet:check
```

See `.github/CONTRIBUTING.md`, `.github/ACCESSIBILITY.md`, and `.github/SECURITY.md` for contribution, accessibility, and security policies.

---

## Testing

```bash
# Backend unit and integration tests
dotnet test backend/rental-management.sln

# Frontend unit tests (Vitest + Testing Library)
cd frontend
npm run test:unit

# Frontend unit tests with coverage thresholds
npm run test:coverage

# Verify committed API types match the running backend
npm run check:api

# Accessibility and visual regression checks
npx playwright test tests/accessibility.spec.ts
npm run test:visual

# Frontend end-to-end tests (Playwright)
npm run test:e2e
```

---

## Notes

- Backend and frontend are decoupled but live in the same repository.
- The frontend communicates with the backend through the `/api` base URL.
- JWT secret keys and configuration are set in the backend configuration files.
