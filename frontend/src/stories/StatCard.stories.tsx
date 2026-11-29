import type { Meta, StoryObj } from "@storybook/react-vite";
import { DollarSign, Users } from "lucide-react";
import StatCard from "../components/ui/StatCard";

const meta = {
  title: "UI/StatCard",
  component: StatCard,
} satisfies Meta<typeof StatCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ActiveTenants: Story = {
  args: {
    label: "Active tenants",
    value: 42,
    hint: "Across all properties",
    icon: Users,
  },
};

export const MonthlyRevenue: Story = {
  args: {
    label: "Monthly revenue",
    value: 12500,
    hint: "Collected this month",
    icon: DollarSign,
  },
};
