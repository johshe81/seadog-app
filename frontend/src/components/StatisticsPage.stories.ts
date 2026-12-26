import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { StatisticsPage } from './StatisticsPage';

const meta = {
  component: StatisticsPage,
  args: { stats: { registeredUsers: 42, messagesLastWeek: 1337 }, onBack: fn() },
} satisfies Meta<typeof StatisticsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { stats: undefined } };
export const Failed: Story = { args: { stats: undefined, error: 'Request failed (500)' } };
