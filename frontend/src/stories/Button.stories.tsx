import type { Meta, StoryObj } from "@storybook/react-vite";
import Button from "../components/ui/Button";

const meta = {
  title: "UI/Button",
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: {
    children: "Save changes",
    variant: "primary",
  },
};

export const Danger: Story = {
  args: {
    children: "Delete property",
    variant: "danger",
  },
};
