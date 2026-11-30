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
3. Review the security and accessibility checklists and summarize user-visible
   changes, fixes, and operational changes in the GitHub Release notes.
4. Create an annotated `vMAJOR.MINOR.PATCH` tag on the verified commit and
   publish a matching GitHub Release. Do not reuse or move a published tag.
5. Confirm the published release points to the intended commit and is marked
   stable or pre-release as appropriate.

## v1.0.1 patch scope

The `v1.0.1` patch release contains no intended breaking changes. Its release
notes cover:

- Dashboard panel spacing and clear messaging when revenue has no previous
  period for comparison.
- CI reliability, explicit workflow lint targets, safer handling of temporary
  test credentials, and the refreshed Linux login screenshot.
- Updated project, contribution, accessibility, and security guidance.
