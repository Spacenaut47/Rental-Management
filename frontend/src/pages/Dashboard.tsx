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
import StatCard from "../components/ui/StatCard";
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

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const preciseMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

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
        className="stroke-slate-200"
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
  const { data: summary } = useGetDashboardSummaryQuery();
  const { data: analytics } = useGetDashboardAnalyticsQuery(days);

  const stats = [
    {
      label: "Properties",
      value: summary?.properties,
      hint: summary ? "Managed locations" : "Loading…",
      icon: Building2,
    },
    {
      label: "Tenants",
      value: summary?.tenants,
      hint: summary ? "Registered people" : "Loading…",
      icon: Users,
    },
    {
      label: "Occupied units",
      value: summary?.occupiedUnits,
      hint: summary ? `${summary.units} total units` : "Loading…",
      icon: DoorOpen,
    },
    {
      label: "Active leases",
      value: summary?.activeLeases,
      hint: summary ? "Current agreements" : "Loading…",
      icon: FileText,
    },
    {
      label: "Open maintenance",
      value: summary?.openMaintenance,
      hint: summary ? "Requests still open" : "Loading…",
      icon: Wrench,
    },
    {
      label: "Payments received",
      value: summary ? Number(summary.totalPayments) : undefined,
      hint: summary ? `${money.format(Number(summary.monthlyRent))} monthly rent` : "Loading…",
      icon: CircleDollarSign,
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
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">Welcome! Use the sidebar to navigate.</p>
        </div>
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand-dark">
          Rental operations
        </span>
      </div>

      <section aria-label="Workspace summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <StatCard key={stat.label} {...stat} />
        ))}
      </section>

      <section aria-label="Revenue analytics" className="panel mt-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-slate-700">
              Revenue analytics
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {analytics
                ? `${preciseMoney.format(analytics.collected)} collected · ${revenueChange}`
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
                <dt className="text-xs uppercase tracking-widest text-slate-500">Occupancy</dt>
                <dd className="text-lg font-semibold text-slate-900">
                  {analytics.occupancyRate.toFixed(1)}%
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-500">
                  Leases expiring soon
                </dt>
                <dd className="text-lg font-semibold text-slate-900">
                  {analytics.leasesExpiringSoon}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-slate-500">
                  Previous period
                </dt>
                <dd className="text-lg font-semibold text-slate-900">
                  {preciseMoney.format(analytics.previousCollected)}
                </dd>
              </div>
            </dl>
            <div className="px-5 pb-5">
              <RevenueChart points={analytics.revenueTrend.map((point) => Number(point.amount))} />
            </div>
          </>
        ) : (
          <p className="state-loading">Loading revenue trend…</p>
        )}
      </section>

      <section aria-label="Maintenance status" className="panel mt-6">
        <h2 className="panel-title">Maintenance status</h2>
        {statuses.length > 0 ? (
          <ul className="space-y-3 p-5">
            {statuses.map((status) => (
              <li key={status.status}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">{status.status}</span>
                  <span className="font-medium text-slate-900">{status.count}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-brand"
                    style={{ width: `${(status.count / maxStatus) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="state-loading">Loading maintenance status…</p>
        )}
      </section>

      <div className="mb-3 mt-8 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-slate-500">
          Quick actions
        </h2>
        <span className="text-xs text-slate-500">Open a section</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {quickLinks.map(({ to, label, description, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="panel group flex items-start gap-3 p-4 transition hover:border-brand/40 hover:shadow-md"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark transition group-hover:bg-brand group-hover:text-white">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-medium text-slate-900">{label}</span>
              <span className="block text-sm text-slate-500">{description}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
