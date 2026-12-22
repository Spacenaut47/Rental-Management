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
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "../ui/chart";
import { formatAxisCurrency, formatCurrency, type CurrencyCode } from "../../lib/currency";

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

const occupancyConfig = {
  occupied: {
    label: "Occupied",
    color: "var(--chart-2)",
  },
  vacant: {
    label: "Vacant",
    color: "var(--chart-5)",
  },
} satisfies ChartConfig;

export type CollectionChartPoint = {
  key: string;
  label: string;
  collected: number;
  pending: number;
};

export type OccupancyChartPoint = {
  key: string;
  label: string;
  value: number;
};

export type VelocityChartPoint = {
  label: string;
  amount: number;
};

export type MaintenanceChartPoint = {
  status: string;
  label: string;
  count: number;
  fill: string;
};

export function CollectionBarChart({
  data,
  currency,
}: {
  data: CollectionChartPoint[];
  currency: CurrencyCode;
}) {
  return (
    <ChartContainer config={collectionConfig} className="aspect-auto h-[280px] w-full">
      <BarChart accessibilityLayer data={data} barGap={6} margin={{ left: 4, right: 4 }}>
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
            <ChartTooltipContent valueFormatter={(value) => formatCurrency(Number(value))} />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar
          dataKey="collected"
          fill="var(--color-collected)"
          maxBarSize={28}
          radius={[6, 6, 0, 0]}
        />
        <Bar dataKey="pending" fill="var(--color-pending)" maxBarSize={28} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}

export function OccupancyPieChart({ data }: { data: OccupancyChartPoint[] }) {
  return (
    <ChartContainer config={occupancyConfig} className="mx-auto aspect-square max-h-[200px] w-full">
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
          data={data}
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
  );
}

export function VelocityAreaChart({
  data,
  currency,
}: {
  data: VelocityChartPoint[];
  currency: CurrencyCode;
}) {
  return (
    <ChartContainer config={velocityConfig} className="aspect-auto h-[230px] w-full">
      <AreaChart accessibilityLayer data={data} margin={{ left: 4, right: 4 }}>
        <defs>
          <linearGradient id="revenueVelocityFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-amount)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--color-amount)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={52}
          tickFormatter={(value: number) => formatAxisCurrency(value, currency)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent valueFormatter={(value) => formatCurrency(Number(value))} />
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
  );
}

export function MaintenanceBarChart({ data }: { data: MaintenanceChartPoint[] }) {
  return (
    <ChartContainer config={maintenanceConfig} className="aspect-auto h-[170px] w-full">
      <BarChart accessibilityLayer data={data} layout="vertical" margin={{ left: 4, right: 16 }}>
        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} hide />
        <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={88} />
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
          {data.map((entry) => (
            <Cell key={entry.status} fill={entry.fill} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
