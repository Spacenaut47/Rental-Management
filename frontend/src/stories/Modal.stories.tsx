import type { Meta, StoryObj } from '@storybook/react-vite';
import Modal from '../components/ui/Modal';

const meta = {
  title: 'UI/Modal',
  component: Modal,
} satisfies Meta<typeof Modal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Standard: Story = {
  args: {
    open: true,
    title: 'Confirm action',
    onClose: () => undefined,
    children: 'Are you sure you want to continue?',
  },
};

export const Wide: Story = {
  args: {
    open: true,
    wide: true,
    title: 'Property details',
    onClose: () => undefined,
    children: 'Additional details are shown in a wider panel.',
  },
};
