# Versioning and releases

The project uses [Semantic Versioning 2.0.0](https://semver.org/) for stable
application releases. The `vMAJOR.MINOR.PATCH` Git tag and matching GitHub
Release are the authoritative project version; npm and NuGet package versions
belong to their dependencies and do not define the application release.

## Choosing the next version

Starting from the latest stable release:

- **Patch**: backward-compatible bug fixes, security fixes,
  reliability improvements, and documentation or CI changes that do not alter
  supported behavior.
- **Minor**: backward-compatible user-facing functionality or
  capabilities.
- **Major**: incompatible API, data, authentication, or user-facing
  behavior changes.

For `0.y.z` releases, the public API is not considered stable; breaking changes
may require a minor-version increment. Use a pre-release suffix such as
`v1.1.0-rc.1` for release candidates, and mark the corresponding GitHub Release
as a pre-release.

## Build-once release pipeline

CI and Release are separate workflows, but they do not duplicate validation or
build work. CI completion does not publish a production release by itself; it
prepares the tested artifacts and images. The annotated tag is the explicit
version and deployment decision, which avoids auto-selecting a SemVer increment
on every merge.

1. A merge to `main` starts **CI**. CI runs the full validation suite, builds
   the production frontend with `VITE_API_BASE` derived from the
   `RAILWAY_API_URL` repository variable, builds Storybook, publishes API and
   frontend images tagged `sha-<commit>`, scans those published image digests,
   and uploads the `frontend-dist`, `storybook-static`, `backend-publish`, and
   `release-metadata` artifacts.
2. Artifacts from main CI runs are retained for 30 days. Create the release tag
   while the matching CI artifacts are available.
3. Pushing an annotated `vX.Y.Z` tag starts **Release**. Release does not run
   validation or rebuild either image. It finds the successful `CI` push run
   for the tagged commit, waiting if CI is still running, and downloads that
   run's artifacts.
4. Release promotes the exact CI image digests to `vX.Y.Z` and, for stable
   releases, `latest`. It deploys the frontend and Storybook to Netlify and,
   for stable releases, redeploys the API to Railway from public GHCR
   `latest`. Finally it creates the GitHub Release with categorized notes.
5. If no successful CI push run exists for the tagged commit, or the CI
   artifacts have expired, Release fails instead of rebuilding. Fix CI and
   re-run Release, or tag a new verified commit; do not move or reuse a
   published tag.

## Release checklist

1. Merge the change to `main` and wait for the CI run for that commit to pass.
   CI publishes the `sha-<commit>` images and release metadata used by the
   release.
2. Select the increment using the rules above.
3. Label merged pull requests with the best matching release category:
   `breaking-change`, `enhancement`, `bug`, `documentation`, or `dependencies`.
   Use clear, user-facing PR titles because they appear in generated notes.
4. Create and push an annotated `vMAJOR.MINOR.PATCH` tag on the verified
   `main` commit. If the tag is pushed while CI is still running, Release waits
   for the matching run. Do not reuse or move a published tag.
5. Confirm the GitHub Release points to the intended commit and is marked
   stable or pre-release as appropriate. Pre-releases publish only the
   versioned image tag; they do not move `latest` or redeploy the Railway API.
   The Netlify frontend and Storybook deployment is part of the release
   workflow for both stable and pre-release tags.

Example:

```bash
git switch main
git pull --ff-only
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

Replace `X.Y.Z` with the next version selected using the policy above.

## Configuration

The release workflow requires these repository Actions secrets:

- `NETLIFY_AUTH_TOKEN` - deploys the production frontend and Storybook sites.
- `RAILWAY_TOKEN` - project token used to redeploy the API service.

These repository Actions variables are required:

- `NETLIFY_SITE_ID`
- `NETLIFY_STORYBOOK_SITE_ID`
- `RAILWAY_API_URL` - API origin, without an `/api` suffix. CI bakes
  `<origin>/api` into the production frontend.
- `RAILWAY_SERVICE` - Railway service name, currently `Rental-Management`.

The Railway project and environment come from the project token's scope. GHCR
publishing uses the workflow's built-in `GITHUB_TOKEN` with `packages: write`;
the API image must remain public for Railway to pull it without registry
credentials. See [RAILWAY.md](RAILWAY.md) for Railway setup, GHCR visibility,
and free-plan limits.

## Rolling back

Each `vX.Y.Z` release tag, including pre-release tags, is an immutable image
reference in GHCR. `latest` follows the newest stable release. To return the API
to a previous release, promote the previous digest back to `latest` and run
**Deploy API**, or switch the Railway service source to the previous version
tag. If the previous digest is not recorded, inspect the previous `vX.Y.Z` image
in GHCR and use its digest.

Pull-request previews are separate from release deployments. They use the
`NETLIFY_PREVIEW_SITE_ID` and `NETLIFY_STORYBOOK_PREVIEW_SITE_ID` repository
variables and never target the production site IDs. See
[PREVIEWS.md](PREVIEWS.md) for setup, security, and cleanup.

GitHub generates the release notes using `.github/release.yml`, grouping merged
pull requests by labels and excluding duplicate, invalid, and wontfix items.
Uncategorized pull requests appear under “Other Changes.”
