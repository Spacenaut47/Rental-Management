# Release Pipeline Consolidation Plan

> **Status: Implemented.**
>
> Implemented: build-once CI artifacts and `sha-<commit>` images, digest
> promotion on release tags, reusable tag verification/image publishing/Netlify
> deployment, preview reuse of the Netlify action, and updated deployment docs.
>
> Deferred: Option 3 external-API frontend image, digest-pinned Railway
> deployment and rollback automation, Docker/Compose hardening, and automatic
> version selection. The planning sections below were captured before
> implementation and are retained as historical context; use
> [VERSIONING.md](../.github/VERSIONING.md) and [RAILWAY.md](../.github/RAILWAY.md) for the current
> behavior.

---

## 1. Executive recommendation

Consolidate release work around a **build-once, reuse-everywhere pipeline**:

```text
PR
  → validate

main push
  → validate
  → build tested artifacts
  → build + scan + push per-commit SHA images
  → store metadata + artifacts

versioned release
  → verify tag + commit
  → retrieve artifacts + images from the matching successful main CI run
  → promote image digests
  → deploy Railway API + Netlify
  → create GitHub Release
```

### Lowest-risk target

Keep the current **SemVer tag-driven versioned release**, but change **which work runs**:

- CI on `main` performs validation and builds artifacts/images once.
- Release `vX.Y.Z` **does not re-run `validate`.**
- Release finds the successful CI run for the tagged commit.
- Release reuses CI artifacts and image digests.
- Release promotes `vX.Y.Z` + `latest`, deploys, and publishes release notes.
- `verify-release-tag` remains the release-only gate.

### What cannot work without an additional decision

The requested wording “CI completion should … trigger the release” needs a **versioning trigger**. Current `VERSIONING.md` requires an annotated `vMAJOR.MINOR.PATCH` tag. Choose one:

1. **Recommended:** successful `main` CI triggers Release **only when an existing `vX.Y.Z` tag points at the commit.**
2. **Auto-release every merge:** add automatic version selection + tag creation. Require conventional commits or an explicit patch/minor/major policy. Every successful `main` merge would publish `latest`, Netlify, Railway, and GHCR unless deploy scope is separated.
3. **CI completion trigger + explicit input:** Release `workflow_dispatch` / reusable call receives `version`; CI completion alone does not infer SemVer.
4. **CI completion called inside CI:** if Release is only a reusable workflow, call it at the end of CI; no separate `workflow_run`. Release still needs a version source.

Do **not** silently publish `vX.Y.Z` on every merge without selecting versioning + deployment policy.

### Correct current-trigger description

The current repo does **not** run CI + Release side by side on every merge to `main`.

#### Current

- **`ci.yml`**
  - `push` to `main`, `master`
  - scheduled runs
  - manual dispatch
  - calls `validate.yml`
- **`pr.yml`**
  - pull requests to `main`
  - calls `validate.yml`
- **`release.yml`**
  - push tag `v*`
  - runs `verify-release-tag`
  - runs `validate`
  - publishes + deploys
  - not triggered merely by merging to `main`
- **`preview.yml`** and **`preview-cleanup.yml`** are separate per-PR workflows.
- **CI + Release overlap occurs when** a `v*` tag is pushed, because Release independently re-runs `validate`, whether or not CI already validated the same commit. CI + Release can also overlap in time, but not because both trigger on `main`.
- **CI + PR** are separate callers of shared `validate`, not duplicated validation logic.
- Release `publish` repeats `verify-release-tag` checks already run earlier in Release.

---

## 2. Requirements

### Functional requirements

1. Build + test + package artifacts.
2. Build + scan + publish API + frontend container images.
3. Reuse artifacts + images; do not rebuild after validation.
4. Trigger release according to chosen versioned policy.
5. Keep versioned + `latest` image tags.
6. Deploy stable releases to Railway API + Netlify.
7. Preserve Storybook production + per-PR previews.
8. Preserve SemVer + immutable tag rules.
9. Preserve release-note categories.
10. Keep production secrets protected.
11. Keep pre-release behavior: versioned artifacts, no `latest`, no production redeploy where currently disabled.
12. Keep rollback possible using immutable digest/tag.
13. Consolidate repeated YAML; retain reusable `validate`, `deploy-api`, etc.
14. Audit Dockerfile + Compose improvements separately; no unrelated refactoring in the YAML consolidation PR.

### Non-goals

- No changes made by this document.
- Do not replace Netlify unless explicitly selecting that migration.
- Do not replace Railway API with frontend service unless selecting Option 3.
- Do not enable per-PR Railway previews.
- Do not expose secrets to forks.
- Do not reuse/move published tags.
- Do not weaken CSP, CORS, forwarded headers, rate limiting, least privilege, artifact validation, or release verification.
- Do not combine `.github/release.yml` with `.github/workflows/release.yml`.
- Do not merge Compose + Actions + Netlify + Docker configuration into one file.

### Consolidation invariants

- One definition per reusable action/workflow.
- One versioned release per immutable SemVer tag.
- One canonical version source.
- One tested artifact per component per commit.
- Same scanned image digest is deployed / published.
- Same repository + commit + CI run is reused.
- No tag rewriting.
- `actionlint`, `shellcheck`, `yamllint`, ShellCheck, relevant unit + integration + release tests remain green.
- Release ordering + `needs`, permissions, concurrency, secrets remain explicit.

---

## 3. Current inventory

### Workflows

#### Shared + release

| File | Current responsibility |
|---|---|
| `.github/workflows/validate.yml` | Reusable backend, frontend, YAML, container checks; artifacts. |
| `.github/workflows/ci.yml` | `main`, `master`, scheduled, manual CI; calls `validate`. |
| `.github/workflows/pr.yml` | PR validation; calls `validate`. |
| `.github/workflows/release.yml` | `v*`; verify tag; validate; images; Railway; Netlify; GitHub Release. |
| `.github/workflows/deploy-api.yml` | Reusable + manual Railway redeploy from public GHCR `latest`. |
| `.github/release.yml` | GitHub release-note categories. |

#### Release details in `release.yml`

1. `verify-release-tag`
   - SemVer `vMAJOR.MINOR.PATCH` + prerelease/build syntax.
   - tag commit must be ancestor of `origin/main`.
2. `validate`
   - full reusable validation.
3. `publish-images`
   - API + frontend GHCR.
   - `vX.Y.Z`, `latest` stable; `vX.Y.Z-...` prerelease versioned only.
   - `docker/metadata-action`, `docker/build-push-action`, Buildx, GHCR login.
4. `deploy-api`
   - stable only.
   - `railway redeploy -y -s "$RAILWAY_SERVICE" --from-source`.
   - `/health/logging`.
   - calls `deploy-api.yml`.
5. `deploy-frontend`
   - Netlify production frontend + Storybook.
   - `VITE_API_BASE` derived from `RAILWAY_API_URL`.
   - `npx netlify-cli@27.22.0`.
   - output checks + deploy checks repeated for frontend + Storybook.
6. `publish`
   - repeated `verify-release-tag`.
   - `gh release create`, generated notes, prerelease flag.

#### Preview

- `.github/workflows/preview.yml`
  - same-repo PR only
  - dedicated Netlify preview sites
  - per-PR `pr-N` alias
  - frontend + Storybook
  - shared production `VITE_API_BASE` not currently injected
  - sticky comment
- `.github/workflows/preview-cleanup.yml`
  - delete per-PR Netlify deploys
  - same-repo only
  - paginated API + deletion

#### Supporting

- `codeql.yml`
- `dependency-review.yml`
- `labeler.yml`
- `greetings.yml`

### `validate.yml`

#### Backend

```text
restore → format → build → test → publish → smoke
```
artifact: `backend-artifact`, `backend-publish`, 7-day retention.

#### Frontend

```text
npm ci → format → dotnet format → lint → build → unit/coverage
→ Storybook → API drift → Playwright → artifact
```
artifact: `frontend-artifact`, `frontend/dist`, 7-day retention.
Storybook output currently **not** uploaded from `validate`.
Frontend + Storybook are built again in Release + Preview.

#### YAML + Shell

```text
actionlint .github/workflows/*.yml
shellcheck
yamllint .github .yamllint.yml compose.yaml
```
**ShellCheck** finds shell inside workflows when installed; any `.github/scripts/*.sh` must also be explicitly linted.

#### Containers

```text
Compose config → build + start → smoke + CSP → trivy scan → teardown
```
images: `rental-management-api:local`, `rental-management-frontend:local`.
Published GHCR digests are **not** scanned here.

### Docker

#### `backend/src/RentalManagement.Api/Dockerfile`

```dockerfile
mcr.microsoft.com/dotnet/sdk:10.0
mcr.microsoft.com/dotnet/aspnet:10.0
```
- restore + publish
- `ASPNETCORE_URLS=http://+:80`
- `EXPOSE 80`
- `dotnet RentalManagement.Api.dll`
- no non-root `USER`
- no `HEALTHCHECK`
- SQLite is runtime-mounted `/data`
- `.dockerignore` root scope

#### `frontend/Dockerfile`

```dockerfile
node:26-alpine
nginx:stable-alpine
```
- `npm ci`
- `npm run build`
- no `VITE_API_BASE` `ARG`
- SPA `try_files`
- `/api` → `http://api:80`
- CSP `connect-src 'self'`
- `EXPOSE 80`
- no `HEALTHCHECK`
- `VITE_API_BASE` **cannot** be injected currently
- external API cannot pass CSP because `connect-src` only allows `'self'`

#### `frontend/nginx.conf`

CSP:
```text
default-src 'self'
script-src 'self'
style-src 'self' 'unsafe-inline'
img-src 'self' data:
font-src 'self'
connect-src 'self'
object-src 'none'
base-uri 'self'
frame-ancestors 'none'
form-action 'self'
```
plus `X-Content-Type-Options`, `Referrer-Policy`.
No immutable `/assets/*` cache.
`X-Forwarded-For` uses `$remote_addr`.
`/api` proxy expects Compose `api`, not Railway.

### `.dockerignore`

#### Root

```text
.git
.github
.vscode
**/bin
**/obj
frontend/node_modules
frontend/dist
frontend/coverage
frontend/storybook-static
frontend/test-results
frontend/playwright-report
**/*.db
**/*.db-shm
**/*.db-wal
.env
.env.*
```
Incomplete for nested `.env`, root `node_modules`, `artifacts`, `backend-publish`, `TestResults`, `.railway`, `.agents`, Storybook caches, logs, SQLite WAL etc.
**Patterns must be tested inside a container `COPY` / build context, not assumed.**

#### Frontend

```text
node_modules
dist
coverage
storybook-static
test-results
playwright-report
.env
.env.*
```
Incomplete for `.git`, `.github`, `.vscode`, `.idea`, `.storybook-out`, `.netlify`, `.railway`, `*.tsbuildinfo`, OS files.
`.env.*` can exclude `.env.example`, which Docker does not need.

### `compose.yaml`

#### Services

```text
api
frontend
```

#### API

```yaml
image: rental-management-api:local
context: .
dockerfile: backend/src/RentalManagement.Api/Dockerfile
ASPNETCORE_ENVIRONMENT: Production
ConnectionStrings__DefaultConnection: Data Source=/data/app.db;
Serilog__WriteTo__1__Args__sqliteDbPath: /logs/logs.db
Serilog__WriteTo__1__Args__maxDatabaseSize: "2048"
ForwardedHeaders__KnownProxies__0: 172.28.0.2
Jwt__Key: ${JWT_KEY}
Seed__AdminPassword: ${SEED_ADMIN_PASSWORD}
/data + /logs volumes
rental-data + rental-logs
172.28.0.3
```

#### Frontend

```yaml
image: rental-management-frontend:local
context: ./frontend
dockerfile: Dockerfile
127.0.0.1:${HTTP_PORT:-8080}:80
depends_on: api
172.28.0.2
```

#### Findings

- No profiles.
- No healthchecks.
- `depends_on` not `condition: service_healthy`.
- No restart policy.
- No memory/CPU/PID limits.
- No read-only FS / `tmpfs` / capability reduction.
- No `X-Forwarded-For` correction.
- CORS only defaults `http://localhost:5173`, `http://127.0.0.1:5173`; **Compose frontend origin `http://127.0.0.1:${HTTP_PORT}` is not allowed**.
- `Email__PortalBaseUrl`, `Cors__AllowedOrigins`, `HttpsRedirection`, `Railway`, etc. not explicit.
- `PORT` does not need changing because `ASPNETCORE_URLS=http://+:80`.
- `.env.example`: `JWT_KEY`, `SEED_ADMIN_PASSWORD`, `HTTP_PORT`.
- Separate `/data`, `/logs`; **optional** consolidation requires backup + migration + restore test.
- `rental-data`, `rental-logs` are not automatically safe to rename/remove.

### Netlify

- `netlify.toml` shared production + preview
- SPA fallback
- immutable `/assets/*`
- HTML cache revalidation
- `CSP frame-ancestors`, `nosniff`, `X-Frame-Options`, `Referrer-Policy`
- no full `connect-src`; external API is allowed by Netlify policy
- production Netlify site + separate Storybook + dedicated preview sites

### Railway

Current `RAILWAY.md` + actual pattern:

```text
source: public GHCR rental-management-api:latest
port: 80
volume: /data
SQLite app.db + logs.db in /data
JWT
CORS
forwarded headers
disable app HTTPS redirect
healthcheck /health/logging
Railway Free limits
```
No Railway frontend service currently.
No `railway.json`, `railway.toml`, or `.railway/railway.ts`.
Railway **project token** can `railway redeploy`, but **cannot** call `serviceConnect`; source changes require account-level access or preconfiguration.
**Do not** confuse Railway project token + GitHub `GITHUB_TOKEN` + GHCR anonymous public pulls.
Free-plan production restrictions remain.

---

## 4. Findings + repeated work

### Repeated validation

1. CI + PR + Release share `validate`, but Release re-runs it after `main` CI.
2. Release `verify-release-tag` + `publish` repeat checks.
3. SemVer regex + tag logic repeated.
4. Frontend + Storybook builds repeated across `validate`, Release, Preview, `frontend/Dockerfile`.
5. Frontend `dist` already exists in `validate`, but Release rebuilds it.
6. `Storybook` output from `validate` is not saved.
7. `backend-publish` exists, but release image uses independent Dockerfile build.
8. Release API + frontend image blocks are nearly identical.
9. Netlify CLI invocation repeated in Release + Preview; output + checks repeated.
10. Frontend image published but not used by Netlify.
11. Scans test local Compose images, not released digest.
12. Release `validate` + `publish-images` + `deploy-*` can run independently, but `publish` waits for all.
13. `deploy-api` and `deploy-frontend` are independent; `publish` only happens after both.
14. `deploy-api` already reusable; `publish-images` + `deploy-frontend` can follow.
15. `CI` + `PR` can share triggers if concurrency + event semantics are preserved.
16. `Pr` + `CI` + `Release` tag checks are not yet a single pipeline.

### Docs drift

- README + Railway + Versioning need current pipeline accuracy.
- `.github/AGENTS.md` must not claim release triggers that aren’t implemented.
- `.github/RAILWAY.md` has stale `api`, `Dockerfile`, `Railway rebuild`, `latest`, `digest`, `project` references from earlier iterations; choose one final pipeline before cleanup.
- `README` GHCR frontend status must clarify “published, not deployed.”
- `VERSIONING` must say `CI completion → Release` only after trigger redesign.
- `VERSIONING` currently says **CI on merge + tag-driven release**, which does not match proposed automatic trigger.
- Existing **PR #49 + PR #50** notes are history, not current release configuration.

### Version + base-image drift

- `actions/setup-node` `@v6` Release vs `@v7` validate.
- Node `node:26-alpine`, CI `node:26-bookworm`, Netlify Node 26, `.nvmrc`, `package.engines`, `frontend/.nvmrc`.
- `node:26-alpine` vs CI `node:26-bookworm` test/prod libc mismatch.
- `mcr.microsoft.com/dotnet` + `global.json`.
- Base images are tags, not digest-pinned.
- `.github` release action versions need inventory + pin policy.

---

## 5. Target consolidated pipeline

### Recommended **`main` CI output contract**

#### Artifacts

Use explicit names + retention:

```text
backend-publish
frontend-dist
storybook-static
release-metadata
api-image-metadata
frontend-image-metadata
api-image-scan-report
frontend-image-scan-report
```

**`release-metadata.json` example:**

```json
{
  "commit_sha": "...",
  "short_sha": "...",
  "ci_run_id": "...",
  "repository": "Spacenaut47/Rental-Management",
  "frontend_dist_artifact": "frontend-dist",
  "storybook_artifact": "storybook-static",
  "backend_artifact": "backend-publish",
  "api_image": "ghcr.io/spacenaut47/rental-management-api",
  "api_digest": "sha256:...",
  "frontend_image": "ghcr.io/spacenaut47/rental-management-frontend",
  "frontend_digest": "sha256:...",
  "api_scan_status": "success",
  "frontend_scan_status": "success"
}
```

Do **not** put secrets in artifacts.

#### Images

Immutable per commit:

```text
ghcr.io/spacenaut47/rental-management-api:sha-<shortsha>
ghcr.io/spacenaut47/rental-management-frontend:sha-<shortsha>
```

Optional rolling pointers for `main`, clearly separate from versioned releases:

```text
...:main
```

Versioned promotion:

```text
...:vX.Y.Z
...:latest   # stable only
```

Release promotion command shape:

```bash
docker buildx imagetools create \
  --tag "$IMAGE:vX.Y.Z" \
  --tag "$IMAGE:latest" \
  "$IMAGE@sha256:<digest-from-ci>"
```

No rebuild. Promote **digest**, not rebuild tag.

### Release reuse contract

Release needs either:

#### `workflow_run` triggered Release

```yaml
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]
```

Require:

```text
github.event.workflow_run.conclusion == 'success'
github.event.workflow_run.event == 'push'
github.event.workflow_run.head_repository.full_name == github.repository
github.event.workflow_run.head_branch == 'main'
```

Use:

```text
CI_RUN_ID=github.event.workflow_run.id
COMMIT=github.event.workflow_run.head_sha
```

Checkout `COMMIT`, not default `github.sha`.
Do not run Release for scheduled/nightly/manual CI unless intended.
Do not trigger Release for PRs.
Do not emit secrets in untrusted runs.

Download artifacts from `CI_RUN_ID`, not merely “latest artifact.”
Download **image metadata by exact `COMMIT` + CI run id + digest.**

#### `vX.Y.Z` tag Release triggered Release

If retaining SemVer tags:

```bash
COMMIT="$(git rev-parse HEAD)"
CI_RUN_ID="$(gh run list \
  --workflow CI \
  --event push \
  --status success \
  --commit "$COMMIT" \
  --json databaseId,headSha,headBranch,event,conclusion \
  ...select matching...)"
```

Require `CI_RUN_ID`, then download artifacts + image metadata from that run.
`verify-release-tag` runs first.
Release tag does **not** require rebuilding because matching `main` CI outputs exist.
For repo safety, require tagged commit already verified + `CI` passed + `origin/main` ancestor.

---

## 6. Consolidated workflow design

### Keep + rename responsibilities

```text
.github/workflows/ci.yml
.github/workflows/release.yml
.github/workflows/validate.yml
.github/workflows/deploy-api.yml
```

### Add reusable workflows

```text
.github/workflows/publish-images.yml
.github/workflows/deploy-netlify.yml
.github/workflows/frontend-builds.yml
.github/workflows/verify-release-tag.yml   # optional
```

### Possible full tree

```text
.github/workflows/
  ci.yml
  release.yml
  validate.yml
  publish-images.yml
  deploy-api.yml
  deploy-netlify.yml
  frontend-builds.yml
  verify-release-tag.yml
  preview.yml
  preview-cleanup.yml
  codeql.yml
  dependency-review.yml
  labeler.yml
  greetings.yml
```

### `validate.yml`

**Only reusable correctness checks**, no artifact building if `frontend-builds`, `publish-images`, container test move out.
Do not have `validate` both produce + not produce outputs depending on caller unless simplest.

Possible outputs:
```text
frontend-dist-artifact
storybook-artifact
backend-artifact
```

### `frontend-builds.yml`

One run:
```text
checkout → npm ci → build → build Storybook → upload both + package artifacts
```
Called by `validate`, `release`, `preview` only after checking shared reuse.
Because `validate` also runs full tests + lint + format + API drift, carefully avoid duplicate `npm ci`.
Can combine `frontend-builds` into `validate`, then reuse its artifacts rather than add separate job.
**Simplest:** expand current `validate` frontend artifacts, don’t create new `frontend-builds` initially.

### `publish-images.yml`

Inputs:
```text
repo_root
api_dockerfile
frontend_dockerfile
api_image
frontend_image
tag_suffix / sha tag
labels
build_args
platforms
push_sha_tag
scan
```

Outputs:
```text
api_digest
frontend_digest
api_image_ref
frontend_image_ref
```

Options:
- **Initial minimal:** extract repeated `docker/metadata-action` + `docker/build-push-action`.
- **Build-once:** publish `sha-*`; Release `imagetools create`.
- **Reuse validation images:** `docker save` / `docker load` from `validate`, or move build + scan + push into one reusable job. Don’t assume Docker images persist across jobs.

### `deploy-netlify.yml`

Inputs:
```text
site_id
directory
message
prod
alias             # optional preview
url_output_name
storybook?        # separate call
```

Outputs:
```text
url
deploy_url
```

Explicitly map:
```text
NETLIFY_AUTH_TOKEN
```
and no `secrets: inherit`.
Keep preview token fallback **only** in preview if intended, never production.
Preserve preview `same_repo`, no fork secrets, `PR_ALIAS`, paginated cleanup, sticky comment.

### `deploy-api.yml`

Keep current reusable shape.
For digest pinning, replace `railway redeploy --from-source` + `latest` with `serviceConnect(image@digest)` + `redeploy`, requiring **account-level token + preflight ownership + explicit rollback**.
Do not pretend project token can mutate source.
Continue `RAILWAY_TOKEN`, `RAILWAY_SERVICE`, `RAILWAY_API_URL`.
Smoke `/health/logging`, `/api/auth/me`, perhaps `/api`, CORS + login checks.
Use `railway service list --json` + exact service id when evolving.

### `release.yml`

```text
verify-release-tag
verify-ci-artifacts
publish-images-promote
deploy-api
deploy-frontend
publish
```

- `publish-images` can rename `promote-images`.
- `deploy-frontend` can call `deploy-netlify`.
- `publish` depends on deploy + publish-images.
- Remove duplicate verify only after verifying external checks; safest to keep **final immutable re-check immediately before publish** if concern is tag movement. GitHub immutable releases + protected tags may remove need, but don’t assume.
- **SemVer** source = annotated `vX.Y.Z`, not npm/NuGet.
- **Prerelease** policy unchanged.
- **Release concurrency** per tag, no cancel.
- **Permissions** per job.

### `.github/release.yml`

Keep release-note config separate.
Add/keep categories `breaking-change`, `enhancement`, `bug`, `documentation`, `dependencies`, exclusions `duplicate`, `invalid`, `wontfix`.
Consolidate docs, not this file with Actions.

### `ci.yml` + `pr.yml`

#### Minimal

Keep separate because concurrency differs:
```text
CI cancel main scheduled pushes, PR separately cancel per PR
PR concurrency per PR number
CI concurrency per ref + event
```
**Do not set `cancel-in-progress=true` on `main`** if CI completion must reliably trigger Release. PRs can cancel in progress.
Keep `master` + `main` only if `master` actually used; release verifies `main`. Currently CI also runs `master`.
Remove `master` for consolidation only if confirmed unused.
Add `paths-ignore` only if it doesn’t skip required checks.

#### Full merge

```yaml
on:
  pull_request...
  push...
  schedule...
  workflow_dispatch...
```
Preserve PR safety + main event separation.
Use `github.event.pull_request.number || github.ref`.
Remove `pr.yml`.
Release trigger filters `event == push`, `head_branch == main`.

---

## 7. Trigger + versioning variants

### Variant A - **Recommended SemVer tag, CI reused**

```text
merge PR → CI on main builds artifacts + SHA images
create annotated vX.Y.Z on verified main → Release
Release finds matching successful CI run → promote + deploy
```
CI completion **prepares**; versioned Release triggers.
Current policy + reproducibility preserved.
Does not satisfy literal “CI completion triggers release” until versioned trigger added.

### Variant B — **CI completion + existing version tag**

```text
CI completion on main
→ check whether a vX.Y.Z tag already points at head_sha
→ if yes, call Release with version=vX.Y.Z
→ if no, skip
```
Implement `workflow_run`, or inside CI after `publish-images`.
Tag must exist before CI runs on that commit, or CI completion can find tag created after checkout; tag on already-tested commit doesn’t retrigger CI by itself.
Current tag pushes on `v*` also trigger Release separately; **remove tag trigger** if CI completion owns it.
Release `verify-release-tag`.
No auto-version.

### Variant C — **CI completion auto-release every merge**

Requires product choice:
```text
which version increment?
patch/minor/major?
conventional commits?
manual release-please PR?
automatic tag creation?
stable vs pre-release?
which deployments run on every merge?
which releases receive `latest`?
what happens if two merges race?
```
Recommended implementation: **`release-please`, `semantic-release`, `git-cliff`, custom conventional-commit versioning, or release-please PR**, not hand-rolled.
Release-please PR pattern can have CI completion trigger Release only when release PR merges.
Concurrency + immutable tags + failed-deploy recovery + rollback required.
Would change `VERSIONING`.
Would release production for every merge unless release-please gates it.
**Not safe to silently choose.**

### Variant D — **`workflow_dispatch` + `workflow_call` only**

CI can call Release as reusable workflow; no `workflow_run`.
Simpler permissions; no separate trigger.
Release version supplied + version policy still required.

---

## 8. Build-once + artifact reuse migration

### Phase 0 — Freeze + baseline

1. Confirm `main`, no unrelated changes.
2. Save current tag/Release/Preview history; don’t mutate published tag.
3. Record current required secrets + variables + permissions.
4. Run `actionlint`, `yamllint`, `shellcheck`, `docker compose config`, PR + Release + Preview + manual Deploy API checks.
5. Capture image digests + artifacts from one known good `main` CI run.
6. Confirm Netlify production + Storybook + per-PR previews + Railway health + GHCR `latest`.
7. Confirm public GHCR `rental-management-api`, `rental-management-frontend`.
8. Confirm Free-plan service slots + Railway source + CORS.
9. Confirm release notes + version policy.

### Phase 1 — **No-behavior-change YAML consolidation**

1. Extract shared SemVer script / reusable `verify-release-tag`.
2. Extract repeated Netlify CLI deploy + checks into reusable `deploy-netlify`.
3. Keep production + preview behavior + output names stable.
4. Run Preview + Release tests.
5. Extract repeated GHCR `metadata` + `build-push` into `publish-images`.
6. Preserve current **rebuild** initially; don’t change trigger in same PR.
7. Share `frontend` + `storybook` build reusable **only** after proving identical `VITE_API_BASE`, environment, cache, `npm`, artifacts, output dirs.
8. Merge CI + PR only after event/concurrency verification.
9. Update docs, no runtime change.

### Phase 2 — **CI creates artifacts + SHA images**

1. CI `main` uploads `frontend-dist`, `storybook-static`, `backend-publish`.
2. CI `main`, not PR, publishes `sha-*` images.
3. Save `release-metadata`.
4. Scan actual `sha-*` image digests.
5. Cache safely; verify reproducibility.
6. Keep Release rebuild temporarily as fallback until reuse proven.
7. Release **without `validate`** only after exact CI run lookup + artifact checks.

### Phase 3 — **Versioned Release promotion**

1. `verify-release-tag`.
2. Find matching successful CI run + artifacts + digests.
3. `imagetools create` `vX.Y.Z` + `latest` from digest.
4. Deploy `latest` for Railway stable (current) or digest if upgrading.
5. Deploy reused `frontend-dist` + `storybook-static`.
6. `VITE_API_BASE` must match what was embedded at CI time!
   **Critical:** Frontend `VITE_API_BASE` is baked at build time.
   CI `main` cannot reuse `frontend-dist` for versioned Release if Release would need different `VITE_API_BASE`, version, API URL, CORS, feature flags, or `PUBLIC_*`.
   Confirm values identical. If they differ, reuse only applies when `VITE_API_BASE` is stable.
   In current repo Release builds `VITE_API_BASE` from `RAILWAY_API_URL`, so **CI would need build `frontend-dist` with production `VITE_API_BASE`**, not default `/api`.
   Storybook output can reuse independently.
7. Same concern for backend `ASPNETCORE`, `VITE`, `PUBLIC`, source maps, `SENTRY`, version injection.
8. Keep **Docker `frontend`** output separate; currently it rebuilds `dist` inside image.

### Phase 4 — **Choose trigger + versioning**

Apply Variant A/B/C/D above.
Update `VERSIONING`.
Do not tag vX.Y.Z before CI `main` + artifacts are ready in Variant B.
If using Variant B + auto tagging, avoid **tag push trigger** + **CI completion trigger** double-deploy.
For Variant A, preserve explicit tag.

---

## 9. Permissions + security

### Current + target per-job

```yaml
permissions:
  contents: read
```

#### `validate`

```text
contents: read
```
NuGet / npm / Playwright / trivy caches don’t need repo writes.
No secrets in PR.
No `packages`, `pages`, `id-token`, `deployments`, `pull-requests`, `actions`.
PRs from forks skip protected runs or use safe `pull_request`, not `pull_request_target`.

#### `publish-images`

```yaml
permissions:
  contents: read
  packages: write
```
Optional `id-token: write`, `attestations: write`, `artifact-metadata: write` only for actual attestation/provenance.
`packages: write` only `main` + versioned release, not PR.
No `contents: write`.
No secrets in `ARG`, `ENV`, logs, artifacts.
Build args must not contain secrets; use BuildKit secret mounts if a private dependency needs it.
Public GHCR images cannot contain embedded secrets.

#### `deploy-api`

```text
RAILWAY_TOKEN
```
```yaml
permissions:
  contents: read
```
Project token scope minimum; separate `RAILWAY_API_TOKEN` account token only if `serviceConnect`, digest pinning, source changes, or provisioning is actually needed.
Do not broaden `RAILWAY_TOKEN`.
Secrets only production triggers; no fork execution.

#### `deploy-frontend` / `deploy-netlify`

```text
NETLIFY_AUTH_TOKEN
```
```yaml
permissions:
  contents: read
  pull-requests: write   # preview comments only, not production
```
Release production: **no `pull-requests`.**
Production + preview tokens/site ids separated; `NETLIFY_PREVIEW_AUTH_TOKEN` only if isolation; `NETLIFY_PREVIEW_SITE_ID`, `NETLIFY_STORYBOOK_PREVIEW_SITE_ID`.
Never target production site ids.
No `NETLIFY_AUTH_TOKEN` fallback to production accidentally; current preview intentionally uses `NETLIFY_PREVIEW_AUTH_TOKEN || NETLIFY_AUTH_TOKEN`; preserve only if accepted.

#### `publish`

```yaml
permissions:
  contents: write
```
Only after validate + deploy + images.
No `contents: write` in `validate`, `publish-images`, `deploy-api`, `deploy-frontend`.
Release notes + `gh release create`.
No release **asset uploads** unless explicitly adding.

#### Reusable workflows

- explicitly map secrets; avoid `secrets: inherit`.
- called workflow permissions can only downgrade caller permissions.
- `actions: read` on Release only if artifacts from another workflow run are read.
- `id-token: write` only for cloud/attestation trusted production.
- `concurrency` per version / component; no cancel on production.
- `timeout-minutes`, `fetch-depth`, `persist-credentials: false`.
- pin third-party actions + tool versions + Docker digests; update with Dependabot + review.

---

## 10. Docker + Compose improvement plan

### `frontend/Dockerfile`

#### Current + target modes

```text
same-origin /api + Nginx proxy to api:80
OR external Railway API + VITE_API_BASE + CSP API_ORIGIN
```
Do not implement Option 3 inside the pure YAML consolidation.

#### Recommended `ARG`s

```dockerfile
ARG VITE_API_BASE=""
ARG API_ORIGIN=""
```

- `VITE_API_BASE=https://<api>/api` external
- `VITE_API_BASE=/api` same-origin
- `API_ORIGIN=https://<api>` external CSP
- `API_ORIGIN=` same-origin `'self'`
- Build-time only; no secrets.
- `VITE_API_BASE` for Netlify vs Docker vs preview must match.

#### Build-once runtime image

Choose:
1. **Keep current multi-stage**, or
2. Build `dist`, `COPY dist`, use Nginx-only runtime.
Option 2 can reuse `frontend-dist`, but `.dockerignore` currently excludes `dist`, context differs (`./frontend`, not repo root), `npm` artifacts need provisioning.
Test shipped `node:26-alpine` vs tested `node:26-bookworm`.

#### Nginx

- `connect-src 'self' ${API_ORIGIN}` / `__API_ORIGIN__`, rendered safely at image build.
- No arbitrary `Origin`, no `*`, no `unsafe-inline`, no `unsafe-eval`.
- `connect-src` must permit Railway **API + `/api` + `/client-logs` + logout + any external API calls**. API `client-logs` uses `API_BASE`, so API origin must be allowed.
- `form-action`, `img-src`, `font-src`, `style-src`, `frame-ancestors` adjust only if actual needs.
- `X-Content-Type-Options`, CSP, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`, `COEP` as appropriate.
- `/assets/*` immutable cache; HTML fresh.
- `/api/*` proxy preserve `Host`, `X-Real-IP`, `X-Forwarded-*`, `X-Forwarded-Proto`; use `$proxy_add_x_forwarded_for`.
- Keep `try_files`.
- Non-root Nginx + `tmpfs` + read-only root FS + healthcheck.

### `backend/src/RentalManagement.Api/Dockerfile`

- `dotnet restore`, `dotnet publish --no-restore`.
- BuildKit cache mounts for `/root/.nuget`.
- `dotnet restore` uses `backend/Directory.Packages.props`, `Directory.Build.props`, and the four `RentalManagement.*.csproj` files under `backend/src`; shared project metadata must remain included in `.dockerignore` exceptions.
- Keep repo-root context because shared `backend/` files.
- Pin SDK + runtime; match `global.json`.
- `$APP_UID` + volume permissions.
- `ASPNETCORE_URLS`, `ASPNETCORE_ENVIRONMENT`, `DOTNET_`.
- `HEALTHCHECK /health/logging`.
- Keep `/data`; configure Serilog + app DB + WAL permissions + backups.
- Do not place secrets in image.
- `PORT` vs fixed `80`, TLS-terminating proxy + forwarded headers.
- API `UseHttpsRedirection` disabled only when truly behind trusted proxy; `HttpsRedirection__Enabled` configurable.

### `.dockerignore`

Add explicit patterns:
```text
**/.git
**/.env
**/.env.*
!**/.env.example     # only if required in build; Docker doesn’t need it
**/node_modules
**/bin
**/obj
**/dist
**/coverage
**/artifacts
**/logs
**/*.db
**/*.db-shm
**/*.db-wal
**/*.sqlite*
**/*.tsbuildinfo
**/storybook-static
**/.storybook-out
**/test-results
**/playwright-report
**/.railway
**/.agents
```
**Review root vs nested semantics**; don’t exclude needed source.
Frontend context needs separate `.dockerignore`, not root.
Keep `.env.example` safe + placeholder-only.
No `*.md` exclusion if Docker build needs it; API doesn’t, frontend doesn’t.

### `compose.yaml`

#### Keep local `/api` Compose production-like

```yaml
services:
  api:
    ...
  frontend:
    ...
```

#### Immediate low-risk fixes

1. Add `Email__PortalBaseUrl` matching Compose frontend origin.
2. `Cors__AllowedOrigins__0=http://127.0.0.1:${HTTP_PORT...}` cannot interpolate inside value with simple string; render + inject normalized `FRONTEND_ORIGIN`.
3. Add origins:
```text
http://localhost:8080
http://127.0.0.1:8080
http://localhost:5173
http://127.0.0.1:5173
```
and current `HTTP_PORT`.
4. `X-Forwarded-For=$proxy_add_x_forwarded_for`.
5. `depends_on.api.condition=service_healthy`.
6. API + frontend healthchecks.
7. `restart: unless-stopped`.
8. `logging.options.max-size`, `max-file`.
9. `mem_limit`, `cpus`, `pids_limit`.
10. `read_only`, `tmpfs`, `security_opt`, `cap_drop`, `cap_add` minimum.
11. `.env` + `.env.example` consistency.
12. `Cors` credentials + exact origins, no `*`.
13. `Serilog` logging `maxDatabaseSize` intentional.
14. `Railway` single-volume Free plan **does not** require local Compose merge.

#### Profiles + file splitting

```yaml
profiles:
  - local
  - docker-frontend
  - external-api
  - debug
```
Only add when needed.
Optional:
```text
compose.yaml
compose.override.yaml
compose.docker-frontend.yaml
```
Do not create `compose.railway`.
Do not rename volumes `rental-data`, `rental-logs` without backup + migration.
Do not merge `/data` + `/logs` casually.
For `/data` + `/logs` consolidation:
```text
backup both volumes → inspect SQLite WAL checkpoint → copy logs.db + app.db to /data
→ update Serilog + connection strings → test → remove old volume only after verification
```
#### Option 3 external-Railway profile

Build frontend `VITE_API_BASE=${RAILWAY_API_URL}/api`, `API_ORIGIN=${RAILWAY_API_URL}`;
no `api` dependency for this profile;
frontend port separate;
CSP `connect-src` + Railway CORS;
same-origin `/api` profile still tested separately.

---

## 11. Frontend Option 3 — optional appendix

**Option 3 selected earlier:** `Docker frontend + external Railway`, not necessarily replacing Netlify.

### Minimal scoped change

1. `frontend/Dockerfile` `ARG VITE_API_BASE`, `ARG API_ORIGIN`.
2. `frontend/nginx.conf` `connect-src 'self' <API_ORIGIN>`.
3. Release `publish-images` `build-args` for frontend `VITE_API_BASE`, `API_ORIGIN`.
4. Preserve `/api` proxy for same-origin.
5. Add Compose profile test.
6. **Railway Free second `frontend` service** or external Docker host.
7. `Cors__AllowedOrigins__N` add actual frontend origin **without removing Netlify**.
8. `Email__PortalBaseUrl` choose canonical frontend.
9. Verify generated CSP + CORS preflight + login + `/api/client-logs`.
10. Scan GHCR digest.

### Build args

```text
VITE_API_BASE=https://<railway-api>.up.railway.app/api
API_ORIGIN=https://<railway-api>.up.railway.app
```

**Strip trailing `/`; don’t append `/api` twice.**
CSP `connect-src` gets `API_ORIGIN`, not `VITE_API_BASE`.
No secret `VITE_`.
Keep Railway API `Cors__AllowedOrigins` + `Email__PortalBaseUrl`.

### Non-goals

- Don’t add Railway previews.
- Don’t remove Netlify unless choosing migration.
- Don’t weaken CSP to `*`.
- Don’t point production + PR previews at production data.

---

## 12. Validation checklist

### Static

```bash
actionlint -color .github/workflows/*.yml
shellcheck ...
yamllint -f github .github .yamllint.yml compose.yaml
git diff --check
docker compose config
```

### Build + container

```text
frontend npm ci
frontend format + lint + test + build + Storybook
frontend test external + same-origin + profile
backend restore + format + build + test + publish
API image build + scan + run + health
frontend image build + scan + run + health + CSP + CORS
Compose up + smoke + CORS + login + logout + API + client-logs
Compose down + teardown
```
Do **not** run Playwright locally per repository `AGENTS.md`; run in GitHub Actions.
No local secrets in examples; generated secrets only for CI/test.

### Release-specific

- SemVer `vX.Y.Z`, `vX.Y.Z-rc.1`, invalid `1.5.0`, `v1.5`, invalid `vX`, `vX.Y.Z.1`, `vX.Y.Z-...`, build metadata cases.
- Tag exists, annotated, immutable, not moved.
- Tag commit ancestor of `origin/main`.
- Tag commit has successful matching `main` CI.
- CI run id + repo + SHA + event + branch + conclusion filters.
- Artifact names + contents + retention + `if-no-files-found`.
- `frontend-dist`, `storybook-static`, `backend`, `release-metadata`.
- `VITE_API_BASE`, `PUBLIC`, `SENTRY`, `VITE`, feature flags, `VITE_API`, version + environment equality.
- API + frontend digests + scans + `vX` + `latest`.
- Stable vs prerelease.
- `latest` only stable.
- `deploy-api` stable only.
- Netlify production + Storybook + per-PR previews + cleanup.
- Preview no secrets + same repo + dedicated sites + pagination + correct alias + PR comment.
- `RAILWAY_TOKEN`, `RAILWAY_SERVICE`, `RAILWAY_API_URL`, Netlify secrets + vars.
- CORS exact production origins + optional Docker frontend origin.
- `Email__PortalBaseUrl`.
- `/health/logging`, `/api/auth/me`, `/api`, perhaps `/api/auth/login`, `/api/client-logs`, CSV exports.
- **Rollback** to immutable `vX` / digest + previous Netlify + Railway `vX`, not just `railway redeploy`.

### `v1.5.0` / `v1.5.1` note

Do not retag or reuse. Any consolidation must ship as a **new** SemVer tag.
If CI-triggered versioning is added, reconcile existing tags + releases + `latest`.

---

## 13. Decision log

### Settled in current repo

- Release validation is already **reusable**.
- API Railway + frontend Netlify + GHCR images.
- Public GHCR **API** image + Railway `latest`.
- Frontend image **published**, not deployed.
- Netlify + PR Preview.
- API + frontend Dockerfile separate.
- Compose local `api` + `frontend`.
- No Railway `json` / `toml`.
- No automatic versioning.
- No digest pinning with current project token.

### Required choices for consolidation

1. Keep tag-driven **Variant A**, existing tag + **Variant B**, or auto-release **Variant C**.
2. Choose SemVer increment policy + automation tool if **Variant C**.
3. What counts as “release”: artifacts + images, stable production + `latest`, GitHub Release, or all.
4. Whether Release can rely on CI run on tagged commit; add tagging automation accordingly.
5. `VITE_API_BASE`, Storybook, `VITE`, feature, version, API origin values stable between CI build + release; reuse `frontend-dist` only if yes.
6. Keep Netlify + add Docker, or migrate.
7. `latest`, immutable digest, `vX.Y.Z`, `main`, `sha`.
8. `Railway project token` vs `account token` + digest pinning.
9. Release on every main merge vs selected release PR / tag.
10. Consolidate volumes, base images, caches, scans, artifact retention; production impact + migration.

---

## 14. Final recommended order

1. **Create this plan + review**; no implementation.
2. **Document correct current trigger + versioning**; fix docs drift.
3. **PR 1:** extract shared verify + Netlify + image + build reusables; no behavior change.
4. **PR 2:** CI `main` artifacts + `sha-*` images + scans + metadata.
5. **PR 3:** Release reuse + `imagetools` promotion; remove duplicate `validate`.
6. **PR 4:** choose + implement trigger + versioning.
7. **PR 5:** merge CI/PR if safe.
8. **PR 6 (optional):** Frontend Option 3.
9. **PR 7 (optional):** Docker hardening + Compose fixes.
10. **PR 8 (optional):** digest-pinned Railway + rollback + attestations.
11. Tag a **new** `vX.Y.Z`; don’t reuse `v1.5.0`, `v1.5.1`.

---

## 15. No-op verification

This document was added alone.
No workflow, Dockerfile, Compose, Netlify, Railway, source, existing `.md`, tag, release, GHCR, Netlify, or Railway changes are part of this plan.
