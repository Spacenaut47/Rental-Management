import type { Meta, StoryObj } from '@storybook/react-vite';
import PageToolbar from '../components/ui/PageToolbar';

const meta = {
  title: 'UI/PageToolbar',
  component: PageToolbar,
} satisfies Meta<typeof PageToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FilterOnly: Story = {
  args: {
    title: 'Tenants',
    onFilter: () => undefined,
  },
};

export const WithAdd: Story = {
  args: {
    title: 'Properties',
    filterLabel: 'Filter properties',
    onFilter: () => undefined,
    addLabel: 'Property',
    onAdd: () => undefined,
  },
};
