# Accessibility

The goal is for the Rental Management UI to meet WCAG 2.1 AA for all core workflows.

## Standards

- Keyboard access for navigation, dialogs, command palette, filters, tables, and bulk actions.
- Visible focus styles and logical focus order after route or dialog changes.
- Accessible names that include the visible label text.
- Sufficient color contrast for all visible text and status indicators.
- Semantic landmarks, headings, lists, form labels, and live regions for toasts and errors.

## Automated checks

```bash
cd frontend
npx playwright test tests/accessibility.spec.ts
npm run test:visual
npm run build:storybook
```

The accessibility specs use axe-core with `wcag2a`, `wcag2aa`, `wcag21a`, and `wcag21aa` tags on the login page, dashboard, properties page, and command palette. They fail on serious or critical violations; this automated check supplements, but does not replace, manual review. Visual regression snapshots are checked separately. Storybook includes the accessibility addon for component-level review.

## Manual review

Before release:

- Traverse each primary page with only the keyboard.
- Open, operate, and dismiss every dialog.
- Verify search, filters, pagination, selection, and exports with a screen reader.
- Confirm that toast messages are announced and that errors are associated with their fields.
- Check zoom at 200% and narrow viewports.

Release checks and tagging are documented in [VERSIONING.md](VERSIONING.md).

## Reporting issues

Open an issue describing the affected page, the expected behavior, the actual behavior, and any screen reader or browser details. For security-related reports, use private vulnerability reporting instead of a public issue.
