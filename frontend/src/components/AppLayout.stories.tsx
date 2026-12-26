import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppLayout } from './AppLayout';
import { AudioPlayer } from './AudioPlayer';
import { Note } from './Note';
import { toneWav } from './toneWav';

const meta = {
  component: AppLayout,
  parameters: { layout: 'fullscreen' },
  decorators: [Story => <div style={{ height: '100vh' }}><Story /></div>],
  args: {
    sidebar: <aside style={{ padding: '1rem' }}>Sidebar</aside>,
    children: <Note center>Pick a chat or start one with a friend.</Note>,
  },
} satisfies Meta<typeof AppLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const MobileList: Story = {
  args: { showList: true },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};
export const MobilePane: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};
export const WithPlayer: Story = {
  args: { player: <AudioPlayer src={toneWav(30)} title="Audio from Anna" playing={false} onPlayingChange={() => {}} onClose={() => {}} /> },
};
export const MobileWithPlayer: Story = {
  args: WithPlayer.args,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};
