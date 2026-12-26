import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatPaneSkeleton } from './ChatPaneSkeleton';

const meta = {
  component: ChatPaneSkeleton,
  parameters: { layout: 'fullscreen' },
  decorators: [Story => <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', padding: '1rem' }}><Story /></div>],
} satisfies Meta<typeof ChatPaneSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
