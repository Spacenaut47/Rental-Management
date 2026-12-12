# Tenant portal operations and security

This document covers the tenant account lifecycle, email delivery, account
recovery, accrued-rent rules, and rollout for the tenant self-service portal.
It contains no credentials; all secrets are supplied through configuration or a
secret store.

## Security model

- A staff-managed `Tenant` record can be linked to exactly one `User` account.
  The link (`Tenant.UserId`) is optional and unique in both directions.
- The link is created only when a tenant accepts a valid invitation. Existing
  tenant records and user accounts are never matched automatically by email.
- Tenant endpoints resolve the tenant from the authenticated account on the
  server. They never accept a tenant ID from the route, query string, or body as
  an ownership selector.
- Public registration is disabled. `POST /api/auth/register` always returns
  `403` and cannot create unlinked tenant accounts.
- Staff endpoints keep their existing policies (`StaffAndUp`, `ManagerAndUp`,
  `AdminOnly`). Tenant accounts cannot call them, and staff accounts cannot call
  tenant portal endpoints.

## Invitation lifecycle

Staff with the `Manager` or `Admin` role can manage invitations from
**Tenant access → Invitations** or through the API.

| Operation | Endpoint                                            | Notes                                                                                                                |
| --------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| List      | `GET /api/tenant-invitations?page=1&pageSize=20`    | Optional `tenantId` filter.                                                                                          |
| Create    | `POST /api/tenant-invitations` `{ "tenantId": 42 }` | Rejected with `409` when a pending, unexpired invitation already exists for the tenant's email (use Resend instead). |
| Resend    | `POST /api/tenant-invitations/{id}/resend`          | Creates a new token and revokes the previous one.                                                                    |
| Revoke    | `POST /api/tenant-invitations/{id}/revoke`          | Accepted invitations cannot be revoked.                                                                              |
| Validate  | `GET /api/tenant-invitations/validate?token=...`    | Anonymous, rate limited.                                                                                             |
| Accept    | `POST /api/tenant-invitations/accept`               | Anonymous, rate limited; creates the account and link.                                                               |

Invitation properties:

- Token is 32 cryptographically random bytes, encoded for the URL.
- Only the SHA-256 hash is stored; the raw token is returned once to the
  inviting staff member and included in the email.
- Default lifetime is 168 hours. Override with
  `TenantInvitations__LifetimeHours`.
- Tokens are single-use. Acceptance, resend, and revoke invalidate the previous
  token.
- Acceptance requires a username (3-50 characters) and a password with at
  least 8 characters, including uppercase, lowercase, a digit, and a special
  character.
- The API returns `token` and `acceptUrl` from create/resend so staff can hand
  deliver the link when email is not configured. Treat that response as a
  secret; do not paste it into tickets or chat.

Invitation acceptance URL:

```text
{Email:PortalBaseUrl}/accept-invitation?token={token}
```

## Email configuration

Email delivery goes through `IEmailSender`.

- When `Email:Smtp:Host` is empty, `LoggingEmailSender` is used. It logs only the
  recipient and subject, never the message body, so tokens do not appear in
  logs. Invitation links must then be delivered manually; password recovery
  requires configured email delivery.
- When a host is configured, `SmtpEmailSender` sends plain-text messages.

Configuration keys:

| Key                    | Purpose                                                       |
| ---------------------- | ------------------------------------------------------------- |
| `Email:PortalBaseUrl`  | Public frontend URL used to build invitation and reset links. |
| `Email:Smtp:Host`      | SMTP host. Leave empty to disable delivery.                   |
| `Email:Smtp:Port`      | SMTP port, default `587`.                                     |
| `Email:Smtp:EnableSsl` | TLS toggle, default `true`.                                   |
| `Email:Smtp:From`      | Envelope/from address.                                        |
| `Email:Smtp:Username`  | Optional SMTP username.                                       |
| `Email:Smtp:Password`  | SMTP password, supplied only through a secret store.          |

- End-to-end tests set `Email:TestSinkDirectory` (Development only). The
  backend then writes each outbound message, including its single-use link, to
  a local JSON file instead of logging it, so Playwright can follow real
  invitation and password-reset links. Configuring the sink outside
  Development fails startup; production deployments must not set it.

Use environment variables or the hosting secret store in deployed
environments, for example:

```bash
Email__PortalBaseUrl=https://portal.example.com
Email__Smtp__Host=smtp.example.com
Email__Smtp__Port=587
Email__Smtp__EnableSsl=true
Email__Smtp__From=no-reply@example.com
Email__Smtp__Username=no-reply@example.com
Email__Smtp__Password=<from secret store>
```

Never commit real SMTP credentials, JWT keys, or seeded passwords. The
repository `appsettings.json` contains only development placeholders and no
real credentials.

## Account recovery

Recovery works for tenant and staff accounts and does not disclose whether an
identifier exists.

1. The user selects **Forgot password?** on the sign-in page and submits a
   username or email.
2. `POST /api/auth/forgot-password` returns `202 Accepted` with the same message
   for valid requests, whether or not an account matched.
3. If an account matched, any previous unused reset token is revoked and a new
   single-use token is generated. Only its SHA-256 hash is stored.
4. The reset link is emailed:
   `{Email:PortalBaseUrl}/reset-password?token={token}`.
5. `POST /api/auth/reset-password` validates the token, password policy, and
   expiry, updates the password hash, marks the token used, and revokes any
   other active tokens for that user.
6. Successful resets are audited. Invalid, expired, revoked, replayed, or
   already-used tokens return a generic `400` without account details.

Configuration:

| Key                               | Purpose                             |
| --------------------------------- | ----------------------------------- |
| `AccountRecovery:LifetimeMinutes` | Reset-token lifetime, default `60`. |

Both recovery endpoints use the same rate limit partition as login
(`RateLimiting:LoginPermitsPerMinute`). Recovery sends to the linked account
email, not the tenant record email. If delivery fails, confirm that account
address and the delivery configuration, then have the user request a new link.
Do not ask users to share tokens or passwords.

## Accrued rent rules

The tenant portal reports a deterministic accrual from lease and payment
records. Tenant users cannot create or modify financial records.

- **Time zone:** all calculations use UTC calendar dates. Stored timestamps are
  normalized to their UTC date; local time zones do not shift charges.
- **Charge timing:** rent is charged for each calendar month overlapped by the
  lease. For a full month the due date is the 1st. For the first month of a lease
  that starts after the 1st, the due date is the lease start date.
- **As-of boundary:** a charge is included when its due date is on or before the
  current UTC date. Future charges are excluded from the balance.
- **Partial months:** the first and last months are prorated by occupied
  calendar days divided by the number of days in that month. Results are rounded
  to two decimals, away from zero.
- **Lease end:** the lease end date is exclusive, matching the rest of the
  application. A lease ending on the 15th does not charge the 16th.
- **Payment allocation:** payments dated on or before the as-of date are applied
  oldest unpaid charge first, then by payment date and ID. Future-dated payments
  are ignored until their date is reached.
- **Overpayments:** any amount left after all accrued charges are paid is shown
  as a credit balance. It is not treated as a negative balance due.
- **Legacy or invalid data:** leases with missing/invalid dates or negative
  monthly rent are marked incomplete with a reason instead of showing a guessed
  balance. Historical records are never rewritten.

Example: a lease starting 16 January at 3,100/month accrues 1,600 for January
(16/31 days), 3,100 for February, and so on, rounded to two decimals.

## Authorization surface

| Area         | Tenant endpoints                          | Staff equivalents                      |
| ------------ | ----------------------------------------- | -------------------------------------- |
| Profile      | `GET/PUT /api/tenant-portal/profile`      | `GET/PUT /api/tenants/{id}`            |
| Leases       | `GET /api/tenant-portal/leases`           | `GET /api/leases`                      |
| Payments     | `GET /api/tenant-portal/payments`         | `GET /api/payments`                    |
| Accrued rent | `GET /api/tenant-portal/rent-summary`     | Not exposed as a tenant balance        |
| Maintenance  | `GET/POST /api/tenant-portal/maintenance` | `GET/POST/PUT/DELETE /api/maintenance` |

Tenant maintenance creation derives the tenant from the account and validates
that the unit belongs to one of the tenant's currently active leases. Tenant
priority defaults to medium; status is managed by staff.

## Migration and rollout

The feature ships with EF Core migrations:

1. `TenantAccountsAndInvitations` adds the nullable `Tenant.UserId` link,
   uniqueness indexes, and the `TenantInvitations` table.
2. `AccountRecoveryTokens` adds the `PasswordResetTokens` table and indexes.

Startup applies migrations before seeding, so a normal deployment performs the
schema update. Before upgrading production:

1. Back up the database file or snapshot.
2. Confirm `Email:PortalBaseUrl` points at the public frontend.
3. Configure SMTP through the secret store, or plan to hand deliver invitation
   links while delivery is disabled.
4. Keep JWT and seed secrets out of source control.
5. Deploy the backend and frontend together so `/accept-invitation` and
   `/reset-password` are available when links are issued.

Existing tenant records remain unlinked and usable by staff. No account is
created or linked until an invitation is accepted. To roll back, restore the
previous application version and the database snapshot taken before migration;
dropping only the new tables would leave the nullable tenant link behind.

## Validation

Useful checks:

```bash
dotnet build backend/rental-management.sln --configuration Release
cd frontend && npm run build
```

The automated suites cover invitation acceptance, replay, resend, and
revocation, disabled public registration, cross-tenant access, forged IDs,
recovery enumeration and replay, maintenance eligibility, rent accrual
boundaries, and tenant/staff navigation.
