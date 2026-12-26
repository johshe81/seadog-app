import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from './Button';
import { List, ListActions } from './List';
import { Skeleton } from './Skeleton';

const meta = {
  component: List,
  decorators: [Story => <div style={{ width: '20rem' }}><Story /></div>],
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Rows: Story = {
  args: {
    children: ['ada@example.com', 'grace@example.com'].map(email => (
      <li key={email}><span>{email}</span><Button variant="small" onClick={fn()}>Add</Button></li>
    )),
  },
};

export const WithActions: Story = {
  args: {
    children: <li><span>ada@example.com</span><ListActions><Button variant="small" onClick={fn()}>Approve</Button><Button variant="small" onClick={fn()}>Deny</Button></ListActions></li>,
  },
};

export const Loading: Story = {
  args: {
    'aria-busy': true,
    children: ['70%', '55%', '80%'].map(width => <Skeleton key={width} as="li" width={width} />),
  },
};
