import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent } from 'storybook/test';
import { RepeatPicker } from './RepeatPicker';

function Demo(props: ComponentProps<typeof RepeatPicker>) {
  const [value, setValue] = useState(props.value);
  return <RepeatPicker {...props} value={value} onChange={v => { setValue(v); props.onChange(v); }} />;
}

const meta = {
  component: RepeatPicker,
  render: args => <Demo {...args} />,
  decorators: [Story => <div style={{ width: '28rem' }}><Story /></div>],
  // Wednesday 2 December 2026.
  args: { value: null, start: new Date(2026, 11, 2, 9), onChange: fn() },
} satisfies Meta<typeof RepeatPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];
const unfold = (canvas: Canvas) => userEvent.click(canvas.getByText('Repeat'));

export const Folded: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Does not repeat', { selector: 'span' })).toBeVisible();
    await expect(canvas.getByLabelText('Repeat')).not.toBeVisible();
  },
};

export const EveryWeekOnTheStartDay: Story = {
  play: async ({ args, canvas }) => {
    await unfold(canvas);
    await userEvent.selectOptions(canvas.getByLabelText('Repeat'), 'Week');
    await expect(args.onChange).toHaveBeenLastCalledWith({ unit: 'Week', interval: 1, weekdays: null });
    await expect(canvas.getByRole('checkbox', { name: 'Wednesday' })).toBeChecked();
    await expect(canvas.getByRole('radio', { name: 'Never' })).toBeChecked();
    await expect(canvas.getByText('Every week', { selector: 'span' })).toBeVisible();
  },
};

export const WeeklyOnMondayAndFriday: Story = {
  play: async ({ args, canvas }) => {
    await unfold(canvas);
    await userEvent.selectOptions(canvas.getByLabelText('Repeat'), 'Week');
    await expect(canvas.getAllByRole('checkbox').map(c => c.parentElement!.textContent)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    await expect(canvas.getByRole('checkbox', { name: 'Monday' }).parentElement).toHaveAttribute('title', 'Monday');
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Monday' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Friday' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Wednesday' }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ unit: 'Week', interval: 1, weekdays: [1, 5] });
    await expect(canvas.getByText('Every week on Mon, Fri', { selector: 'span' })).toBeVisible();
  },
};

export const EveryDayExceptTheWeekend: Story = {
  play: async ({ args, canvas }) => {
    await unfold(canvas);
    await userEvent.selectOptions(canvas.getByLabelText('Repeat'), 'Day');
    await expect(canvas.getAllByRole('checkbox').every(c => (c as HTMLInputElement).checked)).toBe(true);
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Saturday' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Sunday' }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ unit: 'Week', interval: 1, weekdays: [1, 2, 3, 4, 5] });
    await expect(canvas.getByText('Every week on Mon, Tue, Wed, Thu, Fri', { selector: 'span' })).toBeVisible();
  },
};

export const CustomEveryOtherWeek: Story = {
  play: async ({ args, canvas }) => {
    await unfold(canvas);
    await userEvent.selectOptions(canvas.getByLabelText('Repeat'), 'custom');
    await userEvent.clear(canvas.getByLabelText('Repeat every'));
    await userEvent.type(canvas.getByLabelText('Repeat every'), '2');
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Monday' }));
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Friday' }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ unit: 'Week', interval: 2, weekdays: [1, 3, 5] });
    await expect(canvas.getByText('Every 2 weeks on Mon, Wed, Fri')).toBeVisible();
  },
};

export const EndingAfterSomeTimes: Story = {
  args: { value: { unit: 'Month', interval: 1 } },
  play: async ({ args, canvas }) => {
    await unfold(canvas);
    await expect(canvas.queryByRole('checkbox', { name: 'Monday' })).toBeNull();
    await expect(canvas.getByLabelText('Ends after')).toBeDisabled();
    await userEvent.click(canvas.getByRole('radio', { name: 'After' }));
    await userEvent.clear(canvas.getByLabelText('Ends after'));
    await userEvent.type(canvas.getByLabelText('Ends after'), '6');
    await expect(args.onChange).toHaveBeenLastCalledWith({ unit: 'Month', interval: 1, until: null, count: 6 });
    await expect(canvas.getByText('Every month, 6 times')).toBeVisible();
  },
};

export const EndingOnADate: Story = {
  args: { value: { unit: 'Day', interval: 1 } },
  play: async ({ args, canvas }) => {
    await unfold(canvas);
    await userEvent.click(canvas.getByRole('radio', { name: 'On' }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ unit: 'Day', interval: 1, until: '2027-01-01', count: null });
    await expect(canvas.getByLabelText('Ends on')).toHaveValue('2027-01-01');
  },
};

export const StoppingTheRepeat: Story = {
  args: { value: { unit: 'Year', interval: 1, count: 3 } },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText('Every year, 3 times')).toBeVisible();
    await unfold(canvas);
    await userEvent.selectOptions(canvas.getByLabelText('Repeat'), 'none');
    await expect(args.onChange).toHaveBeenLastCalledWith(null);
    await expect(canvas.queryByRole('radio', { name: 'Never' })).toBeNull();
  },
};
