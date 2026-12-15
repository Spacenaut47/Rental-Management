import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Building2,
  CircleDollarSign,
  DoorOpen,
  FileText,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Button from "../components/ui/Button";
import StatCard from "../components/ui/StatCard";
import { formatCurrency, formatWholeCurrency } from "../lib/currency";
import {
  useGetDashboardAnalyticsQuery,
  useGetDashboardSummaryQuery,
} from "../services/endpoints/dashboardApi";

type QuickLink = {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

const quickLinks: QuickLink[] = [
  {
    to: "/properties",
    label: "Properties",
    description: "Buildings and addresses",
    icon: Building2,
  },
  { to: "/tenants", label: "Tenants", description: "People and contact details", icon: Users },
  { to: "/units", label: "Units", description: "Availability and rent", icon: DoorOpen },
  { to: "/leases", label: "Leases", description: "Tenant and unit agreements", icon: FileText },
  { to: "/payments", label: "Payments", description: "Rent records and totals", icon: Wallet },
  {
    to: "/maintenance",
    label: "Maintenance",
    description: "Requests and resolutions",
    icon: Wrench,
  },
];

function RevenueChart({ points }: { points: number[] }) {
  const width = 640;
  const height = 160;
  const inset = 10;
  const max = points.reduce((highest, value) => Math.max(highest, value), 0) || 1;
  const step = (width - inset * 2) / Math.max(points.length - 1, 1);
  const coordinates = points.map((value, index) => ({
    x: inset + index * step,
    y: height - inset - (value / max) * (height - inset * 2),
  }));
  const line = coordinates.map(({ x, y }) => `${x},${y}`).join(" ");
  const area = `${inset},${height - inset} ${line} ${width - inset},${height - inset}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-labelledby="revenue-chart-title"
      className="mt-4 w-full"
    >
      <title id="revenue-chart-title">Daily rent collected</title>
      <line
        x1={inset}
        y1={height - inset}
        x2={width - inset}
        y2={height - inset}
        className="stroke-line"
      />
      <polygon points={area} fill="currentColor" className="text-brand-soft" />
      <polyline
        points={line}
        fill="none"
        className="stroke-brand"
        strokeWidth={3}
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Dashboard() {
  const [days, setDays] = useState(30);
  const {
    data: summary,
    isError: summaryError,
    refetch: refetchSummary,
  } = useGetDashboardSummaryQuery();
  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    refetch: refetchAnalytics,
  } = useGetDashboardAnalyticsQuery(days);

  const pendingHint = (loaded: string) =>
    summary ? loaded : summaryError ? "Unavailable" : "Loading…";

  const stats = [
    {
      label: "Properties",
      value: summary?.properties,
      hint: pendingHint("Managed locations"),
      icon: Building2,
    },
    {
      label: "Tenants",
      value: summary?.tenants,
      hint: pendingHint("Registered people"),
      icon: Users,
    },
    {
      label: "Occupied units",
      value: summary?.occupiedUnits,
      hint: pendingHint(`${summary?.units} total units`),
      icon: DoorOpen,
    },
    {
      label: "Active leases",
      value: summary?.activeLeases,
      hint: pendingHint("Current agreements"),
      icon: FileText,
    },
    {
      label: "Open maintenance",
      value: summary?.openMaintenance,
      hint: pendingHint("Requests still open"),
      icon: Wrench,
    },
    {
      label: "Payments received",
      value: summary ? Number(summary.totalPayments) : undefined,
      hint: pendingHint(`${formatWholeCurrency(Number(summary?.monthlyRent))} monthly rent`),
      icon: CircleDollarSign,
      format: formatCurrency,
    },
  ];

  const change = analytics?.changePercent ?? 0;
  const revenueChange = analytics
    ? analytics.previousCollected === 0
      ? analytics.collected === 0
        ? "No revenue in either period"
        : "New revenue vs previous period"
      : `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs previous period`
    : null;
  const statuses = analytics?.maintenanceByStatus ?? [];
  const maxStatus = statuses.reduce((highest, item) => Math.max(highest, item.count), 0) || 1;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="animate-rise mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="mt-1 text-sm text-muted">Welcome! Use the sidebar to navigate.</p>
        </div>
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand-dark">
          Rental operations
        </span>
      </div>

      {summaryError ? (
        <div role="alert" className="panel mb-4 flex flex-wrap items-center gap-3 p-4">
          <p className="text-sm text-danger-dark">The workspace summary could not be loaded.</p>
          <Button
            type="button"
            variant="secondary"
            aria-label="Retry loading summary"
            onClick={() => void refetchSummary()}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <section
        aria-label="Workspace summary"
        className="grid animate-rise gap-4 sm:grid-cols-2 xl:grid-cols-4"
        style={{ animationDelay: "60ms" }}
      >
        {stats.map((stat) => (
          <StatCard key={stat.label} {...stat} />
        ))}
      </section>

      <section
        aria-label="Revenue analytics"
        className="panel mt-6 animate-rise"
        style={{ animationDelay: "140ms" }}
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-ink-soft">Revenue analytics</h2>
            <p className="mt-1 text-sm text-muted">
              {analytics
                ? `${formatCurrency(analytics.collected)} collected · ${revenueChange}`
                : analyticsError
                  ? "Revenue analytics could not be loaded."
                  : "Loading analytics…"}
            </p>
          </div>
          <div className="field">
            <label htmlFor="dashboard-period" className="field-label">
              Analytics period
            </label>
            <select
              id="dashboard-period"
              className="field-input"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={180}>Last 180 days</option>
            </select>
          </div>
        </div>
        {analytics && analytics.revenueTrend.length > 0 ? (
          <>
            <dl className="mt-4 grid gap-3 px-5 sm:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted">Occupancy</dt>
                <dd className="text-lg font-semibold text-ink">
                  {analytics.occupancyRate.toFixed(1)}%
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted">
                  Leases expiring soon
                </dt>
                <dd className="text-lg font-semibold text-ink">{analytics.leasesExpiringSoon}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted">Previous period</dt>
                <dd className="text-lg font-semibold text-ink">
                  {formatCurrency(analytics.previousCollected)}
                </dd>
              </div>
            </dl>
            <div className="animate-fade-in px-5 pb-5">
              <RevenueChart points={analytics.revenueTrend.map((point) => Number(point.amount))} />
            </div>
          </>
        ) : analyticsError ? (
          <div className="p-5">
            <p role="alert" className="text-sm text-danger-dark">
              Revenue analytics could not be loaded.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              aria-label="Retry revenue analytics"
              onClick={() => void refetchAnalytics()}
            >
              Retry
            </Button>
          </div>
        ) : analytics ? (
          <p className="state-empty">No revenue data for this period.</p>
        ) : (
          <p className="state-loading">Loading revenue trend…</p>
        )}
      </section>

      <section
        aria-label="Maintenance status"
        className="panel mt-6 animate-rise"
        style={{ animationDelay: "220ms" }}
      >
        <h2 className="panel-title">Maintenance status</h2>
        {analyticsLoading ? (
          <p className="state-loading">Loading maintenance status…</p>
        ) : analyticsError ? (
          <div className="p-5">
            <p role="alert" className="text-sm text-danger-dark">
              Maintenance status could not be loaded.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              onClick={() => void refetchAnalytics()}
            >
              Retry
            </Button>
          </div>
        ) : statuses.length > 0 ? (
          <ul className="space-y-3 p-5">
            {statuses.map((status) => (
              <li key={status.status}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">{status.status}</span>
                  <span className="font-medium text-ink">{status.count}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-surface-muted">
                  <div
                    className="h-2 rounded-full bg-brand"
                    style={{ width: `${(status.count / maxStatus) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="state-empty">No maintenance requests yet</p>
        )}
      </section>

      <div className="mb-3 mt-8 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted">
          Quick actions
        </h2>
        <span className="text-xs text-muted">Open a section</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {quickLinks.map(({ to, label, description, icon: Icon }, index) => (
          <Link
            key={to}
            to={to}
            className="panel group flex animate-rise items-start gap-3 p-4 transition hover:border-brand/40 hover:shadow-md"
            style={{ animationDelay: `${280 + index * 50}ms` }}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark transition group-hover:bg-brand group-hover:text-white">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-medium text-ink">{label}</span>
              <span className="block text-sm text-muted">{description}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
