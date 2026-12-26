import type { Meta, StoryObj } from '@storybook/react-vite';
import { Heading } from './Heading';
import { Note } from './Note';
import { Page } from './Page';

const sections = ['Friends', 'New people', 'Requests', 'Blocked'].map(name => (
  <section key={name}><Heading level={3}>{name}</Heading><Note>Nothing here yet.</Note></section>
));

const meta = {
  component: Page,
  args: { children: sections },
} satisfies Meta<typeof Page>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Scrolling: Story = {
  args: { scroll: true },
  decorators: [Story => <div style={{ height: '12rem', display: 'flex', flexDirection: 'column' }}><Story /></div>],
};
