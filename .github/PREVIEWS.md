# Pull-request previews

The Preview workflow builds the frontend and Storybook for same-repository pull
requests and deploys them to dedicated Netlify preview sites. It posts one
sticky comment on the pull request with both URLs and updates that comment on
each preview run.

## What is deployed

| Surface   | Source                      | Preview URL pattern                                 |
| --------- | --------------------------- | --------------------------------------------------- |
| Frontend  | `frontend/dist`             | `https://pr-<number>--<frontend-site>.netlify.app`  |
| Storybook | `frontend/storybook-static` | `https://pr-<number>--<storybook-site>.netlify.app` |

The frontend preview is a static build using the default same-origin `/api`
base, and the preview sites do not proxy `/api` to the Railway API. API-backed
flows such as sign-in and data management are therefore unavailable in the
preview. Use the Storybook preview for component review and interaction checks.
The workflow verifies both preview URLs return a successful HTTP response before
it updates the pull-request comment.

Both preview sites use the root `netlify.toml`, so its SPA fallback, cache
headers, and baseline security headers apply to previews as well. A full
resource-loading CSP and cross-origin frame blocking remain Docker-only because
Storybook needs inline scripts and same-origin framing. The shared configuration
still blocks external framing.

## Triggers and scope

- Same-repository pull requests targeting `main` that change `frontend/**`,
  `netlify.toml`, `.github/actions/deploy-netlify/**`, or
  `.github/workflows/preview.yml`.
- Maintainers can run the Preview workflow manually with a pull request number
  when a fresh preview is needed.
- Fork pull requests are skipped. They do not receive repository secrets.
- The preview check is not required; a Netlify outage or missing preview
  configuration does not block merging.
- Each preview run replaces the previous previews for that pull request. The
  workflow uses the `pr-<number>` Netlify deploy alias.

## Configuration

Create two Netlify sites that are separate from the production sites. They do
not need a Git connection; the workflow deploys static output with the Netlify
CLI.

Add these repository Actions variables:

- `NETLIFY_PREVIEW_SITE_ID` — frontend preview site ID.
- `NETLIFY_STORYBOOK_PREVIEW_SITE_ID` — Storybook preview site ID.

Netlify personal access tokens inherit access to every team the account can
access, so a preview token is only isolated when it belongs to a separate
Netlify account that can access only the preview sites. Add that token as
`NETLIFY_PREVIEW_AUTH_TOKEN`. If it is not set, the workflow falls back to the
existing `NETLIFY_AUTH_TOKEN`. Never point the preview variables at
`NETLIFY_SITE_ID` or `NETLIFY_STORYBOOK_SITE_ID`; release deployments own those
production sites.

If either preview variable is missing, the Preview workflow records a notice
and skips the deployment instead of failing the pull request.

## Security

- The workflow uses the `pull_request` event, not `pull_request_target`.
- It runs only when the pull request head repository is this repository, so
  forked pull requests cannot access the Netlify token.
- The workflow grants `contents: read` and adds `pull-requests: write` only to
  the deploy job so it can update the pull-request comment.
- The Netlify token is exposed only to the deploy steps, not to the dependency
  install or build steps.
- Preview sites are public by default. Treat preview URLs as public and do not
  include secrets, production data, or personal information in preview builds.
- Same-repository pull requests are trusted code because they can change build
  scripts and workflow files. Branch protection and review remain the control
  for that trust.

## Cleanup and retention

- Netlify serves the most recent deploy for the `pr-<number>` alias, so each
  preview run replaces the preview content at the same URL.
- When a pull request closes, the Preview cleanup workflow deletes all deploys
  with that alias from both preview sites, paging through results as needed.
  Cleanup is best-effort; a failed cleanup does not fail the closed pull
  request.
- Netlify may retain deploy history according to the site's plan. If cleanup
  fails, remove the remaining `pr-<number>` deploys from the Netlify dashboard
  or with the Netlify API.
