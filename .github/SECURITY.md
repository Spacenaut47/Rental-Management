# Security Policy

## Supported versions

Security fixes are applied to the latest released version.

| Version        | Supported |
| -------------- | --------- |
| 1.1.x          | Yes       |
| Older releases | No        |

## Reporting a vulnerability

Use GitHub's private vulnerability reporting on this repository. Include the affected component, reproduction steps, impact, and any suggested fix.

Do not open a public issue for an unpatched vulnerability. Reports are acknowledged as soon as practical, and fixes are released with a version tag once verified.

## Production configuration

Before deploying:

- Replace the development JWT signing key with a unique high-entropy value.
- Replace the development seed administrator password.
- Restrict `Cors:AllowedOrigins` to trusted frontend origins.
- Enforce HTTPS and secure cookie/transport settings at the hosting layer.
- Store configuration and secrets outside the repository. For Compose, keep the
  local `.env` file private and never commit real values.
- Restrict filesystem access to the SQLite database and its Compose volume; keep
  encrypted backups and test restores.
- Keep the API private behind the frontend proxy unless a separate deployment
  explicitly requires public API access.
- Review audit logs and retained access records regularly.

## Development defaults

The development administrator (`admin` / `Admin@12345`) exists only for local setup. Never use it in a shared or production environment.

## Dependencies

Dependabot monitors npm, NuGet, GitHub Actions, and Docker image dependencies.
CodeQL analyzes the source, and CI scans container images for unfixed critical
vulnerabilities. Review dependency advisories and the CI results before release;
do not bypass failed security checks without documenting the risk.
