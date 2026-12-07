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

## Release checklist

1. Start from an up-to-date `main` branch and select the increment using the
   rules above.
2. Ensure GitHub Actions passes the backend tests, frontend
   format/lint/build/unit/coverage checks, API drift check, Playwright checks,
   Compose smoke test, and image scans. Playwright runs in Actions; do not run
   it locally.
3. Label merged pull requests with the best matching release category:
   `breaking-change`, `enhancement`, `bug`, `documentation`, or `dependencies`.
   Use clear, user-facing PR titles because they appear in generated notes.
4. Create and push an annotated `vMAJOR.MINOR.PATCH` tag on the verified
   `main` commit. The Release workflow reruns validation, checks the tag and
   branch, deploys the frontend and Storybook to separate Netlify sites,
   publishes the API and frontend images to GHCR, deploys the API to Railway
   from the API image digest built in this run, and creates the GitHub Release
   with categorized notes. Do not reuse or move a published tag.
5. Confirm the published release points to the intended commit and is marked
   stable or pre-release as appropriate. For a release candidate, use a
   SemVer suffix such as `v1.1.0-rc.1`; the workflow marks it as a pre-release.

The workflow requires the `NETLIFY_AUTH_TOKEN` and `RAILWAY_TOKEN` repository
Actions secrets plus the `NETLIFY_SITE_ID`, `NETLIFY_STORYBOOK_SITE_ID`, and
`RAILWAY_SERVICE` repository Actions variables. The Railway project and
environment come from the project token's scope. `RAILWAY_API_URL` is optional
but must be set for the production frontend to call the Railway API. It deploys the frontend and Storybook to their respective
Netlify sites, publishes the API and frontend Docker images to GitHub Container
Registry (`ghcr.io/spacenaut47/rental-management-api` and
`ghcr.io/spacenaut47/rental-management-frontend`), and deploys the API to
Railway from the public API image digest. Stable tags also receive a `latest`
image tag; pre-releases do not. GHCR publishing uses the workflow's built-in
`GITHUB_TOKEN`. See [RAILWAY.md](RAILWAY.md) for Railway service setup,
GHCR visibility, and free-plan limits.

Pull-request previews are separate from release deployments. They use the
`NETLIFY_PREVIEW_SITE_ID` and `NETLIFY_STORYBOOK_PREVIEW_SITE_ID` repository
variables and never target the production site IDs. See
[PREVIEWS.md](PREVIEWS.md) for setup, security, and cleanup.

Example:

```bash
git switch main
git pull --ff-only
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

Replace `X.Y.Z` with the next version selected using the policy above.

GitHub generates the release notes using `.github/release.yml`, grouping merged
pull requests by labels and excluding duplicate, invalid, and wontfix items.
Uncategorized pull requests appear under “Other Changes.”
