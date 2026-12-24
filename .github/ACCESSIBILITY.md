# Accessibility

The goal is for the Rental Management UI to meet WCAG 2.1 AA for all core workflows.

## Standards

- Keyboard access for navigation, dialogs, command palette, filters, tables, and bulk actions.
- Visible focus styles and logical focus order after route or dialog changes.
- Accessible names that include the visible label text.
- Sufficient color contrast for all visible text and status indicators.
- Semantic landmarks, headings, lists, form labels, and live regions for toasts and errors.

## Automated checks

GitHub Actions runs the Playwright accessibility and visual checks for pull
requests. Do not run Playwright locally; use the PR check results and uploaded
artifacts.

The axe-core specs use `wcag2a`, `wcag2aa`, `wcag21a`, and `wcag21aa` tags. They
cover:

- the login page, password-recovery pages, `/overview`, and dashboard;
- staff pages for properties, tenants, units, leases, payments, maintenance,
  invitations, documents, and audit, plus the 360° detail hubs (`/properties/:id`,
  `/tenants/:id`, `/leases/:id`);
- the tenant portal with a linked lease and payment, plus its empty state;
- open slide-over create/edit drawers (`FormSheet`), contextual quick-create
  drawers, delete confirmation alert dialogs (`role="alertdialog"`), a
  create-lease form with a server validation error, and a tenant-list API error
  state;
- a filtered command palette.

The scans fail on serious or critical violations. Moderate and minor findings
are printed in the test output for separate review but are not part of the
assertion yet. Focused keyboard checks assert that dialogs/drawers move focus
to their first field, that Escape dismisses them and restores focus to the
invoking control, and that the command palette supports focus, arrow-key
selection, Enter, and Escape.

This is a limited automated sample, not proof that every page, state, or
workflow is accessible. Visual snapshots are checked separately.

## Manual review

Before release, manually review representative core workflows:

- Traverse each primary page with only the keyboard.
- Open, operate, and dismiss every dialog.
- Verify search, filters, pagination, selection, and exports with a screen reader.
- Confirm that toast messages are announced and that errors are associated with their fields.
- Check zoom at 200% and narrow viewports.

Release checks and tagging are documented in [VERSIONING.md](VERSIONING.md).

## Reporting issues

Open an issue describing the affected page, the expected behavior, the actual behavior, and any screen reader or browser details. For security-related reports, use private vulnerability reporting instead of a public issue.
