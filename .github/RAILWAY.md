# Railway API deployment

The API runs on [Railway](https://railway.com) and is deployed by GitHub
Actions. Netlify continues to host the frontend only; Railway is
not used for pull-request previews.

## How it works

- A merge to `main` runs [CI](workflows/ci.yml). CI validates the commit,
  builds the production frontend, publishes API and frontend images tagged
  `sha-<commit>` to public GHCR, scans those image digests, and records the
  digests in the `release-metadata` artifact.
- Pushing a `v*` release tag starts [Release](workflows/release.yml). Release
  does not revalidate or rebuild. It finds the successful CI run for the tagged
  commit, downloads the CI artifacts, and promotes the exact image digests to
  `vX.Y.Z` and, for stable releases, `latest`.
- [Deploy API](workflows/deploy-api.yml) is called by the Release workflow for
  stable tags and can also be run manually. It runs
  `railway redeploy --from-source`, which pulls the service's configured public
  GHCR `latest` image, then smoke-tests `/health`. Railway does not
  rebuild the repository.
- The Release workflow deploys the CI-built frontend artifact to
  Netlify. `main` CI keeps `/api` same-origin and writes `dist/_redirects`
  proxying `/api/*` to `${RAILWAY_API_URL}/api/:splat 200!` (keeping auth
  cookies first-party).
- The SQLite business database and Serilog database share the single free-plan
  volume mounted at `/data`.

## Free-plan limits

The Free plan is suitable for a demo or low-traffic staging API, not for
production tenant data:

- $5 of usage credit per month with no rollover.
- 1 project, 3 services, 1 vCPU and 0.5 GB RAM per service.
- 1 volume of 0.5 GB and 1 replica.
- Services sleep after 5–10 minutes without outbound traffic and wake on the
  next request. The first request after sleep can be slow or return 502.
- Only `*.up.railway.app` domains; custom domains require Hobby.
- 3-day log history and no cron jobs.
- If the monthly credit runs out, the service stops until the next cycle.
- Do not rely on backups for data you cannot lose. Move to Hobby or a managed
  database before storing real data.

## One-time Railway setup

### 1. Create the project and service

1. Create a project named `rental-management` with the `production`
   environment.
2. Add a **Docker image** service named `Rental-Management`. Use image
   `ghcr.io/spacenaut47/rental-management-api:latest`.
3. In the service settings, create a volume named `rental-management-volume`
   with the free-plan size (0.5 GB) and mount it at `/data`.
4. Set the healthcheck path to `/health/logging` and the timeout to at least
   120 seconds. Startup applies EF migrations and seeds the database.
5. Generate a public domain. Set its target port to `80`.
6. Leave serverless/sleep enabled on the Free plan.

The service source is configured in the Railway dashboard. The project token
used by GitHub Actions can redeploy and manage variables in its environment,
but it cannot change the service source; source changes require account-level
access. Remove a stale `RAILWAY_DOCKERFILE_PATH` service variable if it was left
over from an earlier repository-build setup.

### 2. Make the GHCR image public

Open:

```text
https://github.com/Spacenaut47/Rental-Management/pkgs/container/rental-management-api
```

Package settings → **Change visibility → Public**. The package must have at
least one release image. With a public image, Railway needs no registry
credentials. Private GHCR can be used by configuring Railway registry read
credentials instead, but that is outside this workflow.

### 3. Configure service variables

Add these variables to the `Rental-Management` service. Variables with `__` map
to nested .NET configuration keys.

| Variable | Value |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true` |
| `HttpsRedirection__Enabled` | `false` |
| `PORT` | `80` |
| `ConnectionStrings__DefaultConnection` | `Data Source=/data/app.db;` |
| `Serilog__WriteTo__1__Args__sqliteDbPath` | `/data/logs.db` |
| `Serilog__WriteTo__1__Args__maxDatabaseSize` | `128` |
| `Jwt__Key` | random secret, at least 32 bytes |
| `Seed__AdminPassword` | strong initial admin password |
| `Email__PortalBaseUrl` | `https://rental-management-frontend.netlify.app` |
| `Cors__AllowedOrigins__0` | `https://rental-management-frontend.netlify.app` |

Generate the two secrets locally:

```bash
openssl rand -base64 48   # Jwt__Key
openssl rand -base64 32   # Seed__AdminPassword
```

`Seed__AdminPassword` is only used when the reserved `admin` account does not
exist. Changing it later does not change the existing password.

Optional SMTP variables, if invitation emails should be sent instead of logged:

```text
Email__Smtp__Host
Email__Smtp__Port
Email__Smtp__EnableSsl
Email__Smtp__From
Email__Smtp__Username
Email__Smtp__Password
```

Optional agreement variable: `Agreements__SigningWindowDays` (tenant signing
window in days, default `30`).

Optional exchange-rate variables (for live ECB currency conversion):
`ExchangeRates__BaseUrl`, `ExchangeRates__CacheMinutes`, and
`ExchangeRates__TimeoutSeconds`.

Never set `Email__TestSinkDirectory` in production: it is a Development-only
test sink for generated email links and refuses to start outside Development.

### 4. Create the project token

Create a **project token** for the `production` environment in the project
settings. Project tokens can deploy and manage variables inside that
environment but cannot perform account-level actions or change the service
source.

### 5. Configure GitHub

Repository **secret**:

| Name | Value |
| --- | --- |
| `RAILWAY_TOKEN` | the Railway project token |

Repository **variables**:

| Name | Value |
| --- | --- |
| `RAILWAY_SERVICE` | `Rental-Management` |
| `RAILWAY_API_URL` | `https://<service>.up.railway.app` (no `/api` suffix) |

The workflow requires the token and service. The project and environment come
from the token's scope. The **Deploy API** smoke test runs only when
`RAILWAY_API_URL` is set; `main` CI requires it so it can write
`dist/_redirects` proxying `/api/*` to `${RAILWAY_API_URL}/api/:splat 200!`.

## Deploying

- Push a stable `v*` release tag after the tagged commit has a successful CI
  run. Release promotes the CI image digest to `latest`, then **Deploy API**
  redeploys the service. Release does not publish the GitHub Release unless the
  API deploy succeeds.
- Pre-releases promote only the versioned image tag; they do not move `latest`
  or redeploy Railway or production Netlify sites.
- To redeploy the currently configured `latest` image without releasing, run
  **Actions → Deploy API → Run workflow**.
- CI artifacts, including `release-metadata`, are retained for 30 days. Create
  release tags while the matching CI artifacts are available. If they expire
  before the release, re-run the original `main` push CI run for the commit and
  then re-run Release. If that is not possible, push a new commit and tag it
  with a new version; do not move or reuse a published tag.
- The workflow exits non-zero if image promotion, deployment, or smoke testing
  fails.
- The smoke test calls `/health` with retries so a cold start can wake
  the service. A `200` means the application database and log database are healthy.

If `RAILWAY_API_URL` is set, `main` CI keeps `/api` same-origin and writes
`dist/_redirects` proxying `/api/*` to `${RAILWAY_API_URL}/api/:splat 200!`
(keeping auth cookies first-party). If it is not set, `main` CI fails before
publishing release metadata because the frontend artifact would not be
production-ready.

## Operational notes

### Cold starts

Free-plan services sleep. The first request after a period of inactivity wakes
the container and may take several seconds. Retry once before treating it as an
outage. The API applies migrations and seeds on every startup, which adds time
to the first request after sleep.

### CORS

CORS uses exact origins. Only the production frontend origin is configured.
Per-PR Netlify previews are not added because those URLs change per deploy and
Railway is not part of the preview flow. If API-backed previews are introduced
later, use a controlled proxy or an explicit allow-list policy; do not echo
arbitrary `Origin` values.

### Data and logs

Both SQLite files live under `/data`:

- `/data/app.db` — business data.
- `/data/logs.db` — Serilog operational logs, capped at 128 MB.

The free volume is only 0.5 GB. Keep the log cap low and export data before
filling it. Losing the volume loses both databases. The business database
runs in SQLite WAL mode (EF Core default) with a 5s busy timeout; WAL sidecar
files (`-wal`/`-shm`) sit next to `app.db` on the volume and must be included
in any file-level backup taken without checkpointing. Generated lease
agreement PDFs also live in the business database, so heavy document use
consumes the same small volume.

### HTTPS and proxying

Railway terminates TLS and forwards HTTP to the container.
`ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` restores the original scheme and
client IP; `HttpsRedirection__Enabled=false` prevents redirect loops behind the
proxy. Keep both settings together.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| `502 Application failed to respond` | `PORT=80` matches `ASPNETCORE_URLS` in the Dockerfile and the public domain target port is 80. |
| Redirect loop or endless HTTPS redirect | `HttpsRedirection__Enabled=false` and `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`. |
| Browser CORS error | `Cors__AllowedOrigins__0` exactly matches the frontend scheme, host, and port. |
| `/health/logging` returns 503 | The log database is missing or at its size cap; inspect `/data` and the 128 MB limit. |
| Login rate limiting affects all users | Forwarded headers are disabled or untrusted, so every request shares the proxy IP. |
| Release fails before deploy | The tagged commit has no successful `CI` push run, CI is still running past the timeout, or the CI artifacts expired. Re-run the push CI run and then re-run Release. |
| Release fails with `frontend_api_base` mismatch | `RAILWAY_API_URL` changed after CI built the frontend. Re-run the push CI run for the commit with the current URL, then re-run Release. |
| Railway pulls the old image | Check that the Release promotion step updated `latest`, then run **Deploy API** again. |
| Deploy fails before pull | `RAILWAY_TOKEN`, `RAILWAY_SERVICE`, image source, `latest`, or GHCR public visibility is wrong. |
| Admin password unchanged | Seeding only creates the admin account; update the password through the application. |

This repository does not use `railway.json` or `railway.toml`; service settings
live in the Railway dashboard and deployment behavior lives in the GitHub
Actions workflow.
