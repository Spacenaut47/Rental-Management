# Versioning and releases

The project uses [Semantic Versioning 2.0.0](https://semver.org/) for stable
application releases. The `vMAJOR.MINOR.PATCH` Git tag and matching GitHub
Release are the authoritative project version; npm and NuGet package versions
belong to their dependencies and do not define the application release.

## Choosing the next version

Starting from the latest stable release:

- **Patch** (`1.0.1`): backward-compatible bug fixes, security fixes,
  reliability improvements, and documentation or CI changes that do not alter
  supported behavior.
- **Minor** (`1.1.0`): backward-compatible user-facing functionality or
  capabilities.
- **Major** (`2.0.0`): incompatible API, data, authentication, or user-facing
  behavior changes.

For `0.y.z` releases, the public API is not considered stable; breaking changes
may require a minor-version increment. Use a pre-release suffix such as
`v1.1.0-rc.1` for release candidates, and mark the corresponding GitHub Release
as a pre-release.

## Release checklist

1. Start from an up-to-date `main` branch and select the increment using the
   rules above.
2. Ensure the backend tests, frontend format/lint/build/unit/coverage checks,
   API drift check, Playwright checks, Compose smoke test, and image scans pass.
3. Label merged pull requests with the best matching release category:
   `breaking-change`, `enhancement`, `bug`, `documentation`, or `dependencies`.
   Use clear, user-facing PR titles because they appear in generated notes.
4. Create and push an annotated `vMAJOR.MINOR.PATCH` tag on the verified
   `main` commit. The Release workflow reruns validation, checks the tag and
   branch, deploys the frontend to Netlify, publishes the API and frontend
   images to GHCR, and creates the GitHub Release with categorized notes. Do
   not reuse or move a published tag.
5. Confirm the published release points to the intended commit and is marked
   stable or pre-release as appropriate. For a release candidate, use a
   SemVer suffix such as `v1.1.0-rc.1`; the workflow marks it as a pre-release.

The workflow requires the `NETLIFY_AUTH_TOKEN` repository Actions secret and
the `NETLIFY_SITE_ID` repository Actions variable. It deploys the frontend to
Netlify and publishes the API and frontend Docker images to GitHub Container
Registry (`ghcr.io/spacenaut47/rental-management-api` and
`ghcr.io/spacenaut47/rental-management-frontend`). Stable tags also receive a
`latest` image tag; pre-releases do not. GHCR publishing uses the workflow's
built-in `GITHUB_TOKEN`. The API image is published, not deployed to a running
backend host.

Example:

```bash
git switch main
git pull --ff-only
git tag -a v1.0.1 -m "v1.0.1"
git push origin v1.0.1
```

GitHub generates the release notes using `.github/release.yml`, grouping merged
pull requests by labels and excluding duplicate, invalid, and wontfix items.
Uncategorized pull requests appear under “Other Changes.”

## v1.0.1 patch scope

The `v1.0.1` patch release contains no intended breaking changes. Its release
notes cover:

- Dashboard panel spacing and clear messaging when revenue has no previous
  period for comparison.
- CI reliability, explicit workflow lint targets, safer handling of temporary
  test credentials, and the refreshed Linux login screenshot.
- Updated project, contribution, accessibility, and security guidance.
