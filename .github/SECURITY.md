# Security Policy

## Supported versions

Security fixes are applied to the latest released version.

| Version        | Supported |
| -------------- | --------- |
| 3.3.x          | Yes       |
| Older releases | No        |

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on this repository. Include the affected component, reproduction steps, impact, and any suggested fix.

Do not open a public issue for an unpatched vulnerability. Reports are acknowledged as soon as practical, and fixes are released with a version tag once verified.

## Production configuration

Before deploying:

- Replace the development JWT signing key with a unique high-entropy value.
- Replace the development seed administrator password.
- Public registration is disabled by design; tenant accounts are created only
  through single-use, time-limited staff invitations. Set `Email:PortalBaseUrl`
  to the public HTTPS frontend URL and configure SMTP (including credentials)
  through environment variables or a secret store.
- Treat invitation and password-reset links and tokens as bearer secrets:
  deliver them over HTTPS only, and never log, commit, or share them in tickets
  or chat.
- Restrict `Cors:AllowedOrigins` to trusted frontend origins.
- Enforce HTTPS and secure cookie/transport settings at the hosting layer.
- Passwords use versioned Argon2id hashes. Existing PBKDF2 hashes are upgraded
  and cleared on successful login; the schema migration is forward-only after
  accounts begin upgrading. Back up the database before deploying and use a
  forward fix rather than rolling back after password upgrades have occurred.
- Store configuration and secrets outside the repository. For Compose, keep the
  local `.env` file private and never commit real values.
- Restrict filesystem access to the rental and logging SQLite databases and
  their Compose volumes; keep encrypted backups and test restores. Note that
  generated lease-agreement PDFs are stored in the business database, so they
  share its access controls and backup requirements.
- Electronic agreement signing records signer identity, consent, and
  timestamps for operational workflow purposes; it does not by itself
  establish legal enforceability. Obtain legal verification before relying on
  signed agreements as binding contracts (see
  [`docs/tenant-portal.md`](../docs/tenant-portal.md)).
- The anonymous `POST /api/client-logs` endpoint accepts bounded, rate-limited
  browser log batches so errors can be reported before login. Treat client
  messages as untrusted; common credential patterns are redacted server-side,
  but frontend logs must never deliberately include passwords, tokens,
  authorization headers, payment details, or unnecessary personal data.
- Keep operational logs privacy-safe: do not log passwords, access tokens,
  authorization headers, payment details, request bodies, query strings, or
  unnecessary tenant personal information. Prefer route templates and
  request/trace identifiers over raw request data.
- The release workflow publishes the API image to GHCR and redeploys the
  production Railway API on stable releases. Netlify hosts the static frontend
  build using same-origin `/api` proxied via `dist/_redirects` (keeping
  authentication cookies first-party). When self-hosting cross-origin, keep
  `Cors:AllowedOrigins` and `VITE_API_BASE` aligned.
- Pull-request previews deploy only same-repository frontend
  builds to a dedicated Netlify preview site. Fork pull requests are skipped and
  never receive the Netlify token. Preview URLs are public; do not include
  secrets, production data, or personal information in preview builds. Use a
  Netlify token that can access only the preview sites where possible, and
  never point the preview variables at the production site IDs. See
  [PREVIEWS.md](PREVIEWS.md).
- Review audit logs and retained access records regularly.

## Development defaults

Local development uses seeded test data. Keep its credentials out of
documentation and never reuse development credentials in a shared or
production environment.

## Dependencies

Dependabot monitors pnpm (npm ecosystem), NuGet, GitHub Actions, and Docker image dependencies.
Dependency review blocks high-severity dependency changes on pull requests.
CodeQL analyzes the source, and CI scans container images for fixed critical
vulnerabilities before pushing to GHCR. Review dependency advisories and the CI results before release;
do not bypass failed security checks without documenting the risk.
