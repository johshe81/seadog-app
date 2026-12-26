import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { TimeInput } from './TimeInput';

function Demo(props: ComponentProps<typeof TimeInput>) {
  const [value, setValue] = useState(props.value);
  return <TimeInput {...props} value={value} onChange={v => { setValue(v); props.onChange(v); }} />;
}

const meta = {
  component: TimeInput,
  render: args => <Demo {...args} />,
  decorators: [Story => <div style={{ height: '20rem' }}><Story /></div>],
  args: { 'aria-label': 'Start time', value: '09:30', onChange: fn() },
} satisfies Meta<typeof TimeInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PickingFromTheList: Story = {
  play: async ({ args, canvas }) => {
    const input = canvas.getByRole('combobox', { name: 'Start time' });
    await userEvent.click(input);
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('option', { name: '09:30' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(canvas.getByRole('option', { name: '10:45' }));
    await expect(args.onChange).toHaveBeenLastCalledWith('10:45');
    await expect(input).toHaveValue('10:45');
    await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
  },
};

export const TypingAnExactTime: Story = {
  play: async ({ args, canvas }) => {
    const input = canvas.getByRole('combobox', { name: 'Start time' });
    await userEvent.clear(input);
    await userEvent.type(input, '9:37');
    await expect(args.onChange).toHaveBeenLastCalledWith('9:37');
    await expect(input).toBeValid();
    await userEvent.keyboard('{Escape}');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
  },
};

export const InvalidTime: Story = {
  args: { value: '25:00' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'Start time' })).toBeInvalid();
  },
};
