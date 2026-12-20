import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  DoorOpen,
  FilePlus2,
  FileText,
  Inbox,
  TrendingUp,
  UserPlus,
  Wallet,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "../components/ui/badge";
import Button from "../components/ui/Button";
import LeaseRenewalDrawer from "../components/leases/LeaseRenewalDrawer";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "../components/ui/chart";
import { Skeleton } from "../components/ui/skeleton";
import StatCard from "../components/ui/StatCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import RoleGate from "../features/auth/RoleGate";
import {
  formatAxisCurrency,
  formatCurrency,
  formatCurrencyIn,
  formatWholeCurrency,
  useCurrency,
  type CurrencyCode,
} from "../lib/currency";
import { formatUtcDate } from "../lib/dates";
import { maintenancePriorityLabel, maintenanceStatusLabel } from "../lib/labels";
import {
  useGetDashboardAnalyticsQuery,
  useGetDashboardSummaryQuery,
} from "../services/endpoints/dashboardApi";
import type { DashboardAnalytics, RevenuePoint } from "../services/endpoints/dashboardApi";

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRING_WINDOW_DAYS = 30;

type Timeframe = "6M" | "12M";

const timeframeDays: Record<Timeframe, number> = {
  "6M": 180,
  "12M": 365,
};

const monthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

type MonthlyRevenuePoint = {
  key: string;
  label: string;
  collected: number;
  pending: number;
};

const collectionConfig = {
  collected: {
    label: "Collected",
    color: "var(--chart-1)",
  },
  pending: {
    label: "Pending",
    color: "var(--chart-4)",
  },
} satisfies ChartConfig;

const velocityConfig = {
  amount: {
    label: "Daily revenue",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

const maintenanceConfig = {
  count: {
    label: "Requests",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

const dayFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const occupancyConfig = {
  occupied: {
    label: "Occupied",
    color: "var(--chart-2)",
  },
  vacant: {
    label: "Vacant",
    color: "var(--chart-4)",
  },
} satisfies ChartConfig;

const maintenanceStatusTone = [
  "var(--chart-1)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-2)",
  "var(--chart-3)",
];

const statusDisplayLabels: Record<string, string> = {
  Open: "Open",
  InProgress: "In progress",
  OnHold: "On hold",
  Resolved: "Resolved",
  Closed: "Closed",
};

function displayStatus(status: string): string {
  return statusDisplayLabels[status] ?? status;
}

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

function buildMonthlySeries(
  trend: RevenuePoint[],
  expectedMonthly: number,
  months: number,
): MonthlyRevenuePoint[] {
  const now = new Date();
  const buckets: MonthlyRevenuePoint[] = [];

  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    buckets.push({
      key,
      label: monthFormatter.format(date),
      collected: 0,
      pending: 0,
    });
  }

  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const point of trend) {
    const parsed = new Date(`${point.date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, "0")}`;
    const bucket = byKey.get(key);
    if (!bucket) continue;
    const amount = Number(point.amount);
    bucket.collected += Number.isFinite(amount) ? amount : 0;
  }

  for (const bucket of buckets) {
    bucket.pending = Math.max(0, expectedMonthly - bucket.collected);
  }

  return buckets;
}

function daysBetween(fromMs: number, targetMs: number): number {
  return Math.max(0, Math.ceil((targetMs - fromMs) / DAY_MS));
}

type ActionTone = "destructive" | "warning" | "secondary";
type ActionCategory = "payment" | "lease" | "maintenance";

type ActionItem = {
  key: string;
  category: ActionCategory;
  title: string;
  detail: string;
  to: string;
  badge: string;
  tone: ActionTone;
  weight: number;
  leaseId?: number;
};

type TimelineEvent = {
  key: string;
  dateMs: number;
  title: string;
  detail: string;
  to: string;
};

const actionIcons: Record<ActionCategory, LucideIcon> = {
  payment: CircleDollarSign,
  lease: FileText,
  maintenance: Wrench,
};

function actionIconClass(tone: ActionTone): string {
  if (tone === "destructive") return "bg-danger-soft text-danger-dark";
  if (tone === "warning") return "bg-warning-soft text-warning-dark";
  return "bg-surface-muted text-ink-soft";
}

function buildActionItems({
  analytics,
  monthlySeries,
  leases,
  maintenance,
  nowMs,
  currency,
}: {
  analytics: DashboardAnalytics | undefined;
  monthlySeries: MonthlyRevenuePoint[];
  leases: Array<{
    id: number;
    unitId: number;
    tenantId: number;
    endDateUtc: string;
    monthlyRent: number;
    isActive: boolean;
  }>;
  maintenance: Array<{
    id: number;
    title: string;
    priority: number;
    status: number;
    createdAtUtc: string;
  }>;
  nowMs: number;
  currency: CurrencyCode;
}): ActionItem[] {
  const items: ActionItem[] = [];
  const formatAmount = (value: number) => formatCurrencyIn(currency, value);

  if (analytics) {
    const currentMonth = monthlySeries[monthlySeries.length - 1];
    const pending = currentMonth?.pending ?? 0;
    const collected = currentMonth?.collected ?? 0;
    const expected = collected + pending;
    if (pending > 0 && expected > 0) {
      items.push({
        key: "payment-current-month",
        category: "payment",
        title: `Rent still to collect: ${formatAmount(pending)}`,
        detail: `${formatAmount(collected)} collected toward ${formatAmount(expected)} expected this month`,
        to: "/payments",
        badge: "Pending rent",
        tone: "warning",
        weight: 80,
      });
    }
  }

  for (const lease of leases) {
    const endsAt = new Date(lease.endDateUtc).getTime();
    if (
      !lease.isActive ||
      !Number.isFinite(endsAt) ||
      endsAt < nowMs ||
      endsAt > nowMs + EXPIRING_WINDOW_DAYS * DAY_MS
    ) {
      continue;
    }
    const days = daysBetween(nowMs, endsAt);
    const urgent = days <= 7;
    items.push({
      key: `lease-${lease.id}`,
      category: "lease",
      title: `Lease #${lease.id} expires ${days === 0 ? "today" : `in ${days} ${days === 1 ? "day" : "days"}`}`,
      detail: `Unit #${lease.unitId} · Tenant #${lease.tenantId} · ${formatAmount(lease.monthlyRent)}/mo · ends ${formatUtcDate(lease.endDateUtc)}`,
      to: `/leases?edit=${lease.id}`,
      badge: urgent ? "Expires this week" : "Expiring soon",
      tone: urgent ? "destructive" : "warning",
      weight: (urgent ? 90 : 60) + (EXPIRING_WINDOW_DAYS - days),
      leaseId: lease.id,
    });
  }

  for (const item of maintenance) {
    if (item.status === 4 || item.status === 5) continue;
    const urgent = item.priority === 4;
    items.push({
      key: `maintenance-${item.id}`,
      category: "maintenance",
      title: `#${item.id} ${item.title || "Maintenance request"}`,
      detail: `${maintenancePriorityLabel(item.priority)} priority · ${maintenanceStatusLabel(item.status)} · reported ${formatUtcDate(item.createdAtUtc)}`,
      to: `/maintenance?edit=${item.id}`,
      badge: urgent ? "Urgent maintenance" : "Open maintenance",
      tone: urgent ? "destructive" : "warning",
      weight: (urgent ? 100 : 40) + item.priority,
    });
  }

  return items.sort((a, b) => b.weight - a.weight);
}

function buildTimelineEvents(
  leases: Array<{
    id: number;
    unitId: number;
    tenantId: number;
    startDateUtc: string;
    endDateUtc: string;
    isActive: boolean;
    storedIsActive: boolean;
  }>,
  nowMs: number,
): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  for (const lease of leases) {
    const startsAt = new Date(lease.startDateUtc).getTime();
    const endsAt = new Date(lease.endDateUtc).getTime();
    if (lease.storedIsActive && Number.isFinite(startsAt) && startsAt > nowMs) {
      events.push({
        key: `start-${lease.id}`,
        dateMs: startsAt,
        title: `Lease #${lease.id} starts`,
        detail: `Unit #${lease.unitId} · Tenant #${lease.tenantId}`,
        to: `/leases?edit=${lease.id}`,
      });
    }
    if (lease.isActive && Number.isFinite(endsAt) && endsAt > nowMs) {
      events.push({
        key: `end-${lease.id}`,
        dateMs: endsAt,
        title: `Lease #${lease.id} ends`,
        detail: `Unit #${lease.unitId} · Tenant #${lease.tenantId}`,
        to: `/leases?edit=${lease.id}`,
      });
    }
  }

  return events.sort((a, b) => a.dateMs - b.dateMs).slice(0, 4);
}

export default function Dashboard() {
  const [timeframe, setTimeframe] = useState<Timeframe>("6M");
  const [renewingLeaseId, setRenewingLeaseId] = useState<number | null>(null);
  const currency = useCurrency();
  const days = timeframeDays[timeframe];
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useGetDashboardSummaryQuery();
  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    refetch: refetchAnalytics,
  } = useGetDashboardAnalyticsQuery(days);

  const expectedMonthly = summary ? Number(summary.monthlyRent) || 0 : 0;
  const monthlySeries = useMemo(
    () =>
      buildMonthlySeries(
        analytics?.revenueTrend ?? [],
        expectedMonthly,
        timeframe === "6M" ? 6 : 12,
      ),
    [analytics?.revenueTrend, expectedMonthly, timeframe],
  );

  const [nowMs] = useState(() => Date.now());
  const leases = useMemo(() => summary?.actionLeases ?? [], [summary?.actionLeases]);
  const renewingLease =
    renewingLeaseId === null
      ? null
      : (leases.find((lease) => lease.id === renewingLeaseId) ?? null);
  const maintenanceItems = useMemo(
    () => summary?.actionMaintenance ?? [],
    [summary?.actionMaintenance],
  );

  const actionItems = useMemo(
    () =>
      buildActionItems({
        analytics,
        monthlySeries,
        leases,
        maintenance: maintenanceItems,
        nowMs,
        currency,
      }),
    [analytics, monthlySeries, leases, maintenanceItems, nowMs, currency],
  );
  const visibleActions = actionItems.slice(0, 5);

  const timelineEvents = useMemo(() => buildTimelineEvents(leases, nowMs), [leases, nowMs]);

  const maintenanceChartData = useMemo(() => {
    const statuses = analytics?.maintenanceByStatus ?? [];
    return statuses.map((status, index) => ({
      status: status.status,
      label: displayStatus(status.status),
      count: status.count,
      fill: maintenanceStatusTone[index % maintenanceStatusTone.length],
    }));
  }, [analytics?.maintenanceByStatus]);
  const dailyVelocityData = useMemo(() => {
    const trend = analytics?.revenueTrend ?? [];
    return trend.slice(-30).map((point) => {
      const parsed = new Date(`${point.date}T00:00:00Z`);
      const label = Number.isNaN(parsed.getTime()) ? point.date : dayFormatter.format(parsed);
      const amount = Number(point.amount);
      return {
        date: point.date,
        label,
        amount: Number.isFinite(amount) ? amount : 0,
      };
    });
  }, [analytics?.revenueTrend]);
  const peakDailyRevenue = dailyVelocityData.reduce(
    (highest, point) => Math.max(highest, point.amount),
    0,
  );

  const vacancy =
    summary && summary.units > 0 ? Math.max(0, summary.units - summary.occupiedUnits) : 0;
  const occupancyData = summary
    ? [
        { key: "occupied", label: "Occupied", value: Math.max(0, summary.occupiedUnits) },
        { key: "vacant", label: "Vacant", value: vacancy },
      ]
    : [];

  const revenueChange = analytics
    ? analytics.previousCollected === 0
      ? analytics.collected === 0
        ? "No revenue in either period"
        : "New revenue vs previous period"
      : `${analytics.changePercent >= 0 ? "+" : ""}${analytics.changePercent.toFixed(1)}% vs previous period`
    : null;

  const isEmptyPortfolio = Boolean(
    summary && summary.properties === 0 && summary.units === 0 && summary.tenants === 0,
  );
  const actionItemsLoading = summaryLoading || (analyticsLoading && !analytics);
  const actionItemsError = summaryError;

  const statCards = [
    {
      label: "Monthly collected",
      value: analyticsError ? undefined : analytics?.collected,
      loading: analyticsLoading,
      hint: analyticsError
        ? "Unavailable"
        : summaryError
          ? "Unavailable"
          : summary
            ? `of ${formatWholeCurrency(expectedMonthly)} expected rent`
            : "Loading expected rent…",
      icon: CircleDollarSign,
      format: formatCurrency,
      to: "/payments",
      delta:
        !analyticsError && analytics && analytics.previousCollected > 0
          ? { value: analytics.changePercent, label: "vs previous period" }
          : undefined,
      trend:
        !analyticsError && analytics ? monthlySeries.map((point) => point.collected) : undefined,
      trendLabel: "Monthly collected trend",
    },
    {
      label: "Occupancy rate",
      value: analyticsError ? undefined : analytics?.occupancyRate,
      loading: analyticsLoading || summaryLoading,
      hint: summaryError
        ? "Unavailable"
        : summary
          ? `${summary.occupiedUnits} of ${summary.units} units occupied`
          : "Loading occupancy…",
      icon: DoorOpen,
      format: formatPercent,
      to: "/units",
    },
    {
      label: "Active leases",
      value: summary?.activeLeases,
      loading: summaryLoading,
      hint: summaryError
        ? "Unavailable"
        : summary
          ? analytics && !analyticsError
            ? analytics.leasesExpiringSoon > 0
              ? `${analytics.leasesExpiringSoon} expiring within ${EXPIRING_WINDOW_DAYS} days`
              : `None expiring within ${EXPIRING_WINDOW_DAYS} days`
            : "Current agreements"
          : "Loading…",
      icon: FileText,
      to: "/leases",
    },
    {
      label: "Open maintenance",
      value: summary?.openMaintenance,
      loading: summaryLoading,
      hint: summaryError
        ? "Unavailable"
        : summary
          ? summary.openMaintenance > 0
            ? "Requests need attention"
            : "No open requests"
          : "Loading…",
      icon: Wrench,
      to: "/maintenance",
    },
  ];

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="animate-rise flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="mt-1 text-sm text-muted">Welcome! Use the sidebar to navigate.</p>
        </div>
        <RoleGate allow={["Admin", "Manager", "Staff"]}>
          <div
            role="group"
            aria-label="Quick actions"
            className="flex flex-wrap items-center gap-2"
          >
            <RoleGate allow={["Admin", "Manager"]}>
              <Button asChild variant="secondary" size="sm">
                <Link to="/payments">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                  Record Payment
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link to="/leases">
                  <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                  New Lease
                </Link>
              </Button>
            </RoleGate>
            <RoleGate allow={["Admin", "Manager", "Staff"]}>
              <Button asChild variant="secondary" size="sm">
                <Link to="/maintenance">
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  Log Maintenance
                </Link>
              </Button>
            </RoleGate>
            <RoleGate allow={["Admin", "Manager"]}>
              <Button asChild variant="secondary" size="sm">
                <Link to="/invitations">
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Invite Tenant
                </Link>
              </Button>
            </RoleGate>
          </div>
        </RoleGate>
      </div>

      {summaryError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-card border border-danger-line bg-danger-soft p-4"
        >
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

      {isEmptyPortfolio ? (
        <Card className="animate-rise border-brand/30 bg-brand-soft/40">
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand-dark" aria-hidden="true" />
              Set up your rental portfolio
            </CardTitle>
            <CardDescription>
              Add your first property, units, and tenants to bring these insights to life.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link to="/properties">Add a property</Link>
            </Button>
            <Button asChild size="sm" variant="secondary">
              <Link to="/units">Add units</Link>
            </Button>
            <Button asChild size="sm" variant="secondary">
              <Link to="/tenants">Add tenants</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <section
        aria-label="Workspace summary"
        aria-busy={summaryLoading || analyticsLoading}
        className="grid animate-rise gap-4 sm:grid-cols-2 xl:grid-cols-4"
        style={{ animationDelay: "60ms" }}
      >
        {statCards.map(({ label, ...stat }) => (
          <StatCard key={label} label={label} {...stat} />
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        <section
          aria-label="Revenue analytics"
          className="min-w-0 animate-rise lg:col-span-8"
          style={{ animationDelay: "140ms" }}
        >
          <Card className="flex h-full flex-col">
            <Tabs
              value={timeframe}
              onValueChange={(value) => setTimeframe(value as Timeframe)}
              className="flex h-full flex-col"
            >
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <CardTitle as="h2" className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-brand-dark" aria-hidden="true" />
                    Rent collection
                  </CardTitle>
                  <CardDescription>
                    {analyticsError
                      ? "Revenue analytics could not be loaded."
                      : analytics
                        ? `${formatCurrency(analytics.collected)} collected · ${revenueChange}`
                        : "Loading analytics…"}
                  </CardDescription>
                </div>
                <TabsList aria-label="Revenue timeframe">
                  <TabsTrigger value="6M">6M</TabsTrigger>
                  <TabsTrigger value="12M">12M</TabsTrigger>
                </TabsList>
              </CardHeader>
              <TabsContent value={timeframe} className="mt-0 flex flex-1 flex-col">
                {analyticsLoading ? (
                  <div role="status" className="space-y-3 p-5 pt-0">
                    <span className="sr-only">Loading revenue analytics…</span>
                    <Skeleton className="h-[240px] w-full" />
                  </div>
                ) : analyticsError ? (
                  <CardContent>
                    <div role="alert" className="space-y-3">
                      <p className="text-sm text-danger-dark">
                        Revenue analytics could not be loaded.
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label="Retry revenue analytics"
                        onClick={() => void refetchAnalytics()}
                      >
                        Retry
                      </Button>
                    </div>
                  </CardContent>
                ) : analytics && analytics.revenueTrend.length > 0 ? (
                  <CardContent className="flex flex-1 flex-col gap-3">
                    <div
                      role="img"
                      aria-label={`Bar chart of monthly rent collected versus expected rent for the last ${timeframe}`}
                    >
                      <ChartContainer
                        config={collectionConfig}
                        className="aspect-auto h-[280px] w-full"
                      >
                        <BarChart
                          accessibilityLayer
                          data={monthlySeries}
                          barGap={6}
                          margin={{ left: 4, right: 4 }}
                        >
                          <CartesianGrid vertical={false} strokeDasharray="3 3" />
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            tickMargin={10}
                            axisLine={false}
                            tickFormatter={(value) => String(value).split(" ")[0]}
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            width={52}
                            tickFormatter={(value: number) => formatAxisCurrency(value, currency)}
                          />
                          <ChartTooltip
                            cursor={false}
                            content={
                              <ChartTooltipContent
                                valueFormatter={(value) => formatCurrency(Number(value))}
                              />
                            }
                          />
                          <ChartLegend content={<ChartLegendContent />} />
                          <Bar
                            dataKey="collected"
                            fill="var(--color-collected)"
                            maxBarSize={28}
                            radius={[6, 6, 0, 0]}
                          />
                          <Bar
                            dataKey="pending"
                            fill="var(--color-pending)"
                            maxBarSize={28}
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ChartContainer>
                    </div>
                    <p className="sr-only">
                      {monthlySeries
                        .map(
                          (point) =>
                            `${point.label}: ${formatCurrency(point.collected)} collected, ${formatCurrency(point.pending)} pending`,
                        )
                        .join("; ")}
                    </p>
                  </CardContent>
                ) : analytics ? (
                  <p className="state-empty">No revenue data for this period.</p>
                ) : null}
              </TabsContent>
              <TabsContent value={timeframe === "6M" ? "12M" : "6M"} forceMount hidden />
            </Tabs>
          </Card>
        </section>

        <section
          aria-label="Portfolio occupancy"
          className="min-w-0 animate-rise lg:col-span-4"
          style={{ animationDelay: "200ms" }}
        >
          <Card className="flex h-full flex-col">
            <CardHeader>
              <CardTitle as="h2" className="flex items-center gap-2">
                <DoorOpen className="h-5 w-5 text-brand-dark" aria-hidden="true" />
                Portfolio occupancy
              </CardTitle>
              <CardDescription>
                {summaryError
                  ? "Summary unavailable."
                  : summary
                    ? `${summary.occupiedUnits} of ${summary.units} units occupied`
                    : "Loading occupancy…"}
              </CardDescription>
            </CardHeader>
            {analyticsLoading ? (
              <div role="status" className="space-y-3 p-5 pt-0">
                <span className="sr-only">Loading maintenance status…</span>
                <Skeleton className="mx-auto h-[180px] w-[180px] rounded-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ) : analyticsError ? (
              <CardContent>
                <div role="alert" className="space-y-3">
                  <p className="text-sm text-danger-dark">
                    Occupancy and maintenance status could not be loaded.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label="Retry occupancy analytics"
                    onClick={() => void refetchAnalytics()}
                  >
                    Retry
                  </Button>
                </div>
              </CardContent>
            ) : analytics ? (
              <CardContent className="space-y-5">
                {summaryError ? (
                  <p className="text-sm text-muted-foreground">
                    Unit occupancy is unavailable until the workspace summary loads.
                  </p>
                ) : summary && summary.units > 0 ? (
                  <div className="space-y-3">
                    <div className="relative">
                      <div
                        role="img"
                        aria-label={`Occupancy donut chart: ${summary.occupiedUnits} occupied and ${vacancy} vacant of ${summary.units} units`}
                      >
                        <ChartContainer
                          config={occupancyConfig}
                          className="mx-auto aspect-square max-h-[200px] w-full"
                        >
                          <PieChart accessibilityLayer>
                            <ChartTooltip
                              content={
                                <ChartTooltipContent
                                  hideLabel
                                  nameKey="key"
                                  valueFormatter={(value) => `${Number(value)} units`}
                                />
                              }
                            />
                            <Pie
                              data={occupancyData}
                              dataKey="value"
                              nameKey="key"
                              innerRadius="62%"
                              outerRadius="88%"
                              paddingAngle={2}
                              strokeWidth={0}
                            >
                              <Cell fill="var(--color-occupied)" />
                              <Cell fill="var(--color-vacant)" />
                            </Pie>
                          </PieChart>
                        </ChartContainer>
                      </div>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-2xl font-semibold tabular-nums text-ink">
                          {formatPercent(analytics.occupancyRate)}
                        </span>
                        <span className="text-xs text-muted-foreground">Occupancy</span>
                      </div>
                    </div>
                    <ul className="grid grid-cols-2 gap-2 text-sm">
                      <li className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2">
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: "var(--chart-2)" }}
                            aria-hidden="true"
                          />
                          Occupied
                        </span>
                        <span className="font-medium tabular-nums">{summary.occupiedUnits}</span>
                      </li>
                      <li className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2">
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: "var(--chart-4)" }}
                            aria-hidden="true"
                          />
                          Vacant
                        </span>
                        <span className="font-medium tabular-nums">{vacancy}</span>
                      </li>
                    </ul>
                  </div>
                ) : summary ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                    No units yet.{" "}
                    <Link to="/units" className="font-medium text-brand-dark hover:underline">
                      Add units
                    </Link>{" "}
                    to see occupancy.
                  </div>
                ) : (
                  <div role="status" className="space-y-3">
                    <span className="sr-only">Loading occupancy summary…</span>
                    <Skeleton className="mx-auto h-[180px] w-[180px] rounded-full" />
                  </div>
                )}

                {summary && !summaryError ? (
                  <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted/50 px-3 py-2.5 text-sm">
                    <span className="text-muted-foreground">Expected monthly rent</span>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatCurrency(expectedMonthly)}
                    </span>
                  </div>
                ) : null}
              </CardContent>
            ) : null}
          </Card>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <section
          aria-label="Daily revenue velocity"
          className="min-w-0 animate-rise lg:col-span-7"
          style={{ animationDelay: "220ms" }}
        >
          <Card className="flex h-full flex-col">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle as="h2" className="flex items-center gap-2">
                  <CircleDollarSign className="h-5 w-5 text-brand-dark" aria-hidden="true" />
                  Daily revenue velocity
                </CardTitle>
                <CardDescription>Last 30 days of recorded rent payments.</CardDescription>
              </div>
              {!analyticsLoading && !analyticsError && peakDailyRevenue > 0 ? (
                <Badge variant="secondary">Peak: {formatCurrency(peakDailyRevenue)}</Badge>
              ) : null}
            </CardHeader>
            {analyticsLoading ? (
              <div role="status" className="space-y-3 p-5 pt-0">
                <span className="sr-only">Loading daily revenue velocity…</span>
                <Skeleton className="h-[220px] w-full" />
              </div>
            ) : analyticsError ? (
              <CardContent>
                <div role="alert" className="space-y-3">
                  <p className="text-sm text-danger-dark">
                    Daily revenue trend could not be loaded.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label="Retry daily revenue velocity"
                    onClick={() => void refetchAnalytics()}
                  >
                    Retry
                  </Button>
                </div>
              </CardContent>
            ) : dailyVelocityData.length > 0 ? (
              <CardContent className="flex flex-1 flex-col gap-3">
                <div
                  role="img"
                  aria-label={`Area chart of daily rent payments for the last ${timeframe}`}
                >
                  <ChartContainer config={velocityConfig} className="aspect-auto h-[230px] w-full">
                    <AreaChart
                      accessibilityLayer
                      data={dailyVelocityData}
                      margin={{ left: 4, right: 4 }}
                    >
                      <defs>
                        <linearGradient id="revenueVelocityFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--color-amount)" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="var(--color-amount)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        minTickGap={24}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={52}
                        tickFormatter={(value: number) => formatAxisCurrency(value, currency)}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            valueFormatter={(value) => formatCurrency(Number(value))}
                          />
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="amount"
                        stroke="var(--color-amount)"
                        strokeWidth={2}
                        fill="url(#revenueVelocityFill)"
                      />
                    </AreaChart>
                  </ChartContainer>
                </div>
                <p className="sr-only">
                  {dailyVelocityData
                    .map((point) => `${point.label}: ${formatCurrency(point.amount)}`)
                    .join("; ")}
                </p>
              </CardContent>
            ) : analytics ? (
              <CardContent>
                <p className="state-empty">No daily payments recorded in this period.</p>
              </CardContent>
            ) : null}
          </Card>
        </section>

        <section
          aria-label="Maintenance breakdown"
          className="min-w-0 animate-rise lg:col-span-5"
          style={{ animationDelay: "240ms" }}
        >
          <Card className="flex h-full flex-col">
            <CardHeader>
              <CardTitle as="h2" className="flex items-center gap-2">
                <Wrench className="h-5 w-5 text-brand-dark" aria-hidden="true" />
                Maintenance breakdown
              </CardTitle>
              <CardDescription>Open and historical requests by workflow status.</CardDescription>
            </CardHeader>
            {analyticsLoading ? (
              <div role="status" className="space-y-3 p-5 pt-0">
                <Skeleton className="h-[180px] w-full" />
              </div>
            ) : analyticsError ? (
              <CardContent>
                <div role="alert" className="space-y-3">
                  <p className="text-sm text-danger-dark">
                    Maintenance status could not be loaded.
                  </p>
                </div>
              </CardContent>
            ) : maintenanceChartData.length > 0 ? (
              <CardContent className="flex flex-1 flex-col gap-4">
                <div role="img" aria-label="Horizontal bar chart of maintenance requests by status">
                  <ChartContainer
                    config={maintenanceConfig}
                    className="aspect-auto h-[170px] w-full"
                  >
                    <BarChart
                      accessibilityLayer
                      data={maintenanceChartData}
                      layout="vertical"
                      margin={{ left: 4, right: 16 }}
                    >
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis type="number" allowDecimals={false} hide />
                      <YAxis
                        type="category"
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        width={88}
                      />
                      <ChartTooltip
                        cursor={false}
                        content={
                          <ChartTooltipContent
                            hideLabel
                            valueFormatter={(value) => `${Number(value)} requests`}
                          />
                        }
                      />
                      <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={22}>
                        {maintenanceChartData.map((entry) => (
                          <Cell key={entry.status} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                </div>
                <ul className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  {maintenanceChartData.map((entry) => (
                    <li
                      key={entry.status}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-2.5 py-1.5"
                    >
                      <span className="flex items-center gap-1.5 truncate text-muted-foreground">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.fill }}
                          aria-hidden="true"
                        />
                        {entry.label}
                      </span>
                      <span className="font-semibold tabular-nums text-ink">{entry.count}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            ) : (
              <CardContent>
                <p className="mt-2 text-sm text-muted-foreground">No maintenance requests yet</p>
              </CardContent>
            )}
          </Card>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <section
          aria-label="Action needed"
          className="min-w-0 animate-rise lg:col-span-7"
          style={{ animationDelay: "260ms" }}
        >
          <Card className="flex h-full flex-col">
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle as="h2" className="flex items-center gap-2">
                  <Inbox className="h-5 w-5 text-brand-dark" aria-hidden="true" />
                  Action Needed
                </CardTitle>
                <CardDescription>
                  Rent follow-ups, lease renewals, and urgent maintenance in one queue.
                </CardDescription>
              </div>
              {!actionItemsLoading ? (
                <Badge variant={actionItems.length > 0 ? "warning" : "success"}>
                  {actionItems.length > 0 ? `${actionItems.length} open` : "All clear"}
                </Badge>
              ) : null}
            </CardHeader>

            {actionItemsLoading ? (
              <div role="status" className="space-y-4 p-5 pt-0">
                <span className="sr-only">Loading action items…</span>
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-start gap-3">
                    <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <CardContent className="flex flex-1 flex-col gap-4">
                {actionItemsError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-danger-line bg-danger-soft p-3"
                  >
                    <p className="text-sm text-danger-dark">
                      Some action items could not be loaded.
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Retry action items"
                      onClick={() => void refetchSummary()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : null}

                {actionItems.length > 0 ? (
                  <>
                    <ul className="-mx-5 divide-y divide-border border-y border-border">
                      {visibleActions.map((action) => {
                        const Icon = actionIcons[action.category];
                        return (
                          <li
                            key={action.key}
                            className="flex flex-wrap items-center gap-2 px-5 py-3 transition-colors hover:bg-surface-muted/60"
                          >
                            <Link
                              to={action.to}
                              className="group flex min-w-0 flex-1 items-start gap-3"
                            >
                              <span
                                className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${actionIconClass(action.tone)}`}
                              >
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium text-ink group-hover:text-brand-dark">
                                    {action.title}
                                  </span>
                                  <Badge variant={action.tone}>{action.badge}</Badge>
                                </span>
                                <span className="mt-1 block text-sm text-muted-foreground">
                                  {action.detail}
                                </span>
                              </span>
                              <ArrowRight
                                className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand-dark"
                                aria-hidden="true"
                              />
                            </Link>
                            {action.leaseId !== undefined ? (
                              <RoleGate allow={["Admin", "Manager"]}>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="shrink-0"
                                  aria-label={`Renew lease ${action.leaseId}`}
                                  onClick={() => setRenewingLeaseId(action.leaseId ?? null)}
                                >
                                  Renew Lease
                                </Button>
                              </RoleGate>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                    {actionItems.length > visibleActions.length ? (
                      <p className="text-xs text-muted-foreground">
                        Showing {visibleActions.length} of {actionItems.length} items. Open the
                        relevant section to review the rest.
                      </p>
                    ) : null}
                  </>
                ) : !actionItemsError ? (
                  <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-8 text-center">
                    <CheckCircle2 className="h-8 w-8 text-success" aria-hidden="true" />
                    <p className="font-medium text-ink">You&apos;re all caught up</p>
                    <p className="text-sm text-muted-foreground">
                      No expiring leases, pending rent, or open maintenance need attention.
                    </p>
                  </div>
                ) : null}
              </CardContent>
            )}
          </Card>
        </section>

        <section
          aria-label="Upcoming timeline"
          className="min-w-0 animate-rise lg:col-span-5"
          style={{ animationDelay: "300ms" }}
        >
          <Card className="flex h-full flex-col">
            <CardHeader>
              <CardTitle as="h2" className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-brand-dark" aria-hidden="true" />
                Upcoming timeline
              </CardTitle>
              <CardDescription>Next lease starts and expirations.</CardDescription>
            </CardHeader>
            {summaryLoading ? (
              <div role="status" className="space-y-4 p-5 pt-0">
                <span className="sr-only">Loading upcoming timeline…</span>
                {[0, 1, 2].map((row) => (
                  <div key={row} className="space-y-2">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                ))}
              </div>
            ) : summaryError ? (
              <CardContent>
                <div role="alert" className="space-y-3">
                  <p className="text-sm text-danger-dark">
                    Upcoming lease milestones could not be loaded.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label="Retry upcoming timeline"
                    onClick={() => void refetchSummary()}
                  >
                    Retry
                  </Button>
                </div>
              </CardContent>
            ) : timelineEvents.length > 0 ? (
              <CardContent className="flex-1">
                <ol className="relative ml-1 space-y-5 border-l border-border pl-5">
                  {timelineEvents.map((event) => {
                    const days = daysBetween(nowMs, event.dateMs);
                    return (
                      <li key={event.key} className="relative">
                        <span
                          className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-brand"
                          aria-hidden="true"
                        />
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {formatUtcDate(new Date(event.dateMs).toISOString())}
                        </p>
                        <Link
                          to={event.to}
                          className="mt-0.5 block font-medium text-ink hover:text-brand-dark hover:underline"
                        >
                          {event.title}
                        </Link>
                        <p className="text-sm text-muted-foreground">{event.detail}</p>
                        <Badge variant={days <= 30 ? "warning" : "secondary"} className="mt-1.5">
                          {days === 0 ? "Today" : `in ${days} ${days === 1 ? "day" : "days"}`}
                        </Badge>
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            ) : (
              <CardContent className="flex-1">
                <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
                  <p className="font-medium text-ink">No upcoming lease milestones</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Active lease starts and expirations will appear here.
                  </p>
                </div>
              </CardContent>
            )}
          </Card>
        </section>
      </div>

      <RoleGate allow={["Admin", "Manager"]}>
        <LeaseRenewalDrawer
          open={renewingLease !== null}
          lease={renewingLease}
          onClose={() => setRenewingLeaseId(null)}
        />
      </RoleGate>
    </div>
  );
}
