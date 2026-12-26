import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import type { CalendarEvent } from '../calendarDates';
import { Button } from './Button';
import { EventDialog } from './EventDialog';

function Demo(props: ComponentProps<typeof EventDialog>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      {open && <EventDialog {...props} onClose={() => { setOpen(false); props.onClose(); }} />}
    </>
  );
}

const lunch: CalendarEvent = {
  id: 'e1', ownerId: 'me', ownerName: 'Me', title: 'Lunch', description: 'Bring the photos.', address: 'Drottninggatan 1, Stockholm',
  startsAt: new Date(2026, 10, 30, 12).toISOString(), endsAt: new Date(2026, 10, 30, 13).toISOString(),
  firstStartsAt: new Date(2026, 10, 30, 12).toISOString(), firstEndsAt: new Date(2026, 10, 30, 13).toISOString(),
  guests: [{ id: 'ada', name: 'Ada Lovelace', answer: 'Accepted' }], reminders: [10, 20],
};
const invite: CalendarEvent = { ...lunch, ownerId: 'ada', ownerName: 'Ada Lovelace', guests: [{ id: 'me', name: 'Me', answer: 'Pending' }, { id: 'grace', name: 'Grace', answer: 'Accepted' }] };

const meta = {
  component: EventDialog,
  render: args => <Demo {...args} />,
  args: {
    meId: 'me',
    start: new Date(2026, 10, 30, 9, 30),
    friends: [{ id: 'ada', email: 'ada@example.com', name: 'Ada Lovelace' }, { id: 'grace', email: 'grace@example.com' }],
    suggestions: [20, 1, 10, 60, 180],
    onSave: fn(), onAnswer: fn(), onRemove: fn(), onDelete: fn(), onClose: fn(),
  },
} satisfies Meta<typeof EventDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];
const openDialog = (canvas: Canvas) => userEvent.click(canvas.getByRole('button', { name: 'Open' }));

export const Creating: Story = {
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByRole('dialog', { name: 'New event' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Delete event' })).toBeNull();
    await expect(canvas.queryByRole('checkbox', { name: /Notify guests/ })).toBeNull();
    await expect(canvas.getByLabelText('Start date')).toHaveValue('2026-11-30');
    await expect(canvas.getByLabelText('Start time')).toHaveValue('09:30');
    await expect(canvas.getByLabelText('End time')).toHaveValue('10:00');
    await expect(canvas.getAllByRole('checkbox', { name: /minute|hour|day/ }).map(c => c.parentElement!.textContent)).toEqual(['20 minutes', '1 minute', '10 minutes', '1 hour', '3 hours']);
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    await userEvent.type(canvas.getByLabelText('Address'), 'Main St 1');
    await expect(canvas.getByRole('link', { name: /Main St 1/ })).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Main%20St%201');
    await userEvent.click(canvas.getByRole('checkbox', { name: 'grace@example.com' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: '20 minutes' }));
    await userEvent.type(canvas.getByLabelText('Custom notification'), '2');
    await userEvent.selectOptions(canvas.getByLabelText('Unit'), 'days');
    await userEvent.click(canvas.getByRole('button', { name: 'Add' }));
    await expect(canvas.getByRole('checkbox', { name: '2 days' })).toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'Create event' }));
    await expect(args.onSave).toHaveBeenCalledWith({
      title: 'Coffee', description: '', address: 'Main St 1',
      startsAt: new Date(2026, 10, 30, 9, 30).toISOString(), endsAt: new Date(2026, 10, 30, 10).toISOString(),
      guests: ['grace'], reminders: [20, 2880], repeat: null, timeZone: expect.any(String),
    }, true);
  },
};

export const EndBeforeStart: Story = {
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await userEvent.type(canvas.getByLabelText('Title'), 'Oops');
    await userEvent.clear(canvas.getByLabelText('End time'));
    await userEvent.type(canvas.getByLabelText('End time'), '9:00');
    await userEvent.click(canvas.getByRole('button', { name: 'Create event' }));
    await expect(canvas.getByRole('alert')).toHaveTextContent('The event must end after it starts.');
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const PickingATime: Story = {
  play: async ({ canvas }) => {
    await openDialog(canvas);
    await userEvent.click(canvas.getByLabelText('Start time'));
    await userEvent.click(canvas.getByRole('option', { name: '14:15' }));
    await expect(canvas.getByLabelText('Start time')).toHaveValue('14:15');
    await expect(canvas.getByLabelText('End time')).toHaveValue('14:45');
    await userEvent.clear(canvas.getByLabelText('Start time'));
    await userEvent.type(canvas.getByLabelText('Start time'), '7:05');
    await expect(canvas.getByLabelText('End time')).toHaveValue('07:35');
  },
};

export const FilteringFriends: Story = {
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await userEvent.type(canvas.getByLabelText('Title'), 'Coffee');
    const filter = canvas.getByRole('searchbox', { name: 'Filter friends' });
    await userEvent.type(filter, 'ada{Enter}');
    await expect(args.onSave).not.toHaveBeenCalled();
    await expect(canvas.queryByRole('checkbox', { name: 'grace@example.com' })).toBeNull();
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Ada Lovelace' }));
    await userEvent.clear(filter);
    await userEvent.type(filter, 'nobody');
    await expect(canvas.getByText('No friends match.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Create event' }));
    await expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ guests: ['ada'] }), true);
  },
};

export const NoFriends: Story = {
  args: { friends: [] },
  play: async ({ canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByText('Add friends to invite them.')).toBeVisible();
    await expect(canvas.queryByRole('searchbox', { name: 'Filter friends' })).toBeNull();
  },
};

export const Editing: Story = {
  args: { event: lunch },
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByRole('heading', { name: 'Edit event' })).toBeVisible();
    await expect(canvas.getByLabelText('Title')).toHaveValue('Lunch');
    await expect(canvas.getByRole('checkbox', { name: /Ada Lovelace/ })).toBeChecked();
    await expect(canvas.getByText('Going')).toBeVisible();
    await expect(canvas.getByRole('checkbox', { name: '10 minutes' })).toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: '20 minutes' })).toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: 'Notify guests when I save or delete' })).toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lunch', guests: ['ada'], reminders: [10, 20], description: 'Bring the photos.' }), true);
  },
};

export const Deleting: Story = {
  args: { event: lunch },
  play: async ({ args, canvas }) => {
    const confirm = window.confirm;
    try {
      window.confirm = () => false;
      await openDialog(canvas);
      await userEvent.click(canvas.getByRole('button', { name: 'Delete event' }));
      await expect(args.onDelete).not.toHaveBeenCalled();
      window.confirm = () => true;
      await userEvent.click(canvas.getByRole('button', { name: 'Delete event' }));
      await expect(args.onDelete).toHaveBeenCalledWith(true);
    } finally {
      window.confirm = confirm;
    }
  },
};

export const ChangingWithoutNotifying: Story = {
  args: { event: lunch },
  play: async ({ args, canvas }) => {
    const confirm = window.confirm;
    try {
      window.confirm = () => true;
      await openDialog(canvas);
      await userEvent.click(canvas.getByRole('checkbox', { name: 'Notify guests when I save or delete' }));
      await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
      await expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Lunch' }), false);
      await userEvent.click(canvas.getByRole('button', { name: 'Delete event' }));
      await expect(args.onDelete).toHaveBeenCalledWith(false);
    } finally {
      window.confirm = confirm;
    }
  },
};

export const NoGuestsToNotify: Story = {
  args: { event: { ...lunch, guests: [] } },
  play: async ({ canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByRole('heading', { name: 'Edit event' })).toBeVisible();
    await expect(canvas.queryByRole('checkbox', { name: /Notify guests/ })).toBeNull();
  },
};

export const Saving: Story = {
  args: { event: lunch, pending: true, error: 'You can only invite friends.' },
  play: async ({ canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-busy', 'true');
    await expect(canvas.getByRole('alert')).toHaveTextContent('You can only invite friends.');
  },
};

export const Invited: Story = {
  args: { event: invite },
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByRole('heading', { name: 'Lunch' })).toBeVisible();
    await expect(canvas.getByText('Organized by Ada Lovelace')).toBeVisible();
    await expect(canvas.getByText(/haven’t answered/)).toBeVisible();
    await expect(canvas.queryByLabelText('Title')).toBeNull();
    await expect(canvas.getByRole('link', { name: /Drottninggatan 1/ })).toHaveAttribute('target', '_blank');
    await expect(canvas.getByRole('checkbox', { name: '20 minutes' })).toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: '1 minute' })).toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: '10 minutes' })).not.toBeChecked();
    await userEvent.click(canvas.getByRole('checkbox', { name: '1 minute' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Accept' }));
    await expect(args.onAnswer).toHaveBeenCalledWith(true, [20]);
    await userEvent.click(canvas.getByRole('button', { name: 'Decline' }));
    await expect(args.onAnswer).toHaveBeenCalledWith(false, []);
  },
};

export const Declined: Story = {
  args: { event: { ...invite, guests: [{ id: 'me', name: 'Me', answer: 'Declined' }] } },
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await expect(canvas.getByText(/You declined/)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Decline' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove from calendar' }));
    await expect(args.onRemove).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole('button', { name: 'Accept' }));
    await expect(args.onAnswer).toHaveBeenCalledWith(true, [20, 1]);
  },
};

export const Accepted: Story = {
  args: { event: { ...invite, guests: [{ id: 'me', name: 'Me', answer: 'Accepted' }], reminders: [60] } },
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await expect(canvas.queryByText(/haven’t answered/)).toBeNull();
    await expect(canvas.getByRole('checkbox', { name: '1 hour' })).toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: '20 minutes' })).not.toBeChecked();
    await userEvent.click(canvas.getByRole('checkbox', { name: '20 minutes' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.onAnswer).toHaveBeenCalledWith(true, [60, 20]);
  },
};

export const Closing: Story = {
  play: async ({ args, canvas }) => {
    await openDialog(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce());
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};
