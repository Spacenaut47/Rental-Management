import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  Building2,
  Check,
  Command,
  FileText,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mail,
  MoonStar,
  Receipt,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import authBackdrop from "../assets/auth-industrial-bg.webp";
import { useAppSelector } from "../app/hooks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";

type ModuleItem = {
  id: string;
  index: string;
  label: string;
  title: string;
  summary: string;
  bullets: string[];
  icon: typeof LayoutDashboard;
  preview: ReactNode;
};

const HERO_METRICS = [
  { figure: "04", label: "RBAC Roles", detail: "Admin · Manager · Staff · Tenant" },
  { figure: "360°", label: "Portfolio Ledger", detail: "Properties · Units · Leases · Rent" },
  { figure: "AA", label: "WCAG 2.1 Verified", detail: "Keyboard-first · High contrast" },
  { figure: "100%", label: "Audit Coverage", detail: "Immutable admin event trail" },
];

const MODULES: ModuleItem[] = [
  {
    id: "dashboard",
    index: "01.1",
    label: "Dashboard & Ledger",
    title: "Real-time portfolio telemetry without spreadsheet sprawl.",
    summary:
      "Track rent collected vs. pending across 6-month and 12-month windows, monitor 30-day revenue velocity, and clear expiring leases or maintenance queues from a single bento overview.",
    bullets: [
      "Grouped 6M / 12M rent collection charts with instant timeframe switching",
      "Daily revenue velocity curve and portfolio occupancy breakdown",
      "SQL-bounded action queues surfacing urgent lease renewals and open tickets",
    ],
    icon: LayoutDashboard,
    preview: (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <p className="font-mono text-[11px] tracking-widest text-muted uppercase">
              Rent Collection · 6M
            </p>
            <p className="font-display text-2xl font-medium text-ink tabular-nums">$84,600</p>
          </div>
          <span className="status-badge status-active">96.4% collected</span>
        </div>
        <div className="grid grid-cols-6 items-end gap-2.5 pt-2" aria-hidden="true">
          {[
            { month: "Jul", collected: "h-16", pending: "h-5" },
            { month: "Aug", collected: "h-20", pending: "h-4" },
            { month: "Sep", collected: "h-24", pending: "h-6" },
            { month: "Oct", collected: "h-20", pending: "h-3" },
            { month: "Nov", collected: "h-28", pending: "h-4" },
            { month: "Dec", collected: "h-24", pending: "h-5" },
          ].map((bar) => (
            <div key={bar.month} className="flex flex-col items-center gap-1.5">
              <div className="flex h-32 items-end gap-1">
                <span className={`w-3 rounded-t bg-brand ${bar.collected}`} />
                <span className={`w-3 rounded-t bg-muted-soft/50 ${bar.pending}`} />
              </div>
              <span className="font-mono text-[10px] text-muted">{bar.month}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
          <div className="rounded-lg bg-surface-muted px-3 py-2">
            <p className="text-muted">Occupancy</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
              42 / 44 units
            </p>
          </div>
          <div className="rounded-lg bg-surface-muted px-3 py-2">
            <p className="text-muted">Action Queue</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
              3 renewals due
            </p>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: "portfolio",
    index: "01.2",
    label: "Properties & Units",
    title: "Structured building-to-unit hierarchy built for speed.",
    summary:
      "Search, sort, bulk-select, and edit properties or individual units in compact or comfortable table densities, with slide-over form drawers and one-click CSV exports.",
    bullets: [
      "Debounced instant search across address, city, state, and unit numbers",
      "Bulk selection toolbar with safe confirmation dialogs and CSV export",
      "Slide-over editor drawers that keep list context visible while editing",
    ],
    icon: Building2,
    preview: (
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <span className="font-mono text-[11px] tracking-widest text-muted uppercase">
            Active Portfolio · 18 Properties
          </span>
          <span className="rounded-md border border-line bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-ink-soft">
            Export CSV
          </span>
        </div>
        <div className="divide-y divide-line rounded-xl border border-line">
          {[
            {
              name: "Northgate Lofts · Unit 4B",
              meta: "2 br / 2 ba · 1,120 sqft",
              status: "Occupied",
            },
            {
              name: "Foundry Commons · Unit 2A",
              meta: "1 br / 1 ba · 740 sqft",
              status: "Occupied",
            },
            { name: "Mercer Row · Unit 1C", meta: "3 br / 2 ba · 1,480 sqft", status: "Vacant" },
          ].map((unit) => (
            <div key={unit.name} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{unit.name}</p>
                <p className="text-xs text-muted">{unit.meta}</p>
              </div>
              <span
                className={`status-badge ${
                  unit.status === "Occupied" ? "status-active" : "status-inactive"
                }`}
              >
                {unit.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "payments",
    index: "01.3",
    label: "Leases & Payments",
    title: "Every lease term and rent payment accounted for.",
    summary:
      "Connect tenants to units with structured lease terms, security deposits, and clear monthly rent schedules — keeping balances transparent for staff and tenants alike.",
    bullets: [
      "Full lease lifecycle tracking with automated expiring-lease alerts",
      "Payment status visibility across Paid, Pending, and Overdue records",
      "Clean CSV export of lease terms and payment ledgers for accounting",
    ],
    icon: Receipt,
    preview: (
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <span className="font-mono text-[11px] tracking-widest text-muted uppercase">
            Ledger Entries · Current Cycle
          </span>
          <span className="font-mono text-xs font-semibold text-ink tabular-nums">$14,850.00</span>
        </div>
        <div className="space-y-2">
          {[
            { ref: "LSE-2041 · Unit 4B", amount: "$2,450.00", state: "Paid", ok: true },
            { ref: "LSE-2038 · Unit 2A", amount: "$1,850.00", state: "Paid", ok: true },
            { ref: "LSE-2019 · Unit 6D", amount: "$2,100.00", state: "Pending", ok: false },
          ].map((row) => (
            <div
              key={row.ref}
              className="flex items-center justify-between rounded-lg border border-line bg-surface-muted/60 px-3.5 py-2.5"
            >
              <span className="font-mono text-xs text-ink-soft">{row.ref}</span>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                  {row.amount}
                </span>
                <span className={`status-badge ${row.ok ? "status-active" : "status-inactive"}`}>
                  {row.state}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "maintenance",
    index: "01.4",
    label: "Maintenance",
    title: "Structured ticket triage from intake to resolution.",
    summary:
      "Tenants submit requests directly from their portal; operations staff track every work order through Open, In Progress, Resolved, and Closed states with visual workflow analytics.",
    bullets: [
      "Four-stage maintenance workflow with live status breakdown charts",
      "Priority visibility tied directly to the affected property and unit",
      "Self-service tenant submission synced straight into the staff queue",
    ],
    icon: Wrench,
    preview: (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <span className="font-mono text-[11px] tracking-widest text-muted uppercase">
            Maintenance Workflow
          </span>
          <span className="font-mono text-xs text-muted">34 total tickets</span>
        </div>
        <div className="space-y-3">
          {[
            { label: "Open", count: 14, width: "w-4/5", color: "bg-brand" },
            { label: "In progress", count: 8, width: "w-1/2", color: "bg-[var(--chart-4)]" },
            { label: "Resolved", count: 7, width: "w-2/5", color: "bg-success" },
            { label: "Closed", count: 5, width: "w-1/4", color: "bg-muted-soft" },
          ].map((stage) => (
            <div key={stage.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink-soft">{stage.label}</span>
                <span className="font-mono text-muted tabular-nums">{stage.count}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div className={`h-full rounded-full ${stage.width} ${stage.color}`} />
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "governance",
    index: "01.5",
    label: "Tenant Portal & Audit",
    title: "Invite-only onboarding paired with full admin accountability.",
    summary:
      "Public signups stay disabled by default. Staff generate expiring invitation links for tenants, while every administrative write action is captured in a searchable audit log.",
    bullets: [
      "Tokenized invitation links onboard tenants straight into their isolated portal",
      "Dedicated document repository for leases, notices, and inspection files",
      "Admin-only immutable audit trail recording actor, action, and timestamp",
    ],
    icon: ShieldCheck,
    preview: (
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <span className="font-mono text-[11px] tracking-widest text-muted uppercase">
            Admin Audit Stream
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-success-dark">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Invite-only auth
          </span>
        </div>
        <div className="space-y-2 font-mono text-xs">
          {[
            { action: "INVITATION.ISSUED", actor: "manager@ops", detail: "Unit 4B tenant link" },
            { action: "LEASE.CREATED", actor: "admin@ops", detail: "12-month term #2041" },
            { action: "PAYMENT.RECORDED", actor: "staff@ops", detail: "$2,450.00 settled" },
          ].map((entry) => (
            <div
              key={entry.action}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted/60 px-3 py-2"
            >
              <span className="font-semibold text-ink">{entry.action}</span>
              <span className="text-muted">
                {entry.actor} · {entry.detail}
              </span>
            </div>
          ))}
        </div>
      </div>
    ),
  },
];

export default function OverviewPage() {
  const user = useAppSelector((s) => s.auth.user);
  const authenticated = Boolean(user);
  const workspacePath = user?.role === "Tenant" ? "/tenant" : "/";
  const workspaceLabel = user?.role === "Tenant" ? "Open My Portal" : "Open Dashboard";

  return (
    <div className={authenticated ? "w-full" : "w-full pt-14"}>
      {/* Hero Band */}
      <section className="relative overflow-hidden bg-zinc-950 text-white">
        <img
          src={authBackdrop}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-55 grayscale contrast-110 select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_85%)]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-linear-to-b from-zinc-950/75 via-zinc-950/65 to-zinc-950"
        />

        <div className="relative z-10 mx-auto max-w-6xl px-5 pt-16 pb-12 sm:px-8 sm:pt-24 sm:pb-16 lg:px-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-zinc-950/70 px-3.5 py-1 font-mono text-[11px] tracking-[0.18em] text-zinc-200 uppercase backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
            <span>Rental Operations Platform</span>
          </div>

          <h1 className="mt-6 max-w-4xl font-display text-4xl leading-[1.06] font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Architectural clarity for modern rental portfolios.
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-300 sm:text-lg">
            Manage properties, unit occupancy, rent ledgers, maintenance workflows, and invite-only
            tenant access in one disciplined workspace.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {authenticated ? (
              <Link
                to={workspacePath}
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
              >
                <span>{workspaceLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
                >
                  <span>Sign In to Workspace</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/accept-invitation"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-zinc-950/60 px-5 py-2.5 text-sm font-medium text-zinc-100 backdrop-blur-sm transition hover:border-white/40 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  <span>Accept Invitation</span>
                </Link>
              </>
            )}
            <a
              href="#modules"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
            >
              <span>Explore the deck</span>
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="mt-14 grid grid-cols-1 divide-y divide-white/15 border-t border-white/15 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {HERO_METRICS.map((metric) => (
              <div key={metric.label} className="py-5 sm:px-5 sm:first:pl-0 lg:py-6">
                <p className="font-display text-3xl font-medium text-white tabular-nums">
                  {metric.figure}
                </p>
                <p className="mt-1 font-mono text-[11px] tracking-widest text-zinc-200 uppercase">
                  {metric.label}
                </p>
                <p className="mt-1 text-xs text-zinc-300">{metric.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 01: Interactive Module Deck */}
      <section id="modules" className="border-b border-line bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-xs tracking-[0.2em] text-brand uppercase">
                01 / Interactive Product Deck
              </p>
              <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
                Every workflow, structured end to end.
              </h2>
            </div>
            <p className="max-w-md text-sm text-muted">
              Select a module below to inspect how RentalManager organizes portfolio operations from
              unit intake to financial reporting.
            </p>
          </div>

          <Tabs defaultValue="dashboard" className="mt-10">
            <TabsList
              aria-label="Application modules"
              className="flex h-auto w-full flex-wrap justify-start gap-1.5 rounded-xl border border-line bg-surface-muted/80 p-1.5"
            >
              {MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <TabsTrigger key={mod.id} value={mod.id} className="gap-2 px-3.5 py-2">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{mod.label}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>

            {MODULES.map((mod) => (
              <TabsContent key={mod.id} value={mod.id} className="mt-6">
                <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-line bg-surface shadow-card lg:grid-cols-[1.05fr_0.95fr]">
                  <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 lg:p-10">
                    <div>
                      <p className="font-mono text-xs tracking-widest text-muted uppercase">
                        {mod.index} · {mod.label}
                      </p>
                      <h3 className="mt-3 font-display text-2xl leading-snug font-medium text-ink sm:text-3xl">
                        {mod.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
                        {mod.summary}
                      </p>
                    </div>
                    <ul className="space-y-2.5 border-t border-line pt-5 text-sm text-ink-soft">
                      {mod.bullets.map((bullet) => (
                        <li key={bullet} className="flex items-start gap-2.5">
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-brand"
                            aria-hidden="true"
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center border-t border-line bg-surface-muted/50 p-6 sm:p-8 lg:border-t-0 lg:border-l">
                    <div className="w-full rounded-xl border border-line bg-surface p-5 shadow-xs">
                      {mod.preview}
                    </div>
                  </div>
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>

      {/* Section 02: Role Architecture */}
      <section className="border-b border-line bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
          <p className="font-mono text-xs tracking-[0.2em] text-brand uppercase">
            02 / Access Architecture
          </p>
          <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
            Two distinct experiences. Strict role boundaries.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Every route and API endpoint enforces role-based access control, separating internal
            portfolio management from tenant self-service.
          </p>

          <div className="mt-10 grid grid-cols-1 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-canvas lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <div className="p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 font-mono text-xs tracking-widest text-muted uppercase">
                  <Users className="h-4 w-4 text-brand" aria-hidden="true" />
                  Operations Console
                </span>
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[11px] text-ink-soft">
                  Admin · Manager · Staff
                </span>
              </div>
              <h3 className="mt-4 font-display text-2xl font-medium text-ink">
                Full portfolio control &amp; oversight
              </h3>
              <ul className="mt-5 space-y-2.5 text-sm text-ink-soft">
                {[
                  "Manage properties, units, tenants, leases, payments, maintenance, and documents",
                  "Issue tokenized tenant invitations and monitor onboarding status",
                  "Export structured CSV reports and act on bulk-selected records",
                  "Inspect admin-only immutable audit logs across every write event",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 font-mono text-xs tracking-widest text-muted uppercase">
                  <KeyRound className="h-4 w-4 text-brand" aria-hidden="true" />
                  Tenant Self-Service
                </span>
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[11px] text-ink-soft">
                  Tenant Role
                </span>
              </div>
              <h3 className="mt-4 font-display text-2xl font-medium text-ink">
                Focused, invite-only tenant portal
              </h3>
              <ul className="mt-5 space-y-2.5 text-sm text-ink-soft">
                {[
                  "Activate account exclusively via staff-issued invitation token",
                  "Review active lease terms, unit details, and monthly rent history",
                  "Submit maintenance requests directly to property operations",
                  "Access shared lease agreements and notices in one place",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Section 03: Operator Craft */}
      <section className="border-b border-line bg-canvas py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
          <p className="font-mono text-xs tracking-[0.2em] text-brand uppercase">
            03 / Operator Craft
          </p>
          <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
            Engineered for daily speed and long-term reliability.
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-soft text-brand">
                <Command className="h-4 w-4" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-xl font-medium text-ink">
                Command-first navigation
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Hit{" "}
                <kbd className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                  Ctrl K
                </kbd>{" "}
                from anywhere in the workspace to jump across pages, search records, or run quick
                actions without lifting your hands.
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-soft text-brand">
                <MoonStar className="h-4 w-4" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-xl font-medium text-ink">
                Adaptive themes &amp; live clock
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Switch effortlessly between crisp paper Light mode and low-glare Dark mode, paired
                with a live world-clock popover and one-click UTC timestamps.
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-soft text-brand">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-xl font-medium text-ink">
                Type-safe API contract
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Backed by an ASP.NET Core &amp; PostgreSQL API with CI-verified OpenAPI TypeScript
                generation, strict CSP headers, and WCAG 2.1 AA accessibility checks.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 04: Closing CTA Band */}
      <section className="bg-canvas py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 px-6 py-12 text-white shadow-2xl sm:px-12 sm:py-16">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
                backgroundSize: "40px 40px",
              }}
            />
            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-xl">
                <p className="font-mono text-xs tracking-[0.2em] text-zinc-300 uppercase">
                  04 / Enter Workspace
                </p>
                <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-white sm:text-4xl">
                  Ready to step into the workspace?
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300 sm:text-base">
                  Sign in with your operations credentials, or redeem a tenant invitation link to
                  activate your portal.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {authenticated ? (
                  <Link
                    to={workspacePath}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark"
                  >
                    <span>{workspaceLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark"
                    >
                      <span>Sign In</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/accept-invitation"
                      className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-zinc-900 px-5 py-2.5 text-sm font-medium text-zinc-100 transition hover:border-white/40 hover:bg-zinc-800"
                    >
                      <span>Accept Invitation</span>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
