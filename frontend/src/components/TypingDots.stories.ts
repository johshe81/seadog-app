import type { Meta, StoryObj } from '@storybook/react-vite';
import { TypingDots } from './TypingDots';

const meta = {
  component: TypingDots,
  args: { label: 'Ada is typing' },
} satisfies Meta<typeof TypingDots>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
