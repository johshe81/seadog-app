import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { NameForm } from './NameForm';

const meta = {
  component: NameForm,
  args: { onSave: fn() },
} satisfies Meta<typeof NameForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.type(canvas.getByLabelText('Your name'), 'Ada');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(args.onSave).toHaveBeenCalledWith('Ada');
  },
};
export const WithName: Story = { args: { name: 'Ada Lovelace' } };
export const Saving: Story = { args: { name: 'Ada Lovelace', pending: true } };
