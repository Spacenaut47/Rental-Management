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

## Lease agreements and digital signing

Agreements are **generated in the application** from built-in templates and the
existing lease data — there is no document/template upload and no external
document-storage or e-signature service.

- Staff (`Manager`/`Admin`) generate a draft from a lease under **Documents**.
  The snapshot (property, unit, tenant, rent, deposit, dates, due day, terms)
  is captured at generation; only the snapshot fields are editable, and only
  while the agreement is a draft. The lease record itself is never modified.
- **Issue** records the manager's typed signature and starts a signing window
  (`Agreements:SigningWindowDays`, default 30). Pending agreements past the
  window become `Expired` and can no longer be signed.
- Tenants review and sign in their portal: typed full name plus an explicit
  consent checkbox. The signer identity, timestamps, consent text, document
  version, and SHA-256 of the final PDF are recorded. Once `Signed`, the
  content is immutable (further edits/re-signing are rejected); voiding is a
  lifecycle transition that leaves the bytes untouched.
- Statuses: `Draft`, `PendingSignature`, `Signed`, `Expired`, `Void`.
  Renewal generates a new draft (next version) from the lease, preserving all
  previous agreements and their history; only `Signed` or `Expired` agreements
  can be renewed (custom terms are inherited unless replacement terms are
  supplied). Portal payments, maintenance, and agreements are paged
  (`PagedResult`, default page size 20, maximum 200).
- PDFs are stored as blobs in the SQLite database alongside their SHA-256
  hash, so they share the existing backup/volume story and need no extra
  infrastructure. Access is enforced by the API: staff endpoints require
  `StaffAndUp` (mutations `ManagerAndUp`), tenant endpoints resolve ownership
  from the authenticated account and return 404 for other tenants' documents.
- Electronic signing here records identity/consent/timestamps for operational
  workflow purposes; it does **not** by itself claim legal enforceability —
  obtain legal verification before relying on signed agreements as binding
  contracts in your jurisdiction.

Endpoints: `GET/POST /api/documents`, `GET /api/documents/{id}`,
`PUT /api/documents/{id}` (draft only), `POST /api/documents/{id}/issue`,
`POST /api/documents/{id}/void`, `POST /api/documents/{id}/renew`,
`GET /api/documents/{id}/pdf`, and tenant-scoped
`GET /api/tenant-portal/agreements[/{id}[/pdf]]`,
`POST /api/tenant-portal/agreements/{id}/sign`.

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

| Area         | Tenant endpoints                                                                                      | Staff equivalents                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Profile      | `GET/PUT /api/tenant-portal/profile`                                                                  | `GET/PUT /api/tenants/{id}`                                                                       |
| Leases       | `GET /api/tenant-portal/leases`                                                                       | `GET /api/leases`                                                                                 |
| Payments     | `GET /api/tenant-portal/payments` (paged)                                                             | `GET /api/payments`                                                                               |
| Accrued rent | `GET /api/tenant-portal/rent-summary`                                                                 | Not exposed as a tenant balance                                                                   |
| Maintenance  | `GET/POST /api/tenant-portal/maintenance` (paged)                                                     | `GET/POST/PUT/DELETE /api/maintenance`                                                            |
| Agreements   | `GET /api/tenant-portal/agreements` (paged), `GET .../{id}`, `GET .../{id}/pdf`, `POST .../{id}/sign` | `GET/POST/PUT /api/documents`, `POST .../issue`, `POST .../void`, `POST .../renew`, `GET .../pdf` |

Tenant maintenance creation derives the tenant from the account and validates
that the unit belongs to one of the tenant's currently active leases. Tenant
priority defaults to medium; status is managed by staff.

## Migration and rollout

The feature ships with EF Core migrations:

1. `TenantAccountsAndInvitations` adds the nullable `Tenant.UserId` link,
   uniqueness indexes, and the `TenantInvitations` table.
2. `AccountRecoveryTokens` adds the `PasswordResetTokens` table and indexes.
3. `UseArgon2IdPasswordHashes` upgrades password storage to Argon2id.
4. `HardenSessionsAndLeaseTermination` adds session/security-stamp and
   lease-termination support.
5. `AddQueryIndexes` adds the dashboard/payment/lease/maintenance/audit query
   indexes (replacing redundant single-column FK indexes with composites).
6. `AddLeaseAgreements` adds the `LeaseAgreements` table (snapshot terms,
   PDF blob + hash, signature lifecycle fields) and its indexes.
7. `HardenIndexesAndConstraints` hardens database indexes and constraints.
8. `AddMaintenanceAttachments` adds the `MaintenanceAttachments` table for
   maintenance request attachments.
9. `AddRefreshTokens` adds the `RefreshTokens` table for refresh-token
   persistence and rotation.
10. `Phase2DomainCoreLedgerAndTenancy` adds multi-tenant leases (`LeaseTenants`),
    rent invoices (`RentInvoices`), payment allocations (`PaymentAllocations`),
    and idempotency records (`IdempotencyRecords`).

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
dotnet build backend/rental-management.slnx --configuration Release
cd frontend && pnpm run build
```

The automated suites cover invitation acceptance, replay, resend, revocation,
and duplicate-creation conflicts (including concurrent creates), disabled
public registration, cross-tenant access, forged IDs, recovery enumeration
and replay, agreement generation/signing/expiry/renewal lifecycle rules,
maintenance eligibility, rent accrual boundaries, tenant/staff navigation,
and paged portal histories.
